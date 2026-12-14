"""Shared helpers for the direct-mode tests: a stand-in world of one ERC-8004 agent (its validation request on Base
Sepolia, its registration file, its domains and endpoints), and the model answers what each test says."""

import base64
import copy
import hashlib
import json
import re
import sys
from urllib.parse import urlsplit

import pytest

PATH = "contracts/card_check.py"
NOW = "2026-12-15T12:00:00Z"
RPC = "https://sepolia.base.org"
VALIDATOR = "0x" + "c4" * 20
IDENTITY = "0x8004AA63c570c570eBF15376c0dB199918BFe9Fb"
VALIDATION = "0x8004c269d0a5647e51e121feb226200ece932d55"
REGISTRY = f"eip155:84532:{IDENTITY}"
TOPIC = "0x530436c3634a98e1e626b0898be2f1e9980cc1bd2a78c07a0aba52d0a48a5059"
AGENT = 7
BLOCK = 35_000_123
HOST = "agents.example.org"
FILE_URI = f"https://{HOST}/agents/tally.json"


def keccak(b: bytes) -> str:
    from eth_utils import keccak as k
    return "0x" + k(b).hex()


def word(v: int) -> str:
    return format(v, "064x")


def abi_str(s: str) -> str:
    b = s.encode()
    return "0x" + word(32) + word(len(b)) + (b.hex() + "0" * ((64 - len(b.hex()) % 64) % 64))


def registration(**over):
    f = {
        "type": "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
        "name": "Tally",
        "description": "Converts lengths, weights and temperatures between metric and imperial units.",
        "services": [
            {"name": "web", "endpoint": f"https://{HOST}/tally/"},
            {"name": "A2A", "endpoint": f"https://{HOST}/tally/.well-known/agent-card.json", "version": "0.3.0"},
            {"name": "MCP", "endpoint": f"https://{HOST}/api/mcp/tally", "version": "2025-06-18"},
        ],
        "registrations": [{"agentId": AGENT, "agentRegistry": REGISTRY}],
        "supportedTrust": ["validation"],
    }
    f.update(over)
    return f


CARD = {"name": "Tally", "skills": [{"id": "length", "name": "convert_length", "description": "metres, feet, miles"},
                                    {"id": "weight", "name": "convert_weight", "description": "kilograms and pounds"},
                                    {"id": "temp", "name": "convert_temperature", "description": "Celsius and Fahrenheit"}]}
TOOLS = [{"name": "convert_length", "description": "Convert a length"},
         {"name": "convert_weight", "description": "Convert a weight"},
         {"name": "convert_temperature", "description": "Convert a temperature"}]


class World:
    """Everything the validators can read for one request. Tests change fields, then call `serve`."""

    def __init__(self):
        self.agent = AGENT
        self.validator = VALIDATOR
        self.file = registration()
        self.file_uri = FILE_URI
        self.file_bytes = None  # None: the JSON of self.file
        self.token_uri = None  # None: same as file_uri
        self.request = None  # None: a correct request for the file
        self.request_uri = None  # None: a data: URI of the request
        self.logs = None  # None: one matching ValidationRequest log
        self.well_known = {}  # host -> JSON served at /.well-known/agent-registration.json
        self.card = CARD
        self.tools = TOOLS
        self.mcp_sse = False
        self.mcp_status = 200
        self.web_status = 200
        self.rpc_error = False
        self.answer = "SUPPORTED"
        self.extra = {}  # url regex -> (status, bytes)

        self.requested = None  # None: the request commits to the file as served; else these bytes

    def raw_file(self) -> bytes:
        return self.file_bytes if self.file_bytes is not None else json.dumps(self.file).encode()

    def requested_file(self) -> bytes:
        return self.requested if self.requested is not None else self.raw_file()

    def request_bytes(self) -> bytes:
        req = self.request if self.request is not None else {
            "type": "cardcheck-request-v1", "agentRegistry": REGISTRY, "agentId": self.agent,
            "registrationFile": self.file_uri, "registrationFileHash": keccak(self.requested_file()),
            "requestedAt": 1765800000}
        return json.dumps(req).encode()

    def request_hash(self) -> str:
        return keccak(self.request_bytes())

    def uri(self) -> str:
        return self.request_uri if self.request_uri is not None else \
            "data:application/json;base64," + base64.b64encode(self.request_bytes()).decode()

    def rpc_answer(self) -> bytes:
        if self.rpc_error:
            return b"<html>502 Bad Gateway</html>"
        logs = self.logs if self.logs is not None else [{
            "address": VALIDATION, "removed": False, "blockNumber": hex(BLOCK),
            "topics": [TOPIC, "0x" + "0" * 24 + self.validator[2:], "0x" + word(self.agent), self.request_hash()],
            "data": abi_str(self.uri())}]
        current = self.token_uri if self.token_uri is not None else self.file_uri
        return json.dumps([{"jsonrpc": "2.0", "id": 1, "result": logs},
                           {"jsonrpc": "2.0", "id": 2, "result": abi_str(current)}]).encode()


def _get(vm, url_re, status, body: bytes):
    vm.mock_web(url_re, {"method": "GET", "response": {"status": status, "headers": {}, "body": body}})


def serve(vm, w: World):
    vm.clear_mocks()
    vm.mock_web("^" + re.escape(RPC) + "$", {"method": "POST", "response": {"status": 200, "headers": {}, "body": w.rpc_answer()}})
    for url_re, (st, body) in w.extra.items():
        _get(vm, url_re, st, body)
    if w.file_uri.startswith("https://"):
        _get(vm, "^" + re.escape(w.file_uri) + "$", 200, w.raw_file())
    elif w.file_uri.startswith("ipfs://"):
        _get(vm, "^" + re.escape("https://gateway.pinata.cloud/ipfs/" + w.file_uri[7:]) + "$", 200, w.raw_file())
    for host, doc in w.well_known.items():
        _get(vm, "^" + re.escape(f"https://{host}/.well-known/agent-registration.json") + "$", 200, json.dumps(doc).encode())
    services = w.file.get("services") or w.file.get("endpoints") or [] if isinstance(w.file, dict) else []
    for s in services:
        e, n = str(s.get("endpoint", "")), str(s.get("name", "")).lower()
        if not e.startswith("https://"):
            continue
        if n == "mcp":
            msg = {"jsonrpc": "2.0", "id": 1, "result": {"tools": w.tools}}
            body = (f"event: message\ndata: {json.dumps(msg)}\n\n" if w.mcp_sse else json.dumps(msg)).encode()
            vm.mock_web("^" + re.escape(e) + "$", {"method": "POST", "response": {"status": w.mcp_status, "headers": {}, "body": body}})
        elif n == "a2a":
            _get(vm, "^" + re.escape(e) + "$", 200, json.dumps(w.card).encode())
        elif n == "web":
            _get(vm, "^" + re.escape(e) + "$", w.web_status, b"<html><body>Tally</body></html>")
    # any other domain's well-known file is missing
    _get(vm, r"^https://[^/]+/\.well-known/agent-registration\.json$", 404, b"not found")
    vm.mock_llm(r"(?s).*", w.answer)


def at(vm, ts):
    vm.warp(ts)
    raw = getattr(sys.modules.get("genlayer.gl"), "message_raw", None)
    if isinstance(raw, dict):
        raw["datetime"] = ts


class Card:
    def __init__(self, vm, c, who):
        self.vm, self.c, self.who = vm, c, who
        self.w = World()

    def check(self, w: World = None, block=BLOCK):
        w = w or self.w
        serve(self.vm, w)
        self.vm.sender = self.who
        return json.loads(self.c.check(w.request_hash(), block))

    def recheck(self, w: World = None, request_hash=None):
        w = w or self.w
        serve(self.vm, w)
        self.vm.sender = self.who
        return json.loads(self.c.recheck(request_hash or w.request_hash()))

    def get(self, request_hash=None):
        return json.loads(self.c.get_check(request_hash or self.w.request_hash()))

    def orders(self, start=0, limit=25):
        return json.loads(self.c.list_orders(start, limit))

    def evidence(self, order: dict) -> dict:
        uri = order["response_uri"]
        assert uri.startswith("data:application/json;base64,")
        return json.loads(base64.b64decode(uri.split(",", 1)[1]))


@pytest.fixture
def k(direct_vm, direct_deploy, direct_alice):
    at(direct_vm, NOW)
    direct_vm.sender = direct_alice
    c = direct_deploy(PATH, VALIDATOR)
    return Card(direct_vm, c, direct_alice)


@pytest.fixture
def pure():
    """The contract's plain functions, run from its source without the GenLayer runtime."""
    source = open(PATH).read()
    ns = dict(re=re, json=json, hashlib=hashlib, base64=base64, urlsplit=urlsplit, u256=int)
    exec(source[source.index('BASE_RPC = "'):source.index("# --- one validator's reading")], ns)
    return ns

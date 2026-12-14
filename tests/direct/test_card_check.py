"""CardCheck in direct mode: the scoring, every refusal, the orders for Base, rechecks, and validators' agreement."""

import base64
import json

import pytest

from .conftest import AGENT, BLOCK, FILE_URI, HOST, REGISTRY, TOOLS, World, at, keccak, registration, serve

# --- plain functions --------------------------------------------------------------------------------------------------


def test_keccak_matches_ethereum(pure):
    for data in (b"", b"ValidationRequest(address,uint256,string,bytes32)", b"x" * 135, b"x" * 136, b"x" * 300):
        assert pure["keccak"](data) == keccak(data)
    assert pure["TOPIC_REQUEST"] == keccak(b"ValidationRequest(address,uint256,string,bytes32)")


def test_order_hash_vector_matches_solidity(pure):
    # evm/test/CardCheckValidator.t.sol::test_canonicalMatchesCardCheck has the same inputs and result.
    uri = "data:application/json;base64,eyJhIjoxfQ=="
    uh = pure["keccak"](uri.encode())
    assert uh == "0xe0eb2ff73027fb967f8aac3ed48f1322847e9e3e5a4cca68524cd41745e611cb"
    h = pure["order_hash"](7, "0x" + "ab" * 32, 85, uh, "0x" + "cd" * 32, "cardcheck-v1")
    assert h == "0xf2e24eea64a07fed2fcf4bd1f43738744b8f055ed618413df988090f11d4db51"


def test_abi_string_and_data_uri(pure):
    from .conftest import abi_str
    assert pure["abi_string"](abi_str("ipfs://bafy")) == "ipfs://bafy"
    assert pure["abi_string"]("0x") == ""
    assert pure["data_uri"]("data:application/json;base64,eyJhIjoxfQ==") == b'{"a":1}'
    assert pure["data_uri"]("data:application/json,%7B%7D") == b"{}"
    assert pure["data_uri"]("data:;base64,!!") is None
    assert pure["data_uri"]("https://x") is None


def test_gateway_and_hosts(pure):
    assert pure["gateway"]("ipfs://bafyabc") == "https://gateway.pinata.cloud/ipfs/bafyabc"
    assert pure["gateway"]("ipfs://ipfs/bafyabc") == "https://gateway.pinata.cloud/ipfs/bafyabc"
    assert pure["gateway"]("http://plain.example") == ""
    assert pure["host_of"]("https://www.Example.org/x") == "example.org"


def test_registered_here_is_exact_about_registry_and_id(pure):
    ok = {"registrations": [{"agentId": "7", "agentRegistry": REGISTRY.upper().replace("EIP155", "eip155")}]}
    assert pure["registered_here"](ok, 7)
    assert not pure["registered_here"](ok, 8)
    assert not pure["registered_here"]({"registrations": [{"agentId": 7, "agentRegistry": "eip155:1:" + "0x" + "00" * 20}]}, 7)
    assert not pure["registered_here"]({"registrations": "7"}, 7)
    assert not pure["registered_here"]([], 7)


def test_endpoints_keep_https_web_a2a_mcp_at_most_four(pure):
    f = {"services": [{"name": "MCP", "endpoint": "https://a.org/mcp"}, {"name": "ENS", "endpoint": "tally.eth"},
                      {"name": "web", "endpoint": "http://plain.org"}, {"name": "A2A", "endpoint": "https://a.org/card"},
                      {"name": "web", "endpoint": "https://a.org/"}, {"name": "web", "endpoint": "https://b.org/"},
                      {"name": "web", "endpoint": "https://c.org/"}]}
    eps = pure["endpoints_of"](f)
    assert [e["kind"] for e in eps] == ["mcp", "a2a", "web", "web"]
    old = {"endpoints": [{"name": "A2A", "endpoint": "https://a.org/card"}]}
    assert pure["endpoints_of"](old) == [{"kind": "a2a", "endpoint": "https://a.org/card"}]


def test_mcp_answers_plain_and_streamed(pure):
    msg = {"jsonrpc": "2.0", "id": 1, "result": {"tools": [{"name": "echo", "description": "Echo  text"}]}}
    assert pure["mcp_tools"](pure["mcp_message"](json.dumps(msg))) == ["echo: Echo text"]
    sse = "event: message\ndata: " + json.dumps(msg) + "\n\n"
    assert pure["mcp_tools"](pure["mcp_message"](sse)) == ["echo: Echo text"]
    assert pure["mcp_tools"](pure["mcp_message"]("<html>")) == []
    assert pure["mcp_tools"]({"error": {"code": -32601}}) == []


def test_answer_parsing(pure):
    assert pure["answer_of"]("Answer: NOT_SUPPORTED.") == "NOT_SUPPORTED"
    assert pure["answer_of"]("partly") == "PARTLY"
    assert pure["answer_of"]("maybe") == "UNCLEAR"


# --- scoring ----------------------------------------------------------------------------------------------------------


def test_an_honest_agent_scores_100(k):
    o = k.check()
    assert o["seq"] == 0 and o["kind"] == "CHECK" and o["response"] == 100 and o["tag"] == "cardcheck-v1"
    assert o["agent_id"] == AGENT and o["request_hash"] == k.w.request_hash()
    assert o["uri_hash"] == keccak(o["response_uri"].encode())
    ev = k.evidence(o)
    raw = base64.b64decode(o["response_uri"].split(",", 1)[1])
    assert o["response_hash"] == keccak(raw)
    assert ev["type"] == "cardcheck-response-v1" and ev["response"] == 100 and ev["agentId"] == AGENT
    assert ev["registrationFile"] == FILE_URI and ev["requestBlock"] == BLOCK
    r = ev["reading"]
    assert r["answer"] == "SUPPORTED" and r["domains"] == [{"host": HOST, "claims_agent": True, "how": "serves the registration file"}]
    assert [e["live"] for e in r["endpoints"]] == [True, True, True]
    assert r["endpoints"][2]["items"][0] == "convert_length: Convert a length"
    c = k.get()
    assert c["response"] == 100 and c["name"] == "Tally" and c["n_checks"] == 1 and c["why"].startswith("3 of 3 endpoints answer")
    assert json.loads(k.c.checks_for_agent(AGENT))[0]["request_hash"] == k.w.request_hash()
    assert json.loads(k.c.stats()) == {"requests": 1, "orders": 1}
    assert k.orders()["orders"][0]["hash"] == o["hash"]


@pytest.mark.parametrize("answer,score", [("PARTLY", 85), ("NOT_SUPPORTED", 70), ("UNCLEAR", 70), ("nonsense", 70)])
def test_capability_answers(k, answer, score):
    k.w.answer = answer
    assert k.check()["response"] == score


def test_an_endpoint_that_does_not_answer_costs_its_share(k):
    k.w.mcp_status = 500
    o = k.check()
    assert o["response"] == 40 + 20 + 30
    r = k.evidence(o)["reading"]
    assert [e["live"] for e in r["endpoints"]] == [True, True, False]


def test_a_web_only_agent_has_nothing_to_compare(k):
    k.w.file = registration(services=[{"name": "web", "endpoint": f"https://{HOST}/tally/"}])
    k.w.answer = "SUPPORTED"
    o = k.check()
    assert o["response"] == 70 and "no live A2A card or MCP server" in o["why"]


def test_streamed_mcp_answer_counts(k):
    k.w.mcp_sse = True
    k.w.file = registration(services=[{"name": "MCP", "endpoint": f"https://{HOST}/api/mcp/tally"}])
    assert k.check()["response"] == 100


def test_first_draft_endpoints_key_is_read(k):
    f = registration()
    f["endpoints"] = f.pop("services")
    k.w.file = f
    assert k.check()["response"] == 100


# --- domains ----------------------------------------------------------------------------------------------------------


def test_an_endpoint_on_a_domain_that_does_not_claim_the_agent_scores_0(k):
    f = registration()
    f["services"].append({"name": "web", "endpoint": "https://garden.example.com/"})
    k.w.file = f
    o = k.check()
    assert o["response"] == 0 and "garden.example.com" in o["why"]
    r = k.evidence(o)["reading"]
    assert {"host": "garden.example.com", "claims_agent": False, "how": "no backlink (HTTP 404)"} in r["domains"]
    assert r["endpoints"] == []  # nothing else is read for an agent that borrows a domain


def test_a_domain_that_publishes_the_backlink_is_verified(k):
    f = registration()
    f["services"].append({"name": "web", "endpoint": "https://garden.example.com/"})
    k.w.file = f
    k.w.well_known["garden.example.com"] = {"registrations": [{"agentId": AGENT, "agentRegistry": REGISTRY}]}
    k.w.extra[r"^https://garden\.example\.com/$"] = (200, b"<html>garden</html>")
    o = k.check()
    assert o["response"] == 100
    d = {x["host"]: x for x in k.evidence(o)["reading"]["domains"]}
    assert d["garden.example.com"]["claims_agent"] and d["garden.example.com"]["how"].startswith("/.well-known")


def test_a_backlink_to_another_agent_does_not_count(k):
    f = registration()
    f["services"].append({"name": "web", "endpoint": "https://garden.example.com/"})
    k.w.file = f
    k.w.well_known["garden.example.com"] = {"registrations": [{"agentId": AGENT + 1, "agentRegistry": REGISTRY}]}
    assert k.check()["response"] == 0


def test_an_ipfs_file_needs_backlinks_for_every_domain(k):
    k.w.file_uri = "ipfs://bafytally"
    o = k.check()
    assert o["response"] == 0 and HOST in o["why"]
    k2 = World()
    k2.file_uri = "ipfs://bafytally2"
    k2.well_known[HOST] = {"registrations": [{"agentId": AGENT, "agentRegistry": REGISTRY}]}
    assert k.check(k2)["response"] == 100


# --- the request and the file -----------------------------------------------------------------------------------------


def test_a_file_changed_since_the_request_scores_0(k):
    k.w.requested = b'{"an": "older file"}'
    o = k.check()
    assert o["response"] == 0 and "changed since the request" in o["why"]


def test_a_file_that_is_no_longer_the_agents_scores_0(k):
    k.w.token_uri = f"https://{HOST}/agents/tally-v2.json"
    o = k.check()
    assert o["response"] == 0 and "no longer the agent's registration file" in o["why"]


def test_a_request_whose_content_does_not_match_its_hash_scores_0(k):
    w = k.w
    h = w.request_hash()
    w.logs = [{"address": "0x8004c269d0a5647e51e121feb226200ece932d55", "removed": False,
               "topics": ["0x530436c3634a98e1e626b0898be2f1e9980cc1bd2a78c07a0aba52d0a48a5059",
                          "0x" + "0" * 24 + w.validator[2:], "0x" + format(AGENT, "064x"), h],
               "data": __import__("tests.direct.conftest", fromlist=["abi_str"]).abi_str(
                   "data:application/json;base64," + base64.b64encode(b'{"type":"cardcheck-request-v1"}').decode())}]
    o = k.check()
    assert o["response"] == 0 and "does not hash" in o["why"]


def test_a_request_of_another_shape_scores_0(k):
    k.w.request = {"type": "something-else", "agentId": AGENT}
    assert k.check()["response"] == 0
    w = World()
    w.request = {"type": "cardcheck-request-v1", "agentRegistry": REGISTRY, "agentId": AGENT + 1,
                 "registrationFile": FILE_URI, "registrationFileHash": keccak(w.raw_file())}
    o = k.check(w)
    assert o["response"] == 0 and "not a cardcheck-request-v1" in o["why"]


def test_a_file_that_is_not_a_registration_file_scores_0(k):
    k.w.file = {"name": "Tally"}
    assert "not an ERC-8004 registration file" in k.check()["why"]


def test_a_file_that_does_not_register_this_agent_scores_0(k):
    k.w.file = registration(registrations=[{"agentId": 99, "agentRegistry": REGISTRY}])
    assert "does not register this agent" in k.check()["why"]


def test_a_file_without_checkable_endpoints_scores_0(k):
    k.w.file = registration(services=[{"name": "agentWallet", "endpoint": "eip155:84532:0x" + "11" * 20}])
    o = k.check()
    assert o["response"] == 0 and "no https web, A2A or MCP endpoint" in o["why"]


def test_no_request_in_that_block_is_refused(k, direct_vm):
    k.w.logs = []
    with direct_vm.expect_revert("no such validation request"):
        k.check()


def test_a_request_for_another_validator_is_not_found(k, direct_vm):
    k.w.validator = "0x" + "99" * 20
    with direct_vm.expect_revert("no such validation request"):
        k.check()


def test_an_unreadable_chain_is_refused_without_a_record(k, direct_vm):
    k.w.rpc_error = True
    with direct_vm.expect_revert("try again"):
        k.check()
    assert k.get() is None and json.loads(k.c.stats())["orders"] == 0


def test_bad_inputs(k, direct_vm):
    with direct_vm.expect_revert("request_hash must be"):
        k.c.check("0x12", BLOCK)
    with direct_vm.expect_revert("block must be"):
        k.c.check("0x" + "ab" * 32, 0)


def test_a_request_is_checked_once_then_rechecked(k, direct_vm):
    k.check()
    with direct_vm.expect_revert("use recheck"):
        k.check()


# --- recheck ----------------------------------------------------------------------------------------------------------


def test_recheck_waits_ten_minutes_and_needs_a_change(k, direct_vm):
    k.check()
    with direct_vm.expect_revert("at most every 10 minutes"):
        k.recheck()
    at(direct_vm, "2026-12-15T12:11:00Z")
    with direct_vm.expect_revert("nothing changed"):
        k.recheck()


def test_recheck_records_a_swapped_file(k, direct_vm):
    first = k.check()
    at(direct_vm, "2026-12-15T12:11:00Z")
    k.w.token_uri = f"https://{HOST}/agents/tally-v2.json"
    o = k.recheck()
    assert o["seq"] == 1 and o["kind"] == "RECHECK" and o["response"] == 0 and o["request_hash"] == first["request_hash"]
    c = k.get()
    assert c["response"] == 0 and c["n_checks"] == 2 and c["last_seq"] == 1 and c["first_checked_at"] == "2026-12-15T12:00:00"
    assert k.orders()["total"] == 2


def test_recheck_records_a_lost_endpoint(k, direct_vm):
    k.check()
    at(direct_vm, "2026-12-15T12:11:00Z")
    k.w.mcp_status = 503
    assert k.recheck()["response"] == 90


def test_recheck_of_an_unknown_request(k, direct_vm):
    with direct_vm.expect_revert("not been checked"):
        k.recheck()


# --- validators' agreement --------------------------------------------------------------------------------------------


def test_validators_agree_on_the_same_reading(k, direct_vm):
    k.check()
    assert direct_vm.run_validator() is True


def test_a_validator_that_sees_another_answer_disagrees(k, direct_vm):
    k.check()
    k.w.answer = "PARTLY"
    serve(direct_vm, k.w)
    assert direct_vm.run_validator() is False


def test_a_validator_that_sees_other_tools_disagrees_even_with_the_same_score(k, direct_vm):
    k.check()
    k.w.tools = TOOLS + [{"name": "convert_volume", "description": "Convert a volume"}]
    serve(direct_vm, k.w)
    assert direct_vm.run_validator() is False


def test_a_validator_that_finds_no_backlink_disagrees(k, direct_vm):
    f = registration()
    f["services"].append({"name": "web", "endpoint": "https://garden.example.com/"})
    k.w.file = f
    k.w.well_known["garden.example.com"] = {"registrations": [{"agentId": AGENT, "agentRegistry": REGISTRY}]}
    k.w.extra[r"^https://garden\.example\.com/$"] = (200, b"ok")
    k.check()
    k.w.well_known = {}
    serve(direct_vm, k.w)
    assert direct_vm.run_validator() is False


def test_views(k):
    cfg = json.loads(k.c.config())
    assert cfg["validator"] == "0x" + "c4" * 20 and cfg["tag"] == "cardcheck-v1" and cfg["agent_registry"] == REGISTRY.lower()
    k.check()
    assert json.loads(k.c.list_checks(0, 25))["total"] == 1
    assert json.loads(k.c.list_orders(5, 25))["orders"] == []
    assert json.loads(k.c.checks_for_agent(12345)) == []

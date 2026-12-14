// The demo agents' MCP and A2A handlers, called with stand-in request and response objects.
import { test } from "node:test";
import assert from "node:assert/strict";
import mcp from "../api/mcp/[agent].ts";
import a2a from "../api/a2a/[agent].ts";

function call(handler: any, agent: string, body: unknown, method = "POST") {
  const r: any = { code: 0, out: null };
  r.status = (c: number) => { r.code = c; return r; };
  r.json = (o: unknown) => { r.out = o; return r; };
  r.end = () => r;
  handler({ method, query: { agent }, body }, r);
  return r;
}

test("Tally's MCP server lists its three conversions", () => {
  const r = call(mcp, "tally", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.equal(r.code, 200);
  assert.deepEqual(r.out.result.tools.map((t: any) => t.name), ["convert_length", "convert_weight", "convert_temperature"]);
});

test("Tally converts", () => {
  const r = call(mcp, "tally", { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "convert_temperature", arguments: { value: 100, from: "C", to: "F" } } });
  assert.equal(r.out.result.content[0].text, "100 C = 212 F");
  const bad = call(mcp, "tally", { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "convert_length", arguments: { value: 1, from: "parsec", to: "m" } } });
  assert.equal(bad.out.result.isError, true);
});

test("Polyglot only has echo and word_count", () => {
  const r = call(mcp, "polyglot", { jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert.deepEqual(r.out.result.tools.map((t: any) => t.name), ["echo", "word_count"]);
});

test("unknown agents, methods and notifications", () => {
  assert.equal(call(mcp, "nobody", { jsonrpc: "2.0", id: 1, method: "tools/list" }).code, 404);
  assert.equal(call(mcp, "tally", {}, "GET").code, 405);
  assert.equal(call(mcp, "tally", { jsonrpc: "2.0", method: "notifications/initialized" }).code, 202);
  assert.equal(call(mcp, "tally", { jsonrpc: "2.0", id: 9, method: "resources/list" }).out.error.code, -32601);
  assert.equal(call(mcp, "tally", "{not json").code, 400);
});

test("Tally answers in plain words over A2A", () => {
  const r = call(a2a, "tally", { jsonrpc: "2.0", id: 1, method: "message/send", params: { message: { parts: [{ kind: "text", text: "5 lb in kg" }] } } });
  assert.equal(r.out.result.parts[0].text, "5 lb = 2.267962 kg");
});

import sandbox from "../api/sandbox/[id].ts";

function get(handler: any, id: string) {
  const r: any = { code: 0, body: "", headers: {} };
  r.status = (c: number) => { r.code = c; return r; };
  r.json = (o: unknown) => { r.body = JSON.stringify(o); return r; };
  r.send = (s: string) => { r.body = s; return r; };
  r.setHeader = (k: string, v: string) => { r.headers[k] = v; };
  handler({ method: "GET", query: { id } }, r);
  return r;
}

test("the sandbox file registers the agent it is asked for, byte-stable", () => {
  const a = get(sandbox, "42"), b = get(sandbox, "42.json");
  assert.equal(a.code, 200);
  assert.equal(a.body, b.body);
  const f = JSON.parse(a.body);
  assert.deepEqual(f.registrations, [{ agentId: 42, agentRegistry: "eip155:84532:0x8004AA63c570c570eBF15376c0dB199918BFe9Fb" }]);
  assert.equal(f.services.length, 3);
  assert.equal(get(sandbox, "x").code, 404);
});

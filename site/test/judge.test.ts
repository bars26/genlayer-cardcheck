import assert from "node:assert/strict";
import test from "node:test";
import { judgeOrder, judgeRegistry, type GlOrder, type OnBase, type Status } from "../src/judge.ts";

const V = "0xvalidator", REQ = "0xreq";
const gl = (seq: number, response: number, hash = `0xh${seq}`): GlOrder => ({ seq, request_hash: REQ, response, response_hash: `0xe${seq}`, hash });
const on = (hash: string, state: OnBase["state"] = "applied"): OnBase => ({ hash, state, readyAt: 1_800_000_000, refused: "why", vetoReason: "CardCheck has no order" });
const reg = (response: number, responseHash: string): Status => ({ validator: V, response, responseHash, tagged: true });
const holds = (s: Status | null, last: number, o: GlOrder | null, b: OnBase | null) => judgeRegistry(REQ, V, s, last, o, b);

test("a landed order is ok", () => {
  const o = gl(0, 15);
  assert.deepEqual(judgeOrder(o, on("0xh0"), holds(reg(15, "0xe0"), 1, o, on("0xh0"))), { kind: "ok", text: "same sha256 · 15 in the Validation Registry" });
});

test("the review's case: a later score GenLayer never recorded is bad, not 'later order'", () => {
  const o = gl(0, 15);
  // Order 1 on Base carries 95 with the genuine evidence hash; GenLayer has no order 1.
  const h = holds(reg(95, "0xe0"), 2, null, on("0xforged"));
  const v = judgeOrder(o, on("0xh0"), h);
  assert.equal(v.kind, "bad");
  assert.match(v.text, /holds 95 .*GenLayer did not record/);
});

test("the same when GenLayer has another order under that number", () => {
  const h = holds(reg(95, "0xe1"), 2, gl(1, 40), on("0xforged"));
  assert.equal(judgeOrder(gl(0, 15), on("0xh0"), h).kind, "bad");
  assert.equal(judgeOrder(gl(1, 40), on("0xforged"), h).kind, "bad");
  assert.equal(judgeOrder(gl(2, 40), null, h).kind, "bad"); // also before the new order is on Base
});

test("any field that differs is not genuine", () => {
  const o = gl(0, 15), b = on("0xh0"), good = reg(15, "0xe0");
  const genuine = (s: Status, x: GlOrder | null = o, y: OnBase | null = b) => { const h = holds(s, 1, x, y); return h.read && h.answered && h.genuine; };
  assert.equal(genuine(good), true);
  assert.equal(genuine({ ...good, response: 16 }), false);
  assert.equal(genuine({ ...good, responseHash: "0xother" }), false);
  assert.equal(genuine({ ...good, tagged: false }), false);
  assert.equal(genuine({ ...good, validator: "0xother" }), false);
  assert.equal(genuine(good, { ...o, request_hash: "0xother" }), false);
  assert.equal(genuine(good, o, null), false);
  assert.equal(genuine(good, o, on("0xh0", "refused")), false);
});

test("a later order GenLayer did record replaces the earlier one", () => {
  const h = holds(reg(0, "0xe1"), 2, gl(1, 0), on("0xh1"));
  assert.deepEqual(judgeOrder(gl(0, 100), on("0xh0"), h), { kind: "mid", text: "replaced by order #1: the registry now holds 0" });
  assert.equal(judgeOrder(gl(1, 0), on("0xh1"), h).kind, "ok");
});

test("waiting, vetoed, refused and unreadable are never ok", () => {
  const none = holds(reg(0, "0x0"), 0, null, null);
  assert.equal(judgeOrder(gl(0, 15), null, none).kind, "wait");
  assert.equal(judgeOrder(gl(0, 15), on("0xh0", "queued"), none).kind, "wait");
  assert.equal(judgeOrder(gl(0, 15), on("0xother", "queued"), none).kind, "bad");
  assert.equal(judgeOrder(gl(0, 15), on("0xh0", "vetoed"), none).kind, "bad");
  assert.equal(judgeOrder(gl(0, 15), on("0xh0", "refused"), none).kind, "bad");
  assert.equal(judgeOrder(gl(0, 15), on("0xh0"), none).kind, "bad");
  assert.equal(judgeOrder(gl(0, 15), on("0xh0"), holds(null, 1, null, null)).kind, "wait");
});

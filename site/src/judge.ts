// The verdicts the site shows, as plain functions of what was read from both chains (tests: site/test/judge.test.ts).

export type GlOrder = { seq: number; request_hash: string; response: number; response_hash: string; hash: string };
export type OnBase = { hash: string; state: "none" | "queued" | "applied" | "refused" | "vetoed"; readyAt: number; refused: string; vetoReason: string };
export type Status = { validator: string; response: number; responseHash: string; tagged: boolean };
/** What the registry holds for a request. `seq`: the order CardCheckValidator last applied to it. */
export type Holds = { read: false } | { read: true; answered: false } | { read: true; answered: true; genuine: boolean; response: number; seq: number };
export type Verdict = { kind: "ok" | "mid" | "wait" | "bad"; text: string };

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * `genuine` only when the order CardCheckValidator last applied to the request is one CardCheck recorded (`o`, the same
 * number on GenLayer, or null), with the same sha256, and the registry holds exactly its score, evidence hash and tag.
 * `last` is CardCheckValidator.lastSeqOf: 0 when it never answered the request.
 */
export function judgeRegistry(requestHash: string, validator: string, s: Status | null, last: number, o: GlOrder | null, b: OnBase | null): Holds {
  if (!s) return { read: false };
  if (!last) return { read: true, answered: false };
  const genuine = !!o && !!b && o.seq === last - 1 && same(o.request_hash, requestHash) && b.state === "applied" && same(b.hash, o.hash) &&
    same(s.validator, validator) && s.tagged && s.response === o.response && same(s.responseHash, o.response_hash);
  return { read: true, answered: true, genuine, response: s.response, seq: last - 1 };
}

/**
 * Where GenLayer's order `o` stands on Base; `b` is null while Base has no such number. "ok" only when the registry
 * still holds this order's score; "mid" when a later order CardCheck also recorded replaced it. A registry answer that
 * CardCheck did not record is "bad", whatever happened to this order.
 */
export function judgeOrder(o: GlOrder, b: OnBase | null, holds: Holds): Verdict {
  if (holds.read && holds.answered && !holds.genuine)
    return { kind: "bad", text: `the registry holds ${holds.response} for this request (order #${holds.seq} on Base), which GenLayer did not record` };
  if (!b || b.state === "none") return { kind: "wait", text: "not queued on Base yet" };
  if (b.state === "vetoed") return { kind: "bad", text: `vetoed on Base: ${b.vetoReason}` };
  if (!same(b.hash, o.hash)) return { kind: "bad", text: `Base differs from GenLayer: order ${o.seq} on Base has sha256 ${b.hash.slice(0, 10)}…` };
  if (b.state === "queued")
    return { kind: "wait", text: `same sha256 · queued, can settle after ${new Date(b.readyAt * 1000).toISOString().slice(11, 16)} UTC once attestor 3 confirms it` };
  if (b.state === "refused") return { kind: "bad", text: `refused on Base: ${b.refused}` };
  if (!holds.read) return { kind: "wait", text: "settled, but the registry could not be read just now" };
  if (!holds.answered) return { kind: "bad", text: "settled, but the registry has no answer for this request" };
  if (holds.seq === o.seq) return { kind: "ok", text: `same sha256 · ${holds.response} in the Validation Registry` };
  return { kind: "mid", text: `replaced by order #${holds.seq}: the registry now holds ${holds.response}` };
}

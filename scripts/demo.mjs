// Live demo across both chains. Base Sepolia: the demo agents point ERC-8004's Identity Registry at their registration
// files and ask CardCheckValidator to validate them in ERC-8004's Validation Registry. GenLayer Studio: CardCheck reads
// each request, the file, the domains and the endpoints, and scores the agent. Base Sepolia again: two attestors sign
// each order after reading it from GenLayer, it waits out the delay, the third attestor confirms it, and it is settled
// into the Validation Registry. On the way, the forgeries the reviews found (another in-range score with the original
// evidence hash) are tried: by one key alone, and by two compromised attestors as a later order for a request whose
// genuine score has landed, with the third attestor silent past the delay. Resumable: finished steps are kept in
// docs/demo-run.json.
//
//   node scripts/demo.mjs
//
// Needs the demo agents' site live (agents-site/), as the files' hashes are taken from what it serves.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { createAccount } from "genlayer-js";
import { keccak256 } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { client, log, read, setContract, sleep, write } from "./studio.mjs";
import { deployments, identityAbi, IDENTITY, keys, makeRequest, pub, send, tagText, tagWord, VALIDATION, validationAbi } from "./base.mjs";
import { artifact } from "./base.mjs";
import { attestationOf, canonicalOf, confirmationOf, genlayerOrder, sha256hex, studio } from "./attest.mjs";
import { baseOrder, queueAll, settleAll } from "./relay.mjs";
import { watchOnce } from "./watch.mjs";

const { abi: validatorAbi } = artifact("CardCheckValidator");

const d = deployments();
const SITE = "https://cardcheck-agents-bars26.vercel.app";
const scout = client(createAccount(keys.scout.key));
setContract(d.card_check);

const OUT = new URL("../docs/demo-run.json", import.meta.url);
mkdirSync(new URL("../docs/", import.meta.url), { recursive: true });
const run = existsSync(OUT) ? JSON.parse(readFileSync(OUT, "utf8")) : { deployments: d, site: SITE, steps: [], requests: {} };
const save = () => writeFileSync(OUT, JSON.stringify(run, null, 2));

let base = [];
async function step(name, fn) {
  if (run.steps.some((s) => s.name === name)) return console.log(`skip ${name} (done)`);
  console.log(`\n== ${name}`);
  const before = log.length;
  base = [];
  const note = await fn();
  console.log("  ->", typeof note === "string" ? note : JSON.stringify(note));
  run.steps.push({ name, at: new Date().toISOString(), note: note ?? null, genlayer: log.slice(before), base });
  save();
}

async function fileBytes(path) {
  const res = await fetch(`${SITE}/${path}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

async function pointAt(agent, path) {
  const id = BigInt(d.agents[agent].id);
  const uri = `${SITE}/${path}`;
  if ((await pub.readContract({ address: IDENTITY, abi: identityAbi, functionName: "tokenURI", args: [id] })) === uri) return `already ${uri}`;
  const r = await send("owner", { address: IDENTITY, abi: identityAbi, functionName: "setAgentUri", args: [id, uri] });
  base.push({ call: `setAgentUri(${id}, ${uri})`, tx: r.transactionHash });
  return `agent ${id} -> ${uri}`;
}

async function ask(label, agent, path) {
  const id = d.agents[agent].id;
  const uri = `${SITE}/${path}`;
  const req = await makeRequest(id, uri, await fileBytes(path));
  const r = await send("owner", { address: VALIDATION, abi: validationAbi, functionName: "validationRequest", args: [d.validator, BigInt(id), req.uri, req.hash] });
  base.push({ call: `validationRequest(${d.validator}, ${id}, data:…, ${req.hash})`, tx: r.transactionHash, block: Number(r.blockNumber) });
  run.requests[label] = { agent, agent_id: id, file: uri, request: JSON.parse(req.json), request_uri: req.uri, request_hash: req.hash, block: Number(r.blockNumber), tx: r.transactionHash };
  save();
  return `request ${req.hash} in block ${r.blockNumber}`;
}

async function check(label) {
  const q = run.requests[label];
  await write(scout, "scout", "check", [q.request_hash, q.block]);
  const c = JSON.parse(await read(scout, "get_check", [q.request_hash]));
  return `${c.response}/100: ${c.why}`;
}

async function recheck(label) {
  const q = run.requests[label];
  const c = JSON.parse(await read(scout, "get_check", [q.request_hash]));
  const wait = Date.parse(`${c.checked_at}Z`) + 10 * 60_000 + 20_000 - Date.now();
  if (wait > 0) { console.log(`  waiting ${Math.ceil(wait / 1000)} s for the recheck window`); await sleep(wait); }
  await write(scout, "scout", "recheck", [q.request_hash]);
  const after = JSON.parse(await read(scout, "get_check", [q.request_hash]));
  return `${after.response}/100: ${after.why}`;
}

async function registry() {
  const status = {};
  for (const [label, q] of Object.entries(run.requests)) {
    const s = await pub.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getValidationStatus", args: [q.request_hash] });
    status[label] = { response: s[2], tag: tagText(s[4]), lastUpdate: Number(s[5]) };
  }
  const summary = {};
  for (const [agent, a] of Object.entries(d.agents)) {
    const [count, avg] = await pub.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getSummary", args: [BigInt(a.id), [d.validator], tagWord()] });
    summary[agent] = { count: Number(count), average: avg };
  }
  run.registry = { status, summary, read_at: new Date().toISOString() };
  return { status, summary };
}

async function queue() {
  const rows = await queueAll();
  for (const r of rows) base.push({ call: `queue(${r.seq}) ${r.kind} agent ${r.agent_id} -> ${r.response}, signed by attestors 1 + 2`, tx: r.queue_tx, ready_at: new Date(r.ready_at * 1000).toISOString(), genlayer_hash: r.genlayer_hash, base_hash: r.base_hash, same: r.same });
  return rows.map((r) => `order ${r.seq} queued (${r.response}), same hash: ${r.same}`).join("; ");
}

async function settle() {
  const rows = await settleAll();
  for (const r of rows) base.push({ call: `settle(${r.seq}) ${r.kind} agent ${r.agent_id} -> ${r.response}`, tx: r.settle_tx, state: r.state, refused: r.refused || undefined });
  return { settled: rows.map((r) => `${r.seq}: ${r.state}`), ...(await registry()) };
}

/** The forged order: Tally's first request, another in-range score, the original response URI and evidence hash. */
async function forged() {
  const gl = studio();
  const genuine = await genlayerOrder(gl, d.card_check, 0);
  const seq = Number(await pub.readContract({ address: d.validator, abi: validatorAbi, functionName: "nextSeq" }));
  const o = { ...genuine, seq, response: genuine.response === 95 ? 90 : 95 };
  const hash = sha256hex(canonicalOf(o));
  const sign = (who) => privateKeyToAccount(keys[who].key).signMessage({ message: { raw: attestationOf(d.validator, hash) } });
  return { o, hash, sign };
}

async function forgeOneKey() {
  const { o, hash, sign } = await forged();
  // Sent with a fixed gas limit, so the refusal is on chain rather than only in a simulation.
  const r = await send("relayer", { address: d.validator, abi: validatorAbi, functionName: "queue", gas: 400_000n,
    args: [BigInt(o.seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, [await sign("attestor1")]] }, { allowRevert: true });
  let why = "";
  try {
    await pub.simulateContract({ account: keys.relayer.address, address: d.validator, abi: validatorAbi, functionName: "queue",
      args: [BigInt(o.seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, [await sign("attestor1")]] });
  } catch (err) { why = err?.cause?.data?.errorName ? `${err.cause.data.errorName}(${(err.cause.data.args || []).join(", ")})` : String(err?.shortMessage || err).slice(0, 120); }
  base.push({ call: `queue(${o.seq}) Tally -> ${o.response} with one signature (attestor 1)`, tx: r.transactionHash, status: r.status, refused: why, forged_hash: hash });
  if (r.status === "success") throw new Error("a one-key order was queued");
  return `reverted on chain: ${why}; nextSeq still ${o.seq}`;
}

async function forgeTwoKeys() {
  const { o, hash, sign } = await forged();
  const r = await send("relayer", { address: d.validator, abi: validatorAbi, functionName: "queue",
    args: [BigInt(o.seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, [await sign("attestor1"), await sign("attestor2")]] });
  const b = await baseOrder(d, validatorAbi, o.seq);
  run.forged = { seq: o.seq, response: o.response, hash };
  base.push({ call: `queue(${o.seq}) Tally -> ${o.response} signed by attestors 1 + 2 (compromised)`, tx: r.transactionHash, state: b.state, ready_at: new Date(b.readyAt * 1000).toISOString(), forged_hash: hash });
  return `order ${o.seq} queued with score ${o.response}: CardCheck never recorded it; ready at ${new Date(b.readyAt * 1000).toISOString()}`;
}

/** The v1.1 review's case: the delay is over, attestor 3 has said nothing. Both tries are sent, so the refusals are on chain. */
async function settleForged() {
  const gl = studio();
  const o = { ...(await genlayerOrder(gl, d.card_check, 0)), seq: run.forged.seq, response: run.forged.response };
  const b = await baseOrder(d, validatorAbi, o.seq);
  const now = Number((await pub.getBlock()).timestamp);
  if (b.state !== "queued" || b.hash !== run.forged.hash || b.readyAt > now) throw new Error(`the forged order is not ready: ${JSON.stringify(b)}`);
  const own = await privateKeyToAccount(keys.attestor1.key).signMessage({ message: { raw: confirmationOf(d.validator, b.hash) } });
  for (const [label, confirmed] of [["no confirmation", "0x"], ["attestor 1 confirming what it queued", own]]) {
    const request = { address: d.validator, abi: validatorAbi, functionName: "settle",
      args: [BigInt(o.seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, confirmed] };
    let why = "";
    try { await pub.simulateContract({ account: keys.relayer.address, ...request }); }
    catch (err) { why = err?.cause?.data?.errorName ? `${err.cause.data.errorName}(${(err.cause.data.args || []).join(", ")})` : String(err?.shortMessage || err).slice(0, 120); }
    const r = await send("relayer", { ...request, gas: 1_500_000n }, { allowRevert: true });
    base.push({ call: `settle(${o.seq}) Tally -> ${o.response}, ${label}`, tx: r.transactionHash, status: r.status, refused: why, forged_hash: b.hash });
    if (r.status === "success") throw new Error("the forged order settled");
  }
  const s = await pub.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getValidationStatus", args: [o.request_hash] });
  return `${now - b.readyAt} s after its delay the forged ${o.response} still cannot settle; the registry holds ${s[2]}, the score GenLayer recorded`;
}

async function veto() {
  const rows = await watchOnce({ who: "attestor3" });
  for (const r of rows) base.push({ call: `veto(${r.seq}) by attestor 3: ${r.reason}`, tx: r.veto_tx });
  const b = await baseOrder(d, validatorAbi, run.forged.seq);
  if (b.state !== "vetoed") throw new Error("the forged order was not vetoed");
  return `order ${run.forged.seq}: ${b.state} (${b.vetoReason}); the Validation Registry never saw ${run.forged.response}`;
}

await step("Tally points its ERC-8004 identity at tally.json", () => pointAt("tally", "agents/tally.json"));
await step("Lumen Garden Concierge points at garden-concierge.json", () => pointAt("concierge", "agents/garden-concierge.json"));
await step("Polyglot points at polyglot.json", () => pointAt("polyglot", "agents/polyglot.json"));
await step("Tally asks CardCheck for validation", () => ask("tally", "tally", "agents/tally.json"));
await step("Concierge asks CardCheck for validation", () => ask("concierge", "concierge", "agents/garden-concierge.json"));
await step("Polyglot asks CardCheck for validation", () => ask("polyglot", "polyglot", "agents/polyglot.json"));
await step("CardCheck checks Tally (honest: same domain, live A2A + MCP)", () => check("tally"));
await step("CardCheck checks the Concierge (borrows Lumen Garden's domain)", () => check("concierge"));
await step("CardCheck checks Polyglot (promises translation, serves echo)", () => check("polyglot"));
await step("Attestors 1 and 2 read the three orders from GenLayer, sign them, and queue them on Base", queue);
await step("Forgery 1: one key alone queues another score for Tally (the v1 review's case)", forgeOneKey);
await step("Forgery 2: attestors 1 and 2, compromised, queue that score for Tally as a later order", forgeTwoKeys);
await step("After the delay attestor 3 confirms the three genuine orders and they are settled into the Validation Registry", settle);
await step("The forged later score is past its delay too, with attestor 3 silent: settling it is refused (the v1.1 review's case)", settleForged);
await step("Attestor 3 comes back late, compares with GenLayer and vetoes it", veto);
await step("Tally swaps its registration file for tally-v2.json", () => pointAt("tally", "agents/tally-v2.json"));
await step("Recheck of Tally's first request: the file is no longer its own", () => recheck("tally"));
await step("Tally asks again, for tally-v2.json (adds ticket booking)", () => ask("tally-v2", "tally", "agents/tally-v2.json"));
await step("CardCheck checks Tally v2", () => check("tally-v2"));
await step("The vetoed number is queued again with CardCheck's recheck; the new order is queued", queue);
await step("After the delay attestor 3 confirms the recheck and the new score and they are settled", settle);

console.log("\nGenLayer stats", await read(scout, "stats"));
console.log("registry", JSON.stringify(run.registry, (k, v) => (typeof v === "bigint" ? Number(v) : v)));
save();

// Live demo across both chains. Base Sepolia: the demo agents point ERC-8004's Identity Registry at their registration
// files and ask CardCheckValidator to validate them in ERC-8004's Validation Registry. GenLayer Studio: CardCheck reads
// each request, the file, the domains and the endpoints, and scores the agent. Base Sepolia again: the relayer copies
// the scores into the Validation Registry. Resumable: finished steps are kept in docs/demo-run.json.
//
//   node scripts/demo.mjs
//
// Needs the demo agents' site live (agents-site/), as the files' hashes are taken from what it serves.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { createAccount } from "genlayer-js";
import { keccak256 } from "viem";
import { client, log, read, setContract, sleep, write } from "./studio.mjs";
import { deployments, identityAbi, IDENTITY, keys, makeRequest, pub, send, tagText, tagWord, VALIDATION, validationAbi } from "./base.mjs";
import { relayAll } from "./relay.mjs";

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

async function relay() {
  const rows = await relayAll();
  for (const r of rows) base.push({ call: `applyOrder(${r.seq}) ${r.kind} agent ${r.agent_id} -> ${r.response}`, tx: r.base_tx, genlayer_hash: r.genlayer_hash, base_hash: r.base_hash, same: r.same, refused: r.refused || undefined });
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
  return { relayed: rows.length, status, summary };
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
await step("Relayer writes the three scores into the Validation Registry", relay);
await step("Tally swaps its registration file for tally-v2.json", () => pointAt("tally", "agents/tally-v2.json"));
await step("Recheck of Tally's first request: the file is no longer its own", () => recheck("tally"));
await step("Tally asks again, for tally-v2.json (adds ticket booking)", () => ask("tally-v2", "tally", "agents/tally-v2.json"));
await step("CardCheck checks Tally v2", () => check("tally-v2"));
await step("Relayer writes the recheck and the new score", relay);

console.log("\nGenLayer stats", await read(scout, "stats"));
console.log("registry", JSON.stringify(run.registry, (k, v) => (typeof v === "bigint" ? Number(v) : v)));
save();

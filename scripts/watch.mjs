// The watcher: an attestor that vetoes any order queued on Base whose hash CardCheck on GenLayer did not record (or that
// CardCheck has no order for). One honest attestor running this within the delay is enough to stop a forgery signed by
// the other two.
//
//   node scripts/watch.mjs [attestor key name, default attestor3] [--every <seconds>]
//   WATCHER_KEY=0x… node scripts/watch.mjs        (the scheduled workflow: the key comes from a repository secret)
//
// Anyone can run the check without a key (it then only reports): node scripts/watch.mjs --dry

import { deployments, keys, pub, send } from "./base.mjs";
import { genlayerOrder, sha256hex, canonicalOf, studio } from "./attest.mjs";
import { baseOrder } from "./relay.mjs";

// Only what the watcher needs, so it runs without the Foundry build.
export const watcherAbi = [
  { type: "function", name: "nextSeq", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  ...["orderHash", "state", "readyAt", "refused", "vetoReason"].map((name) => ({
    type: "function", name, stateMutability: "view", inputs: [{ type: "uint64" }],
    outputs: [{ type: { orderHash: "bytes32", state: "uint8", readyAt: "uint64", refused: "string", vetoReason: "string" }[name] }],
  })),
  { type: "function", name: "veto", stateMutability: "nonpayable", inputs: [{ type: "uint64" }, { type: "string" }], outputs: [] },
];

export async function watchOnce({ who = "attestor3", dry = false, quiet = false } = {}) {
  const d = deployments();
  const abi = watcherAbi;
  const gl = studio();
  const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
  const now = Number((await pub.getBlock()).timestamp);
  const found = [];
  for (let seq = 0; seq < next; seq++) {
    const b = await baseOrder(d, abi, seq);
    if (b.state !== "queued" || b.readyAt <= now) continue;
    const o = await genlayerOrder(gl, d.card_check, seq);
    let reason = "";
    if (!o) reason = `CardCheck has no order ${seq}`;
    else if (sha256hex(canonicalOf(o)) !== String(o.hash).toLowerCase()) reason = `CardCheck's order ${seq} does not hash to its stored hash`;
    else if (String(o.hash).toLowerCase() !== b.hash.toLowerCase()) reason = `CardCheck recorded ${o.hash} for order ${seq}`;
    if (!reason) { if (!quiet) console.log(`order ${seq}: matches CardCheck`); continue; }
    const row = { seq, base_hash: b.hash, reason };
    if (!dry) {
      const r = await send(who, { address: d.validator, abi, functionName: "veto", args: [BigInt(seq), reason] });
      row.veto_tx = r.transactionHash;
    }
    if (!quiet) console.log(`order ${seq}: ${reason} -> ${dry ? "would veto" : `vetoed (${row.veto_tx})`}`);
    found.push(row);
  }
  return found;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const every = args.includes("--every") ? Number(args[args.indexOf("--every") + 1]) : 0;
  const who = process.env.WATCHER_KEY || args.find((a) => /^attestor\d$/.test(a)) || "attestor3";
  if (!dry && !who.startsWith("0x") && !keys[who]) throw new Error(`no key ${who}`);
  for (;;) {
    const found = await watchOnce({ who, dry });
    console.log(`${new Date().toISOString()} ${found.length ? `${found.length} vetoed` : "nothing to veto"}`);
    if (!every) break;
    await new Promise((r) => setTimeout(r, every * 1000));
  }
}

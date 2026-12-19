// The watcher, attestor 3. For each order queued on Base it reads the same number from CardCheck on GenLayer:
//   - different, or CardCheck has no such order: it vetoes it, and never confirms it;
//   - the same, and the delay is over: it confirms and settles it.
// An order cannot settle without this attestor (or another that did not queue it), so a slow or stopped watcher makes
// scores late; it never lets a forged one through.
//
//   node scripts/watch.mjs [attestor key name, default attestor3] [--every <seconds>]
//   WATCHER_KEY=0x… node scripts/watch.mjs        (the scheduled workflow: the key comes from a repository secret)
//
// Anyone can run the check without a key (it then only reports): node scripts/watch.mjs --dry

import { deployments, keys, pub, send } from "./base.mjs";
import { confirm, genlayerOrder, mismatch, studio } from "./attest.mjs";
import { baseOrder } from "./relay.mjs";

const order = ["uint64", "bytes32", "uint8", "string", "bytes32", "string"].map((type) => ({ type }));
// Only what the watcher needs, so it runs without the Foundry build.
export const watcherAbi = [
  { type: "function", name: "nextSeq", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  ...["orderHash", "state", "readyAt", "refused", "vetoReason"].map((name) => ({
    type: "function", name, stateMutability: "view", inputs: [{ type: "uint64" }],
    outputs: [{ type: { orderHash: "bytes32", state: "uint8", readyAt: "uint64", refused: "string", vetoReason: "string" }[name] }],
  })),
  { type: "function", name: "veto", stateMutability: "nonpayable", inputs: [{ type: "uint64" }, { type: "string" }], outputs: [] },
  { type: "function", name: "settle", stateMutability: "nonpayable", inputs: [...order, { type: "bytes" }], outputs: [{ type: "bool" }] },
];

/** Vetoes every queued order that differs from GenLayer; with `settle`, also settles the ready ones that match. */
export async function watchOnce({ who = "attestor3", dry = false, quiet = false, settle = false } = {}) {
  const d = deployments();
  const abi = watcherAbi;
  const gl = studio();
  const say = (s) => quiet || console.log(s);
  const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
  const now = Number((await pub.getBlock()).timestamp);
  const found = [];
  for (let seq = 0; seq < next; seq++) {
    const b = await baseOrder(d, abi, seq);
    if (b.state !== "queued") continue;
    const o = await genlayerOrder(gl, d.card_check, seq);
    const reason = mismatch(o, seq, b.hash);
    if (reason) {
      const row = { seq, base_hash: b.hash, reason };
      if (!dry) row.veto_tx = (await send(who, { address: d.validator, abi, functionName: "veto", args: [BigInt(seq), reason] })).transactionHash;
      say(`order ${seq}: ${reason} -> ${dry ? "would veto" : `vetoed (${row.veto_tx})`}`);
      found.push(row);
    } else if (dry || !settle || b.readyAt > now) {
      say(`order ${seq}: matches CardCheck${b.readyAt > now ? `, ready ${new Date(b.readyAt * 1000).toISOString()}` : ", ready to settle"}`);
    } else {
      const confirmed = await confirm({ key: who.startsWith("0x") ? who : keys[who].key, o, validator: d.validator, seq, baseHash: b.hash });
      const r = await send(who, { address: d.validator, abi, functionName: "settle",
        args: [BigInt(seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, confirmed] });
      say(`order ${seq}: matches CardCheck -> confirmed and settled (${r.transactionHash})`);
    }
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
    const found = await watchOnce({ who, dry, settle: true });
    console.log(`${new Date().toISOString()} ${found.length ? `${found.length} vetoed` : "nothing to veto"}`);
    if (!every) break;
    await new Promise((r) => setTimeout(r, every * 1000));
  }
}

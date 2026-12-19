// Carries CardCheck's orders from GenLayer Studio to CardCheckValidator on Base Sepolia:
//   1. queue: each new order, with signatures from two attestors that each read it from GenLayer (scripts/attest.mjs);
//      a vetoed number is queued again with the order CardCheck recorded;
//   2. settle: each queued order whose delay is over, with the fields CardCheck recorded and the confirmation of
//      attestor 3, which reads GenLayer again before it signs.
// The submitting key only pays gas: CardCheckValidator checks the signatures and the hashes.
//
//   node scripts/relay.mjs

import { artifact, deployments, keys, pub, send } from "./base.mjs";
import { attest, confirm, genlayerOrder, mismatch, studio } from "./attest.mjs";

const STATE = ["none", "queued", "applied", "refused", "vetoed"];
const SIGNERS = ["attestor1", "attestor2"];
const CONFIRMER = "attestor3";

export async function baseOrder(d, abi, seq) {
  const [hash, state, readyAt, refused, vetoReason] = await Promise.all(
    ["orderHash", "state", "readyAt", "refused", "vetoReason"].map((fn) =>
      pub.readContract({ address: d.validator, abi, functionName: fn, args: [BigInt(seq)] })),
  );
  return { seq, hash, state: STATE[Number(state)], readyAt: Number(readyAt), refused, vetoReason };
}

async function queueOne(d, abi, gl, seq, quiet) {
  const signed = [];
  for (const who of SIGNERS) signed.push(await attest({ key: keys[who].key, gl, cardCheck: d.card_check, validator: d.validator, seq }));
  const o = signed[0].order;
  const r = await send("relayer", {
    address: d.validator, abi, functionName: "queue",
    args: [BigInt(seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, signed.map((s) => s.signature)],
  });
  const b = await baseOrder(d, abi, seq);
  if (!quiet) console.log(`queued order ${seq} ${o.kind} agent ${o.agent_id} -> ${o.response}, ready ${new Date(b.readyAt * 1000).toISOString()} (${r.transactionHash})`);
  return { seq, kind: o.kind, agent_id: o.agent_id, response: o.response, queue_tx: r.transactionHash, ready_at: b.readyAt,
           genlayer_hash: o.hash, base_hash: b.hash, same: b.hash.toLowerCase() === o.hash.toLowerCase() };
}

/** Queues every order CardCheck has that Base has not, and every vetoed number again. */
export async function queueAll({ quiet = false } = {}) {
  const d = deployments();
  const { abi } = artifact("CardCheckValidator");
  const gl = studio();
  const done = [];
  const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
  for (let seq = 0; seq < next; seq++) {
    if ((await baseOrder(d, abi, seq)).state === "vetoed" && (await genlayerOrder(gl, d.card_check, seq))) done.push(await queueOne(d, abi, gl, seq, quiet));
  }
  for (let seq = next; await genlayerOrder(gl, d.card_check, seq); seq++) done.push(await queueOne(d, abi, gl, seq, quiet));
  return done;
}

/** Settles every queued order whose delay is over, with the fields CardCheck recorded and attestor 3's confirmation. */
export async function settleReady({ quiet = false } = {}) {
  const d = deployments();
  const { abi } = artifact("CardCheckValidator");
  const gl = studio();
  const done = [];
  const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
  const now = Number((await pub.getBlock()).timestamp);
  for (let seq = 0; seq < next; seq++) {
    const b = await baseOrder(d, abi, seq);
    if (b.state !== "queued" || b.readyAt > now) continue;
    const o = await genlayerOrder(gl, d.card_check, seq);
    if (mismatch(o, seq, b.hash)) {
      if (!quiet) console.log(`order ${seq} on Base is not the order CardCheck recorded: not settling it`);
      continue;
    }
    const confirmed = await confirm({ key: keys[CONFIRMER].key, o, validator: d.validator, seq, baseHash: b.hash });
    const r = await send("relayer", { address: d.validator, abi, functionName: "settle",
      args: [BigInt(seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, confirmed] });
    const after = await baseOrder(d, abi, seq);
    if (!quiet) console.log(`settled order ${seq} ${o.kind} agent ${o.agent_id} -> ${after.state}${after.refused ? `: ${after.refused}` : ""} (${r.transactionHash})`);
    done.push({ seq, kind: o.kind, agent_id: o.agent_id, response: o.response, settle_tx: r.transactionHash, state: after.state, refused: after.refused });
  }
  return done;
}

/** Waits until every queued order is ready, then settles them all. */
export async function settleAll({ quiet = false } = {}) {
  const d = deployments();
  const { abi } = artifact("CardCheckValidator");
  const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
  let latest = 0;
  for (let seq = 0; seq < next; seq++) {
    const b = await baseOrder(d, abi, seq);
    if (b.state === "queued") latest = Math.max(latest, b.readyAt);
  }
  for (;;) {
    const now = Number((await pub.getBlock()).timestamp);
    if (now >= latest) break;
    if (!quiet) console.log(`  waiting ${latest - now} s for the delay to end`);
    await new Promise((r) => setTimeout(r, Math.min(60, latest - now + 5) * 1000));
  }
  return settleReady({ quiet });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const q = await queueAll();
  const s = await settleReady();
  console.log(`${q.length} queued, ${s.length} settled`);
}

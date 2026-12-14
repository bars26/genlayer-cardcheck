// The relayer: copies CardCheck's orders from GenLayer Studio to CardCheckValidator on Base Sepolia, in order, each
// once (CardCheckValidator then answers in ERC-8004's Validation Registry), and checks that both chains hash the same
// text for every order.
//
//   node scripts/relay.mjs
//
// Anyone can run it; only the relayer key can apply orders, and CardCheckValidator refuses any order out of sequence.

import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { artifact, deployments, pub, send } from "./base.mjs";

/** Studio answers "busy" now and then: retry reads a few times. */
export async function studioRead(gl, req) {
  for (let i = 1; ; i++) {
    try {
      return await gl.readContract(req);
    } catch (err) {
      if (i >= 8 || !/busy|rate limit|fetch failed|50[234]|not valid JSON/i.test(String(err?.details || err?.message))) throw err;
      await new Promise((r) => setTimeout(r, 4000 * i));
    }
  }
}

export async function relayAll({ quiet = false } = {}) {
  const d = deployments();
  const { abi } = artifact("CardCheckValidator");
  const gl = createClient({ chain: studionet, endpoint: "https://studio.genlayer.com/api" });
  const done = [];
  for (;;) {
    const next = Number(await pub.readContract({ address: d.validator, abi, functionName: "nextSeq" }));
    const feed = JSON.parse(await studioRead(gl, { address: d.card_check, functionName: "list_orders", args: [next, 25] }));
    if (!feed.orders.length) break;
    for (const o of feed.orders) {
      const r = await send("relayer", {
        address: d.validator, abi, functionName: "applyOrder",
        args: [BigInt(o.seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag],
      });
      const onBase = await pub.readContract({ address: d.validator, abi, functionName: "orderHash", args: [BigInt(o.seq)] });
      const refused = await pub.readContract({ address: d.validator, abi, functionName: "refused", args: [BigInt(o.seq)] });
      const row = { seq: o.seq, kind: o.kind, agent_id: o.agent_id, response: o.response, base_tx: r.transactionHash,
                    genlayer_hash: o.hash, base_hash: onBase, same: onBase.toLowerCase() === o.hash.toLowerCase(), refused };
      if (!quiet) console.log(`order ${o.seq} ${o.kind} agent ${o.agent_id} -> ${o.response} on Base ${r.transactionHash} hashes ${row.same ? "match" : "DIFFER"}${refused ? ` refused: ${refused}` : ""}`);
      if (!row.same) throw new Error(`order ${o.seq}: the two chains hash different text`);
      done.push(row);
    }
  }
  return done;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = await relayAll();
  console.log(rows.length ? `${rows.length} order(s) relayed` : "nothing to relay");
}

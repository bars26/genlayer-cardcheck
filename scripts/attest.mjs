// An attestor for CardCheckValidator on Base. It signs an order only after reading it from CardCheck on GenLayer and
// recomputing the sha256 of its canonical text: it never signs what CardCheck did not record.
//
//   node scripts/attest.mjs <seq> <attestor key name>     prints the signature
//
// CardCheckValidator queues an order only with signatures from 2 of its 3 attestors, and settles it only with the
// confirmation of one that did not sign it into the queue (scripts/watch.mjs, attestor-site/api/confirm.ts).

import { createHash } from "crypto";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { encodeAbiParameters, keccak256, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const CHAIN_ID = 84532; // Base Sepolia

/** "seq|requestHash|response|uriHash|responseHash|tag", as CardCheck and CardCheckValidator.canonical build it. */
export const canonicalOf = (o) =>
  `${o.seq}|${o.request_hash.toLowerCase()}|${o.response}|${keccak256(toBytes(o.response_uri))}|${o.response_hash.toLowerCase()}|${o.tag}`;
export const sha256hex = (s) => "0x" + createHash("sha256").update(s, "utf8").digest("hex");

/** CardCheckValidator.attestation(hash): what an attestor signs (EIP-191 personal_sign of these 32 bytes). */
export const attestationOf = (validator, hash, chainId = CHAIN_ID) =>
  keccak256(encodeAbiParameters(
    [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }],
    ["CardCheck order", BigInt(chainId), validator, hash],
  ));

/** CardCheckValidator.confirmation(hash): what an attestor that did not queue the order signs to let it settle. */
export const confirmationOf = (validator, hash, chainId = CHAIN_ID) =>
  keccak256(encodeAbiParameters(
    [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }],
    ["CardCheck confirmation", BigInt(chainId), validator, hash],
  ));

export const studio = () => createClient({ chain: studionet, endpoint: "https://studio.genlayer.com/api" });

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

/** CardCheck's order `seq` as GenLayer stores it, or null. */
export async function genlayerOrder(gl, cardCheck, seq) {
  const feed = JSON.parse(await studioRead(gl, { address: cardCheck, functionName: "list_orders", args: [seq, 1] }));
  const o = feed.orders[0];
  return o && Number(o.seq) === Number(seq) ? o : null;
}

/** The order's hash, after checking that its fields hash to what CardCheck stored. */
export function verifiedHash(o) {
  const h = sha256hex(canonicalOf(o));
  if (h !== String(o.hash).toLowerCase()) throw new Error(`order ${o.seq}: its fields do not hash to CardCheck's ${o.hash}`);
  return h;
}

/** Reads order `seq` from GenLayer, checks it, and signs it with `key`. */
export async function attest({ key, gl = studio(), cardCheck, validator, seq }) {
  const o = await genlayerOrder(gl, cardCheck, seq);
  if (!o) throw new Error(`CardCheck has no order ${seq}`);
  const hash = verifiedHash(o);
  const signature = await privateKeyToAccount(key).signMessage({ message: { raw: attestationOf(validator, hash) } });
  return { order: o, hash, signature };
}

/** Why the order queued on Base as `baseHash` is not CardCheck's order `seq`, or "" when it is. */
export function mismatch(o, seq, baseHash) {
  if (!o) return `CardCheck has no order ${seq}`;
  if (sha256hex(canonicalOf(o)) !== String(o.hash).toLowerCase()) return `CardCheck's order ${seq} does not hash to its stored hash`;
  if (String(o.hash).toLowerCase() !== String(baseHash).toLowerCase()) return `CardCheck recorded ${o.hash} for order ${seq}`;
  return "";
}

/** Signs the confirmation of the order queued on Base as `baseHash`, only if CardCheck recorded exactly that order. */
export async function confirm({ key, o, validator, seq, baseHash }) {
  const why = mismatch(o, seq, baseHash);
  if (why) throw new Error(`not confirming: ${why}`);
  return privateKeyToAccount(key).signMessage({ message: { raw: confirmationOf(validator, baseHash) } });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { deployments, keys } = await import("./base.mjs");
  const d = deployments();
  const [seq, who = "attestor1"] = process.argv.slice(2);
  const r = await attest({ key: keys[who].key, cardCheck: d.card_check, validator: d.validator, seq: Number(seq) });
  console.log(JSON.stringify({ seq: Number(seq), attestor: keys[who].address, hash: r.hash, signature: r.signature }));
}

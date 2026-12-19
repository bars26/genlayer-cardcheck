// Carries CardCheck's orders from GenLayer Studio to CardCheckValidator on Base Sepolia:
//   queue  - each new order (and each vetoed number again), with signatures from attestors 1 and 2. Each attestor reads
//            the order from GenLayer and recomputes the sha256 of its canonical text before signing.
//   settle - each queued order whose 30-minute delay is over, with the fields CardCheck recorded and the confirmation of
//            attestor 3, asked from its own deployment (attestor-site/api/confirm.ts). Without it nothing settles.
//
// Anyone may trigger it (the site does after a check). CardCheckValidator checks the signatures and hashes itself, so
// the submitting key (SUBMITTER_KEY, gas only) has no say. In this demo the two signing attestors (ATTESTOR1_KEY,
// ATTESTOR2_KEY) run here; attestor 3 holds its own key elsewhere and vetoes what CardCheck did not record. Independent
// operators would each run their own attestor.

import { createPublicClient, createWalletClient, encodeAbiParameters, http, keccak256, sha256, toBytes, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

// Self-contained on purpose (no imports from ../src): kept in sync with src/config.ts.
const CARD_CHECK = "0x2a2BF618C4CaAe2a0479D5d85710a23aF68025Ca"; // GenLayer Studio
const VALIDATOR = "0xcbb285f8f8d5d36f45dba282f8029ea8097ce216"; // Base Sepolia
const ATTESTOR3 = "https://cardcheck-attestor3-bars26.vercel.app/api/confirm";
const STUDIO_RPC = "https://studio.genlayer.com/api";
const orderInputs = [{ name: "seq", type: "uint64" }, { name: "requestHash", type: "bytes32" }, { name: "response", type: "uint8" },
  { name: "responseURI", type: "string" }, { name: "responseHash", type: "bytes32" }, { name: "tag", type: "string" }] as const;
const abi = [
  { type: "function", name: "nextSeq", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  { type: "function", name: "orderHash", stateMutability: "view", inputs: [{ type: "uint64" }], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "state", stateMutability: "view", inputs: [{ type: "uint64" }], outputs: [{ type: "uint8" }] },
  { type: "function", name: "readyAt", stateMutability: "view", inputs: [{ type: "uint64" }], outputs: [{ type: "uint64" }] },
  { type: "function", name: "queue", stateMutability: "nonpayable", inputs: [...orderInputs, { name: "signatures", type: "bytes[]" }], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "settle", stateMutability: "nonpayable", inputs: [...orderInputs, { name: "confirmed", type: "bytes" }], outputs: [{ type: "bool" }] },
] as const;

type Order = { seq: number; request_hash: Hex; response: number; response_uri: string; response_hash: Hex; tag: string; hash: string };

declare const process: { env: Record<string, string | undefined> };
export const config = { maxDuration: 60 };
let last = 0;

const canonical = (o: Order) =>
  `${o.seq}|${o.request_hash.toLowerCase()}|${o.response}|${keccak256(toBytes(o.response_uri))}|${o.response_hash.toLowerCase()}|${o.tag}`;
const sha = (s: string) => sha256(toBytes(s));
const attestation = (hash: Hex) => keccak256(encodeAbiParameters(
  [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }], ["CardCheck order", 84532n, VALIDATOR, hash]));

export async function POST() {
  const keys = [process.env.SUBMITTER_KEY, process.env.ATTESTOR1_KEY, process.env.ATTESTOR2_KEY];
  if (keys.some((k) => !k)) return Response.json({ error: "Attestors are not configured here." }, { status: 503 });
  if (Date.now() - last < 10_000) return Response.json({ skipped: "ran moments ago" });
  last = Date.now();

  const transport = http("https://sepolia.base.org");
  const base = createPublicClient({ chain: baseSepolia, transport });
  const wallet = createWalletClient({ chain: baseSepolia, transport, account: privateKeyToAccount(keys[0] as Hex) });
  const read = async (seq: number): Promise<Order | null> => {
    // Each attestor reads GenLayer itself.
    const gl = createClient({ chain: studionet, endpoint: STUDIO_RPC });
    const feed = JSON.parse(String(await gl.readContract({ address: CARD_CHECK, functionName: "list_orders", args: [BigInt(seq), 1n] })));
    const o = feed.orders[0];
    return o && Number(o.seq) === seq ? o : null;
  };
  const attest = async (key: string, seq: number) => {
    const o = await read(seq);
    if (!o) throw new Error(`CardCheck has no order ${seq}`);
    const h = sha(canonical(o));
    if (h !== o.hash.toLowerCase()) throw new Error(`order ${seq} does not hash to CardCheck's stored hash`);
    return { o, h, sig: await privateKeyToAccount(key as Hex).signMessage({ message: { raw: attestation(h) } }) };
  };
  const view = (functionName: "orderHash" | "state" | "readyAt", seq: number) =>
    base.readContract({ address: VALIDATOR, abi, functionName, args: [BigInt(seq)] });

  /** Attestor 3's confirmation of a queued order; it vetoes the order instead when GenLayer has another one. */
  const askThird = async (seq: number): Promise<Hex> => {
    const res = await fetch(`${ATTESTOR3}?seq=${seq}`, { signal: AbortSignal.timeout(20_000) });
    const r: any = await res.json().catch(() => ({}));
    if (r.vetoed) throw new Error(`attestor 3 vetoed it: ${r.vetoed}`);
    if (!/^0x[0-9a-fA-F]{130}$/.test(r.signature ?? "")) throw new Error(`attestor 3 has not confirmed it${r.error ? `: ${r.error}` : ""}`);
    return r.signature;
  };

  const done: { step: string; seq: number; tx?: string; error?: string }[] = [];
  const queue = async (seq: number) => {
    try {
      const [a, b] = [await attest(keys[1]!, seq), await attest(keys[2]!, seq)];
      const o = a.o;
      const tx = await wallet.writeContract({ address: VALIDATOR, abi, functionName: "queue",
        args: [BigInt(seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, [a.sig, b.sig]] });
      await base.waitForTransactionReceipt({ hash: tx });
      done.push({ step: "queued", seq, tx });
    } catch (err: any) {
      done.push({ step: "queue", seq, error: String(err?.shortMessage || err?.message || err).slice(0, 200) });
    }
  };

  const next = Number(await base.readContract({ address: VALIDATOR, abi, functionName: "nextSeq" }));
  const now = Number((await base.getBlock()).timestamp);
  // Settle ready orders and queue vetoed numbers again (newest 40).
  for (let seq = Math.max(0, next - 40); seq < next; seq++) {
    const st = Number(await view("state", seq));
    if (st === 4 && (await read(seq))) await queue(seq);
    if (st !== 1) continue;
    const o = await read(seq);
    if (!o || sha(canonical(o)) !== String(await view("orderHash", seq)).toLowerCase()) {
      // Attestor 3 sees the same difference and vetoes the order, which frees the number.
      const why = await askThird(seq).then(() => "", (e) => String(e?.message || e).slice(0, 160));
      done.push({ step: "settle", seq, error: `the order on Base is not the order CardCheck recorded (${why || "attestor 3 confirmed it"})` });
      continue;
    }
    if (Number(await view("readyAt", seq)) > now) continue;
    try {
      const confirmed = await askThird(seq);
      const tx = await wallet.writeContract({ address: VALIDATOR, abi, functionName: "settle",
        args: [BigInt(seq), o.request_hash, o.response, o.response_uri, o.response_hash, o.tag, confirmed] });
      await base.waitForTransactionReceipt({ hash: tx });
      done.push({ step: "settled", seq, tx });
    } catch (err: any) {
      done.push({ step: "settle", seq, error: String(err?.shortMessage || err?.message || err).slice(0, 200) });
    }
  }
  // Queue new orders.
  for (let seq = next; seq < next + 10 && (await read(seq)); seq++) await queue(seq);
  return Response.json({ validator: VALIDATOR, done });
}

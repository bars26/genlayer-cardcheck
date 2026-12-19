// Attestor 3 of CardCheckValidator, on its own deployment with its own key (ATTESTOR3_KEY): the site that holds
// attestors 1 and 2 (site/api/relay.ts) cannot sign for it. For ?seq=N it reads order N from CardCheck on GenLayer and
// the order queued under that number on Base:
//   same      -> { signature }: the confirmation CardCheckValidator.settle needs
//   different -> { vetoed }: the queued order is vetoed, nothing is signed
// Anyone may call it: it takes only a number, and signs only what CardCheck recorded.

import { createPublicClient, createWalletClient, encodeAbiParameters, http, keccak256, sha256, toBytes, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

// Kept in sync with ../deployments.json.
const CARD_CHECK = "0x2a2BF618C4CaAe2a0479D5d85710a23aF68025Ca"; // GenLayer Studio
const VALIDATOR = "0xcbb285f8f8d5d36f45dba282f8029ea8097ce216"; // Base Sepolia
const abi = [
  { type: "function", name: "orderHash", stateMutability: "view", inputs: [{ type: "uint64" }], outputs: [{ type: "bytes32" }] },
  { type: "function", name: "state", stateMutability: "view", inputs: [{ type: "uint64" }], outputs: [{ type: "uint8" }] },
  { type: "function", name: "veto", stateMutability: "nonpayable", inputs: [{ type: "uint64" }, { type: "string" }], outputs: [] },
] as const;
const QUEUED = 1;

type Order = { seq: number; request_hash: Hex; response: number; response_uri: string; response_hash: Hex; tag: string; hash: string };

declare const process: { env: Record<string, string | undefined> };
export const config = { maxDuration: 60 };

const canonical = (o: Order) =>
  `${o.seq}|${o.request_hash.toLowerCase()}|${o.response}|${keccak256(toBytes(o.response_uri))}|${o.response_hash.toLowerCase()}|${o.tag}`;
const confirmation = (hash: Hex) => keccak256(encodeAbiParameters(
  [{ type: "string" }, { type: "uint256" }, { type: "address" }, { type: "bytes32" }], ["CardCheck confirmation", 84532n, VALIDATOR, hash]));

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("seq") ?? "";
  if (!/^\d{1,9}$/.test(raw)) return Response.json({ error: "seq: an order number" }, { status: 400 });
  const key = process.env.ATTESTOR3_KEY;
  if (!key) return Response.json({ error: "Attestor 3 is not configured here." }, { status: 503 });
  const seq = Number(raw);
  try {
    const transport = http("https://sepolia.base.org");
    const base = createPublicClient({ chain: baseSepolia, transport });
    const account = privateKeyToAccount(key as Hex);
    const view = (functionName: "orderHash" | "state") => base.readContract({ address: VALIDATOR, abi, functionName, args: [BigInt(seq)] });
    const [queued, state] = await Promise.all([view("orderHash"), view("state")]);
    if (Number(state) !== QUEUED) return Response.json({ seq, error: "not queued on Base" }, { status: 409 });

    const gl = createClient({ chain: studionet, endpoint: "https://studio.genlayer.com/api" });
    const feed = JSON.parse(String(await gl.readContract({ address: CARD_CHECK, functionName: "list_orders", args: [BigInt(seq), 1n] })));
    // A read that fails throws above: only a complete answer from CardCheck can confirm or veto.
    if (!Array.isArray(feed?.orders)) throw new Error("CardCheck gave no list of orders");
    const o: Order | undefined = feed.orders[0] && Number(feed.orders[0].seq) === seq ? feed.orders[0] : undefined;
    const why = !o ? `CardCheck has no order ${seq}`
      : sha256(toBytes(canonical(o))) !== o.hash.toLowerCase() ? `CardCheck's order ${seq} does not hash to its stored hash`
      : o.hash.toLowerCase() !== String(queued).toLowerCase() ? `CardCheck recorded ${o.hash} for order ${seq}` : "";
    if (why) {
      const wallet = createWalletClient({ chain: baseSepolia, transport, account });
      const tx = await wallet.writeContract({ address: VALIDATOR, abi, functionName: "veto", args: [BigInt(seq), why] });
      return Response.json({ seq, hash: queued, vetoed: why, tx });
    }
    return Response.json({ seq, hash: queued, attestor: account.address, signature: await account.signMessage({ message: { raw: confirmation(queued as Hex) } }) });
  } catch (err: any) {
    return Response.json({ seq, error: String(err?.shortMessage || err?.message || err).slice(0, 200) }, { status: 502 });
  }
}

// The relayer: copies CardCheck's orders from GenLayer Studio to CardCheckValidator on Base Sepolia, in order, each
// once; CardCheckValidator then answers in ERC-8004's Validation Registry.
//
// Anyone may trigger it (the site does after a check): it can only do what CardCheck's orders say, and
// CardCheckValidator refuses an order out of sequence, so the worst a caller can do is make it run early. The key is
// RELAYER_KEY (server only); CardCheckValidator accepts orders from this one address.

import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";

// Self-contained on purpose (no imports from ../src): kept in sync with src/config.ts.
const CARD_CHECK = "0x9008e4A8f74CEF1A5678751471952c01378D607B"; // GenLayer Studio
const VALIDATOR = "0x7b43bdf73ccfd37c78f47bf17355a4e67d6ebccc"; // Base Sepolia
const STUDIO_RPC = "https://studio.genlayer.com/api";
const abi = [
  { type: "function", name: "nextSeq", stateMutability: "view", inputs: [], outputs: [{ type: "uint64" }] },
  { type: "function", name: "applyOrder", stateMutability: "nonpayable",
    inputs: [{ name: "seq", type: "uint64" }, { name: "requestHash", type: "bytes32" }, { name: "response", type: "uint8" },
             { name: "responseURI", type: "string" }, { name: "responseHash", type: "bytes32" }, { name: "tag", type: "string" }],
    outputs: [{ name: "applied", type: "bool" }] },
] as const;

declare const process: { env: Record<string, string | undefined> };

export const config = { maxDuration: 60 };

let last = 0;

export async function POST() {
  const key = process.env.RELAYER_KEY;
  if (!key) return Response.json({ error: "The relayer is not configured here." }, { status: 503 });
  if (Date.now() - last < 10_000) return Response.json({ skipped: "ran moments ago" });
  last = Date.now();

  const account = privateKeyToAccount(key as Hex);
  const transport = http("https://sepolia.base.org");
  const base = createPublicClient({ chain: baseSepolia, transport });
  const wallet = createWalletClient({ chain: baseSepolia, transport, account });
  const gl = createClient({ chain: studionet, endpoint: STUDIO_RPC });

  const done: { seq: number; kind: string; tx?: string; error?: string }[] = [];
  const next = Number(await base.readContract({ address: VALIDATOR, abi, functionName: "nextSeq" }));
  const feed = JSON.parse(String(await gl.readContract({ address: CARD_CHECK, functionName: "list_orders", args: [BigInt(next), 25n] })));
  for (const o of feed.orders) {
    try {
      const tx = await wallet.writeContract({ address: VALIDATOR, abi, functionName: "applyOrder",
        args: [BigInt(o.seq), o.request_hash as Hex, o.response, o.response_uri, o.response_hash as Hex, o.tag] });
      await base.waitForTransactionReceipt({ hash: tx });
      done.push({ seq: o.seq, kind: o.kind, tx });
    } catch (err: any) {
      done.push({ seq: o.seq, kind: o.kind, error: String(err?.shortMessage || err).slice(0, 200) });
      break; // the next order cannot land before this one
    }
  }
  return Response.json({ relayer: account.address, done });
}

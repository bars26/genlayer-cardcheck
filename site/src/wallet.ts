// MetaMask writes: an agent in ERC-8004's Identity Registry and a validation request on Base Sepolia, CardCheck.check
// and recheck on GenLayer Studio, and the relay trigger.

import { createWalletClient, custom, decodeEventLog, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { identityAbi, validationAbi } from "./abi";
import { base, requestFor } from "./chain";
import { CARD_CHECK, IDENTITY, SANDBOX, STUDIO_RPC, VALIDATION, VALIDATOR } from "./config";

declare global { interface Window { ethereum?: any } }

const BASE_HEX = "0x14a34"; // 84532
const STUDIO_HEX = "0xf22f"; // 61999

async function onChain(hex: string, add: any) {
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (e: any) {
    if (e?.code !== 4902) throw e;
    await window.ethereum.request({ method: "wallet_addEthereumChain", params: [add] });
  }
}
const toBase = () => onChain(BASE_HEX, {
  chainId: BASE_HEX, chainName: "Base Sepolia", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://sepolia.base.org"], blockExplorerUrls: ["https://sepolia.basescan.org"] });
const toStudio = () => onChain(STUDIO_HEX, {
  chainId: STUDIO_HEX, chainName: "GenLayer Studio", nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 },
  rpcUrls: [STUDIO_RPC], blockExplorerUrls: ["https://explorer-studio.genlayer.com"] });

export async function connect(): Promise<Hex> {
  if (!window.ethereum) throw new Error("MetaMask is not installed in this browser.");
  const [owner] = await window.ethereum.request({ method: "eth_requestAccounts" });
  return owner;
}

async function baseWrite(owner: Hex, request: any, onStatus: (s: string) => void) {
  await toBase();
  await base.simulateContract({ ...request, account: owner }).catch((e: any) => { throw new Error(e?.shortMessage || String(e)); });
  onStatus("Approve the Base Sepolia transaction in MetaMask…");
  const w = createWalletClient({ account: owner, chain: baseSepolia, transport: custom(window.ethereum) });
  const hash = await w.writeContract(request);
  onStatus("Waiting for Base Sepolia…");
  const rc = await base.waitForTransactionReceipt({ hash });
  if (rc.status !== "success") throw new Error(`the transaction reverted: ${hash}`);
  return rc;
}

/** Registers a new agent owned by the connected account; returns its id. */
export async function registerAgent(owner: Hex, s: (x: string) => void) {
  const rc = await baseWrite(owner, { address: IDENTITY, abi: identityAbi, functionName: "register", args: [] }, s);
  for (const log of rc.logs) {
    try {
      const ev: any = decodeEventLog({ abi: identityAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Transfer") return { id: Number(ev.args.tokenId), tx: rc.transactionHash };
    } catch { /* another event */ }
  }
  throw new Error("no agent id in the transaction");
}

export const pointAtSandbox = (owner: Hex, id: number, s: (x: string) => void) =>
  baseWrite(owner, { address: IDENTITY, abi: identityAbi, functionName: "setAgentUri", args: [BigInt(id), SANDBOX(id)] }, s)
    .then((rc) => ({ uri: SANDBOX(id), tx: rc.transactionHash }));

/** Asks CardCheckValidator to validate agent `id` for the registration file it points at now. */
export async function askValidation(owner: Hex, id: number, s: (x: string) => void) {
  const uri = await base.readContract({ address: IDENTITY, abi: identityAbi, functionName: "tokenURI", args: [BigInt(id)] });
  if (!uri) throw new Error(`agent ${id} has no registration file yet`);
  s("Reading the registration file to hash it…");
  const req = await requestFor(id, uri);
  const rc = await baseWrite(owner, { address: VALIDATION, abi: validationAbi, functionName: "validationRequest",
    args: [VALIDATOR, BigInt(id), req.uri, req.hash] }, s);
  return { requestHash: req.hash, block: Number(rc.blockNumber), tx: rc.transactionHash, file: uri };
}

async function fundStudio(owner: string) {
  // Studio's test faucet: GEN for fees, no value.
  await fetch(STUDIO_RPC, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sim_fundAccount", params: [owner, 10 * 1e18] }) }).catch(() => {});
}

/** One GenLayer write from MetaMask; resolves with the returned JSON, or throws the contract's refusal. */
async function studioWrite(owner: Hex, functionName: string, args: unknown[], onStatus: (s: string) => void) {
  await toStudio();
  await fundStudio(owner);
  const c = createClient({ chain: studionet, account: owner as any });
  const est = await c.estimateTransactionFees({ leaderTimeunitsAllocation: 500n, validatorTimeunitsAllocation: 500n });
  onStatus("Approve the GenLayer transaction in MetaMask…");
  const hash = await c.writeContract({ address: CARD_CHECK, functionName, args: args as any, value: 0n,
    fees: { distribution: est.distribution, feeValue: est.feeValue } } as any);
  onStatus("GenLayer validators are reading the agent (one to three minutes)…");
  const rc: any = await c.waitForTransactionReceipt({ hash: hash as any, status: "ACCEPTED" as any, retries: 300, interval: 5000 });
  const lr = rc?.consensus_data?.leader_receipt;
  const first = Array.isArray(lr) ? lr[0] : lr;
  const payload = first?.result?.payload;
  if (first?.execution_result !== "SUCCESS") throw new Error(typeof payload === "string" ? payload : "refused: see the transaction");
  let out: any = payload?.readable ?? payload;
  try { out = JSON.parse(out); } catch { /* plain text */ }
  return { hash: String(hash), out };
}

export const check = (owner: Hex, requestHash: string, block: number, s: (x: string) => void) =>
  studioWrite(owner, "check", [requestHash, BigInt(block)], s);
export const recheck = (owner: Hex, requestHash: string, s: (x: string) => void) =>
  studioWrite(owner, "recheck", [requestHash], s);

export async function relay(): Promise<any> {
  const res = await fetch("/api/relay", { method: "POST" });
  return res.json();
}

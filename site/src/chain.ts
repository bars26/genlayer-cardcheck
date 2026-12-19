// Reads: CardCheck on GenLayer Studio; ERC-8004's registries and CardCheckValidator on Base Sepolia.

import { createPublicClient, decodeEventLog, http, keccak256, stringToHex, type Hex } from "viem";
import { baseSepolia } from "viem/chains";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { identityAbi, validationAbi, validatorAbi } from "./abi";
import { judgeOrder, judgeRegistry, type Holds } from "./judge";
import { AGENT_REGISTRY, BASE_RPC, CARD_CHECK, IDENTITY, IPFS_GATEWAY, STUDIO_RPC, TAG, VALIDATION, VALIDATOR } from "./config";

export const base = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC), batch: { multicall: true } });
const studio = createClient({ chain: studionet, endpoint: STUDIO_RPC });
export const tagWord = stringToHex(TAG, { size: 32 });

async function view(functionName: string, args: unknown[]): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const raw = await studio.readContract({ address: CARD_CHECK, functionName, args: args as any });
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      if (i >= 4) throw e;
      await new Promise((r) => setTimeout(r, 2500 * (i + 1)));
    }
  }
}

export type Reading = {
  state: string; name?: string; file_uri?: string; answer?: string;
  domains?: { host: string; claims_agent: boolean; how: string }[];
  endpoints?: { kind: string; endpoint: string; live: boolean; status?: number; items?: string[] }[];
};
export type Check = {
  request_hash: string; block: number; agent_id: number; name: string; file_uri: string; response: number; why: string;
  reading: Reading; response_hash: string; checked_at: string; first_checked_at: string; n_checks: number; last_seq: number;
};
export type Order = { seq: number; kind: string; request_hash: string; agent_id: number; response: number; response_uri: string;
  uri_hash: string; response_hash: string; tag: string; why: string; at: string; by: string; hash: string };

export const getCheck = (h: string): Promise<Check | null> => view("get_check", [h]);
export const checksForAgent = (id: number): Promise<Check[]> => view("checks_for_agent", [BigInt(id)]);
export const listChecks = (start = 0): Promise<{ total: number; checks: Check[] }> => view("list_checks", [BigInt(start), 25n]);
export const listOrders = (start = 0): Promise<{ total: number; orders: Order[] }> => view("list_orders", [BigInt(start), 25n]);
export const stats = (): Promise<{ requests: number; orders: number }> => view("stats", []);

export async function agentOnBase(id: number) {
  const [owner, uri, summary] = await Promise.all([
    base.readContract({ address: IDENTITY, abi: identityAbi, functionName: "ownerOf", args: [BigInt(id)] }).catch(() => null),
    base.readContract({ address: IDENTITY, abi: identityAbi, functionName: "tokenURI", args: [BigInt(id)] }).catch(() => null),
    base.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getSummary", args: [BigInt(id), [VALIDATOR], tagWord] }).catch(() => null),
  ]);
  return { owner, uri, count: summary ? Number(summary[0]) : 0, average: summary ? Number(summary[1]) : 0 };
}

/** The Validation Registry's stored response for a request, or null when it has none. */
export async function statusOnBase(h: string) {
  try {
    const s = await base.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getValidationStatus", args: [h as Hex] });
    return { validator: s[0].toLowerCase(), response: Number(s[2]), responseHash: s[3], tagged: s[4] === tagWord, lastUpdate: Number(s[5]) };
  } catch {
    return null;
  }
}

export async function nextSeq(): Promise<number> {
  return Number(await base.readContract({ address: VALIDATOR, abi: validatorAbi, functionName: "nextSeq" }));
}
const STATES = ["none", "queued", "applied", "refused", "vetoed"] as const;
export type BaseOrder = { seq: number; hash: string; state: (typeof STATES)[number]; readyAt: number; refused: string; vetoReason: string };
export async function baseOrder(seq: number): Promise<BaseOrder> {
  const a = { address: VALIDATOR, abi: validatorAbi, args: [BigInt(seq)] } as const;
  const [hash, state, readyAt, refused, vetoReason] = await Promise.all([
    base.readContract({ ...a, functionName: "orderHash" }),
    base.readContract({ ...a, functionName: "state" }),
    base.readContract({ ...a, functionName: "readyAt" }),
    base.readContract({ ...a, functionName: "refused" }),
    base.readContract({ ...a, functionName: "vetoReason" }),
  ]);
  return { seq, hash: String(hash), state: STATES[Number(state)] ?? "none", readyAt: Number(readyAt), refused: String(refused), vetoReason: String(vetoReason) };
}
export async function getOrder(seq: number): Promise<Order | null> {
  const feed: { orders: Order[] } = await view("list_orders", [BigInt(seq), 1n]);
  return feed.orders[0] && feed.orders[0].seq === seq ? feed.orders[0] : null;
}

/** What the Validation Registry holds for a request, checked against GenLayer (see judge.ts). */
export async function registryHolds(requestHash: string, known?: Order): Promise<Holds> {
  const [s, last] = await Promise.all([
    statusOnBase(requestHash),
    base.readContract({ address: VALIDATOR, abi: validatorAbi, functionName: "lastSeqOf", args: [requestHash as Hex] }).then(Number),
  ]);
  if (!s || !last) return judgeRegistry(requestHash, VALIDATOR, s, last, null, null);
  const [o, b] = await Promise.all([known?.seq === last - 1 ? known : getOrder(last - 1), baseOrder(last - 1)]);
  return judgeRegistry(requestHash, VALIDATOR, s, last, o, b);
}

/** Where a GenLayer order stands on Base, judged against GenLayer (see judge.ts). */
export async function standing(o: Order, next?: number) {
  const n = next ?? (await nextSeq());
  const [holds, b] = await Promise.all([registryHolds(o.request_hash, o), o.seq < n ? baseOrder(o.seq) : null]);
  return { ...judgeOrder(o, b, holds), b };
}

/** An agent's requests (newest 25) for which the registry holds a CardCheckValidator answer GenLayer did not record. */
export async function unbacked(agentId: number) {
  const hashes = await base.readContract({ address: VALIDATION, abi: validationAbi, functionName: "getAgentValidations", args: [BigInt(agentId)] });
  const held = await Promise.all(hashes.slice(-25).map(async (h) => ({ requestHash: h as string, holds: await registryHolds(h) })));
  return held.flatMap(({ requestHash, holds }) => (holds.read && holds.answered && !holds.genuine ? [{ requestHash, response: holds.response }] : []));
}

/** The ValidationRequest a Base Sepolia transaction made: requestHash, agentId, validator and its block. */
export async function requestInTx(tx: string) {
  const rc = await base.getTransactionReceipt({ hash: tx as Hex });
  for (const log of rc.logs) {
    if (log.address.toLowerCase() !== VALIDATION.toLowerCase()) continue;
    try {
      const ev: any = decodeEventLog({ abi: validationAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "ValidationRequest")
        return { requestHash: ev.args.requestHash as string, agentId: Number(ev.args.agentId), validator: String(ev.args.validatorAddress).toLowerCase(),
                 uri: ev.args.requestUri as string, block: Number(rc.blockNumber) };
    } catch { /* another event */ }
  }
  return null;
}

/** An agent's registration file as served now, and the request CardCheck expects for it. */
export async function requestFor(agentId: number, fileUri: string) {
  const url = fileUri.startsWith("ipfs://") ? IPFS_GATEWAY + fileUri.slice(7).replace(/^ipfs\//, "") : fileUri;
  if (!url.startsWith("https://")) throw new Error("CardCheck reads https:// and ipfs:// registration files");
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`the registration file answered HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const json = JSON.stringify({ type: "cardcheck-request-v1", agentRegistry: AGENT_REGISTRY, agentId, registrationFile: fileUri,
                                registrationFileHash: keccak256(bytes), requestedAt: Math.floor(Date.now() / 1000) });
  return { json, uri: "data:application/json;base64," + btoa(json), hash: keccak256(new TextEncoder().encode(json)) };
}

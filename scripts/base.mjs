// Base Sepolia helpers for the demo scripts: clients for the demo keys, ERC-8004's registries, deployments, artifacts.

import { readFileSync, writeFileSync, existsSync } from "fs";
import { homedir } from "os";
import { createPublicClient, createWalletClient, hexToString, http, keccak256, parseAbi, stringToHex, toBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";

export const BASE_RPC = "https://sepolia.base.org";
export const EXPLORER = "https://sepolia.basescan.org";
// ERC-8004 on Base Sepolia (github.com/erc-8004/erc-8004-contracts). The deployed implementations predate the EIP's
// current text in two names: setAgentUri (not setAgentURI) and bytes32 validation tags (not string).
export const IDENTITY = "0x8004AA63c570c570eBF15376c0dB199918BFe9Fb";
export const VALIDATION = "0x8004C269D0A5647E51E121FeB226200ECE932d55";
export const AGENT_REGISTRY = `eip155:84532:${IDENTITY}`;

export const identityAbi = parseAbi([
  "function register() returns (uint256)",
  "function register(string agentURI) returns (uint256)",
  "function setAgentUri(uint256 agentId, string newUri)", // the deployed implementation's name (EIP text: setAgentURI)
  "function tokenURI(uint256 agentId) view returns (string)",
  "function ownerOf(uint256 agentId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
]);
export const validationAbi = parseAbi([
  "function validationRequest(address validatorAddress, uint256 agentId, string requestURI, bytes32 requestHash)",
  "function getValidationStatus(bytes32 requestHash) view returns (address validatorAddress, uint256 agentId, uint8 response, bytes32 responseHash, bytes32 tag, uint256 lastUpdate)",
  "function getSummary(uint256 agentId, address[] validatorAddresses, bytes32 tag) view returns (uint64 count, uint8 averageResponse)",
  "function getAgentValidations(uint256 agentId) view returns (bytes32[])",
]);

const KEYS = `${homedir()}/.config/genlayer-demos/cardcheck-keys.json`;
// Demo keys live outside the repository; the scheduled watcher has only its own key (WATCHER_KEY) and no file.
export const keys = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, "utf8")) : {};

export const pub = createPublicClient({ chain: baseSepolia, transport: http(BASE_RPC) });
export const wallet = (who) =>
  createWalletClient({ chain: baseSepolia, transport: http(BASE_RPC), account: privateKeyToAccount(who.startsWith?.("0x") ? who : keys[who].key) });

const DEPLOYMENTS = new URL("../deployments.json", import.meta.url);
export const deployments = () => (existsSync(DEPLOYMENTS) ? JSON.parse(readFileSync(DEPLOYMENTS, "utf8")) : {});
export function saveDeployment(patch) {
  const d = { ...deployments(), ...patch };
  writeFileSync(DEPLOYMENTS, JSON.stringify(d, null, 2) + "\n");
  return d;
}

export function artifact(name) {
  const a = JSON.parse(readFileSync(new URL(`../evm/out/${name}.sol/${name}.json`, import.meta.url), "utf8"));
  return { abi: a.abi, bytecode: a.bytecode.object };
}

/** Send, wait, and return the receipt; a reverted transaction throws unless `allowRevert`. */
export async function send(who, request, { allowRevert = false } = {}) {
  const w = wallet(who);
  const hash = await w.writeContract({ ...request, account: w.account });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success" && !allowRevert) throw new Error(`${request.functionName} reverted: ${hash}`);
  return receipt;
}

/** A CardCheck request for one agent's current registration file: { json, uri, hash }. */
export async function makeRequest(agentId, fileUri, fileBytes, requestedAt = Math.floor(Date.now() / 1000)) {
  const json = JSON.stringify({
    type: "cardcheck-request-v1", agentRegistry: AGENT_REGISTRY, agentId: Number(agentId),
    registrationFile: fileUri, registrationFileHash: keccak256(fileBytes), requestedAt,
  });
  return { json, uri: "data:application/json;base64," + Buffer.from(json).toString("base64"), hash: keccak256(toBytes(json)) };
}

export const TAG = "cardcheck-v1";
export const tagWord = (t = TAG) => stringToHex(t, { size: 32 });
export const tagText = (w) => hexToString(w, { size: 32 }).replace(/\0+$/, "");

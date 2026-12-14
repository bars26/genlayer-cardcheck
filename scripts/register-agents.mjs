// Registers the demo agents in ERC-8004's Identity Registry on Base Sepolia (owner key), without a URI yet: each
// registration file has to name its own agentId, which only exists after registering. Records the ids.
//
//   node scripts/register-agents.mjs tally concierge polyglot

import { decodeEventLog } from "viem";
import { deployments, identityAbi, IDENTITY, saveDeployment, send } from "./base.mjs";

const agents = { ...(deployments().agents || {}) };
for (const name of process.argv.slice(2)) {
  if (agents[name]) { console.log(name, "already agent", agents[name].id); continue; }
  const r = await send("owner", { address: IDENTITY, abi: identityAbi, functionName: "register", args: [] });
  let id;
  for (const log of r.logs) {
    try {
      const ev = decodeEventLog({ abi: identityAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Transfer" || ev.eventName === "Registered") id = Number(ev.args.tokenId ?? ev.args.agentId);
    } catch {}
  }
  agents[name] = { id, register_tx: r.transactionHash };
  console.log(name, "agent", id, r.transactionHash);
  saveDeployment({ agents });
}

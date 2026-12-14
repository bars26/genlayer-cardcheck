// Deploys CardCheckValidator on Base Sepolia (relayer = the demo relayer key, registry = ERC-8004's Validation
// Registry) and records it in deployments.json. CardCheck on GenLayer is deployed after it, then named with setGate.
//
//   (cd evm && forge build) && node scripts/deploy-base.mjs

import { artifact, keys, pub, saveDeployment, VALIDATION, wallet } from "./base.mjs";

const { abi, bytecode } = artifact("CardCheckValidator");
const w = wallet("deployer");
const hash = await w.deployContract({ abi, bytecode, args: [VALIDATION, keys.relayer.address, ""] });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed " + hash);
console.log("CardCheckValidator", r.contractAddress, hash);
saveDeployment({ chain: "Base Sepolia (84532)", identity_registry: "0x8004AA63c570c570eBF15376c0dB199918BFe9Fb",
  validation_registry: VALIDATION, validator: r.contractAddress, validator_tx: hash, relayer: keys.relayer.address });

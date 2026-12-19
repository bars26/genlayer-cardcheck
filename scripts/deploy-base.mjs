// Deploys CardCheckValidator on Base Sepolia: registry = ERC-8004's Validation Registry, attestors = the three demo
// attestor keys (2 queue an order, the one left confirms it), delay = 30 minutes; any one can veto until it settles.
// Records it in deployments.json. CardCheck on GenLayer is deployed after it (it needs this address), then named here with setGate:
//
//   (cd evm && forge build) && node scripts/deploy-base.mjs
//   node scripts/deploy.mjs contracts/card_check.py <validator>
//   node scripts/deploy-base.mjs --gate <CardCheck address>

import { artifact, deployments, keys, pub, saveDeployment, send, VALIDATION, wallet } from "./base.mjs";

const DELAY = 1800;
const { abi, bytecode } = artifact("CardCheckValidator");

if (process.argv[2] === "--gate") {
  const gate = process.argv[3];
  const r = await send("deployer", { address: deployments().validator, abi, functionName: "setGate", args: [gate] });
  console.log("setGate", gate, r.transactionHash);
  saveDeployment({ card_check: gate, gate_tx: r.transactionHash });
} else {
  const attestors = ["attestor1", "attestor2", "attestor3"].map((n) => keys[n].address);
  const w = wallet("deployer");
  const hash = await w.deployContract({ abi, bytecode, args: [VALIDATION, attestors, 2, BigInt(DELAY), ""] });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("deploy failed " + hash);
  console.log("CardCheckValidator", r.contractAddress, hash);
  const old = deployments();
  const superseded = [...(old.superseded || [])];
  if (old.validator) superseded.push({ validator: old.validator, card_check: old.card_check, why: process.env.WHY || "replaced" });
  saveDeployment({ chain: "Base Sepolia (84532)", identity_registry: "0x8004AA63c570c570eBF15376c0dB199918BFe9Fb",
    validation_registry: VALIDATION, validator: r.contractAddress, validator_tx: hash, attestors, threshold: 2,
    delay_seconds: DELAY, submitter: keys.relayer.address, relayer: undefined, card_check: undefined, card_check_tx: undefined,
    set_gate_tx: undefined, superseded });
}

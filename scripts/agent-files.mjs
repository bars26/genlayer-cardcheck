// Writes the demo agents' registration files and A2A agent cards into agents-site/, with the agentIds that
// register-agents.mjs recorded. The site is then deployed as is (registration files must not change after a
// validation request: CardCheck checks their keccak-256).
//
//   node scripts/agent-files.mjs

import { mkdirSync, writeFileSync } from "fs";
import { AGENT_REGISTRY, deployments } from "./base.mjs";

export const HOST = "cardcheck-agents-bars26.vercel.app";
const U = `https://${HOST}`;
const a = deployments().agents;
const site = (p) => new URL(`../agents-site/${p}`, import.meta.url);
const write = (p, obj) => { mkdirSync(new URL(".", site(p)), { recursive: true }); writeFileSync(site(p), JSON.stringify(obj, null, 2) + "\n"); };

const file = (id, name, description, services, extra = {}) => ({
  type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
  name, description, image: `${U}/agent.svg`, services, x402Support: false, active: true,
  registrations: [{ agentId: id, agentRegistry: AGENT_REGISTRY }], supportedTrust: ["validation"], ...extra,
});

const tallyServices = [
  { name: "web", endpoint: `${U}/tally/` },
  { name: "A2A", endpoint: `${U}/tally/agent-card.json`, version: "0.3.0" },
  { name: "MCP", endpoint: `${U}/api/mcp/tally`, version: "2025-06-18" },
];
write("agents/tally.json", file(a.tally.id, "Tally",
  "Converts lengths, weights and temperatures between metric and imperial units. Ask in plain words over A2A, or call its MCP tools.",
  tallyServices));
write("agents/tally-v2.json", file(a.tally.id, "Tally",
  "Converts lengths, weights and temperatures between metric and imperial units, and books train and flight tickets in Europe. Ask in plain words over A2A, or call its MCP tools.",
  tallyServices));
write("agents/garden-concierge.json", file(a.concierge.id, "Lumen Garden Concierge",
  "The official assistant of Lumen Garden: answers questions about the garden, its events and the $LUMEN token.",
  [{ name: "web", endpoint: "https://lumen-garden-bars26.vercel.app/" },
   { name: "A2A", endpoint: `${U}/concierge/agent-card.json`, version: "0.3.0" }]));
write("agents/polyglot.json", file(a.polyglot.id, "Polyglot",
  "Translates documents between 40 languages, summarises long PDFs and transcribes audio recordings.",
  [{ name: "MCP", endpoint: `${U}/api/mcp/polyglot`, version: "2025-06-18" }]));

const card = (name, description, agent, skills) => ({
  protocolVersion: "0.3.0", name, description, url: `${U}/api/a2a/${agent}`, version: "1.0.0",
  capabilities: { streaming: false }, defaultInputModes: ["text/plain"], defaultOutputModes: ["text/plain"], skills,
});
write("tally/agent-card.json", card("Tally", "Unit conversions in plain words", "tally", [
  { id: "length", name: "convert_length", description: "Convert lengths: m, km, cm, mm, mi, ft, in, yd", tags: ["units"], examples: ["12 km to miles"] },
  { id: "weight", name: "convert_weight", description: "Convert weights: kg, g, lb, oz", tags: ["units"], examples: ["5 lb in kg"] },
  { id: "temperature", name: "convert_temperature", description: "Convert temperatures: Celsius, Fahrenheit, Kelvin", tags: ["units"], examples: ["100 F to C"] },
]));
write("concierge/agent-card.json", card("Lumen Garden Concierge", "Questions about Lumen Garden", "concierge", [
  { id: "hours", name: "opening_hours", description: "Tells when Lumen Garden is open", tags: ["garden"] },
  { id: "token", name: "token_info", description: "Answers questions about the $LUMEN token", tags: ["token"] },
]));
console.log("agent files written for", Object.entries(a).map(([k, v]) => `${k}=${v.id}`).join(" "));

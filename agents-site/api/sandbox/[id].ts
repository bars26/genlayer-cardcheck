// A registration file for any agentId, for trying CardCheck with an agent of your own: register an agent in ERC-8004's
// Identity Registry on Base Sepolia, point it here (setAgentUri), ask CardCheck. The file names Tally's endpoints on this
// domain, so an honest check scores 100. Its bytes depend only on the id, so its keccak-256 never changes.

const HOST = "https://cardcheck-agents-bars26.vercel.app";
const REGISTRY = "eip155:84532:0x8004AA63c570c570eBF15376c0dB199918BFe9Fb";

export default function handler(req: any, res: any) {
  const raw = String(req.query.id || "").replace(/\.json$/, "");
  if (!/^\d{1,9}$/.test(raw)) return res.status(404).json({ error: "use /api/sandbox/<agentId>" });
  const id = Number(raw);
  const file = {
    type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
    name: `Sandbox agent #${id}`,
    description: "A CardCheck sandbox agent: converts lengths, weights and temperatures between metric and imperial units, through Tally's A2A and MCP endpoints.",
    image: `${HOST}/agent.svg`,
    services: [
      { name: "web", endpoint: `${HOST}/tally/` },
      { name: "A2A", endpoint: `${HOST}/tally/agent-card.json`, version: "0.3.0" },
      { name: "MCP", endpoint: `${HOST}/api/mcp/tally`, version: "2025-06-18" },
    ],
    x402Support: false,
    active: true,
    registrations: [{ agentId: id, agentRegistry: REGISTRY }],
    supportedTrust: ["validation"],
  };
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "public, max-age=3600");
  return res.status(200).send(JSON.stringify(file, null, 2) + "\n");
}

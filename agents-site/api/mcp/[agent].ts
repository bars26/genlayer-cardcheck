// A stateless MCP server (Streamable HTTP, JSON answers) for the demo agents: POST JSON-RPC to /api/mcp/<agent>.
import { TOOLS } from "../../lib/tools";

const VERSION = "2025-06-18";

export default function handler(req: any, res: any) {
  const agent = String(req.query.agent || "");
  const tools = TOOLS[agent];
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!tools) return res.status(404).json({ error: `no MCP server for ${agent}` });
  if (req.method !== "POST") return res.status(405).json({ error: "POST a JSON-RPC message (MCP over Streamable HTTP)" });
  let msg: any;
  try {
    msg = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  } catch {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
  }
  const { id, method, params } = msg;
  const reply = (result: object) => res.status(200).json({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => res.status(200).json({ jsonrpc: "2.0", id, error: { code, message } });
  if (id === undefined || id === null) return res.status(202).end(); // a notification
  if (method === "initialize")
    return reply({ protocolVersion: VERSION, capabilities: { tools: {} }, serverInfo: { name: `cardcheck-demo-${agent}`, version: "1.0.0" } });
  if (method === "ping") return reply({});
  if (method === "tools/list") return reply({ tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
  if (method === "tools/call") {
    const tool = tools.find((t) => t.name === params?.name);
    if (!tool) return fail(-32602, `unknown tool ${params?.name}`);
    try {
      return reply({ content: [{ type: "text", text: tool.run(params?.arguments || {}) }], isError: false });
    } catch (e: any) {
      return reply({ content: [{ type: "text", text: String(e?.message || e) }], isError: true });
    }
  }
  return fail(-32601, `method not found: ${method}`);
}

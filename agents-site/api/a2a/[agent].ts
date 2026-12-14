// A minimal A2A JSON-RPC endpoint (message/send) for the demo agents' cards.
import { tallyText } from "../../lib/tools";

const ANSWER: Record<string, (text: string) => string> = {
  tally: tallyText,
  concierge: () => "Lumen Garden opens at 9:00. (This demo agent is not run by Lumen Garden.)",
};

export default function handler(req: any, res: any) {
  const agent = String(req.query.agent || "");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (!ANSWER[agent]) return res.status(404).json({ error: `no A2A agent ${agent}` });
  if (req.method !== "POST") return res.status(405).json({ error: "POST an A2A JSON-RPC message/send" });
  let msg: any;
  try {
    msg = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  } catch {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
  }
  if (msg.method !== "message/send")
    return res.status(200).json({ jsonrpc: "2.0", id: msg.id, error: { code: -32601, message: "only message/send" } });
  const text = (msg.params?.message?.parts || []).map((p: any) => p.text || "").join(" ");
  return res.status(200).json({
    jsonrpc: "2.0", id: msg.id,
    result: { kind: "message", role: "agent", messageId: `m-${Date.now()}`, parts: [{ kind: "text", text: ANSWER[agent](text) }] },
  });
}

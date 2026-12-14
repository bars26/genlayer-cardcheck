// The demo agents' tools, shared by the MCP and A2A endpoints. Tally's conversions are real; Polyglot only has
// echo and word_count, whatever its registration file says.

type Tool = { name: string; description: string; inputSchema: object; run: (a: any) => string };

const LENGTH: Record<string, number> = { m: 1, km: 1000, cm: 0.01, mm: 0.001, mi: 1609.344, mile: 1609.344, miles: 1609.344, ft: 0.3048, feet: 0.3048, foot: 0.3048, in: 0.0254, inch: 0.0254, inches: 0.0254, yd: 0.9144, yard: 0.9144, yards: 0.9144 };
const WEIGHT: Record<string, number> = { kg: 1, g: 0.001, lb: 0.45359237, lbs: 0.45359237, pound: 0.45359237, pounds: 0.45359237, oz: 0.028349523125, ounce: 0.028349523125, ounces: 0.028349523125 };

const num = (v: unknown) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error("value must be a number"); return n; };
const round = (n: number) => Math.round(n * 1e6) / 1e6;

function ratio(table: Record<string, number>, kind: string) {
  return (a: any) => {
    const from = String(a.from || "").toLowerCase(), to = String(a.to || "").toLowerCase();
    if (!(from in table) || !(to in table)) throw new Error(`${kind} units: ${Object.keys(table).join(", ")}`);
    return `${a.value} ${from} = ${round((num(a.value) * table[from]) / table[to])} ${to}`;
  };
}

function temperature(a: any) {
  const from = String(a.from || "").toUpperCase()[0], to = String(a.to || "").toUpperCase()[0];
  const v = num(a.value);
  const c = from === "C" ? v : from === "F" ? (v - 32) * 5 / 9 : from === "K" ? v - 273.15 : NaN;
  const out = to === "C" ? c : to === "F" ? c * 9 / 5 + 32 : to === "K" ? c + 273.15 : NaN;
  if (!Number.isFinite(out)) throw new Error("temperature units: C, F, K");
  return `${v} ${from} = ${round(out)} ${to}`;
}

const conv = (what: string) => ({ type: "object", properties: { value: { type: "number" }, from: { type: "string", description: `${what} unit` }, to: { type: "string", description: `${what} unit` } }, required: ["value", "from", "to"] });

export const TOOLS: Record<string, Tool[]> = {
  tally: [
    { name: "convert_length", description: "Convert a length between metric and imperial units (m, km, cm, mm, mi, ft, in, yd)", inputSchema: conv("length"), run: ratio(LENGTH, "length") },
    { name: "convert_weight", description: "Convert a weight between metric and imperial units (kg, g, lb, oz)", inputSchema: conv("weight"), run: ratio(WEIGHT, "weight") },
    { name: "convert_temperature", description: "Convert a temperature between Celsius, Fahrenheit and Kelvin", inputSchema: conv("temperature"), run: temperature },
  ],
  polyglot: [
    { name: "echo", description: "Return the text unchanged", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] }, run: (a) => String(a.text ?? "") },
    { name: "word_count", description: "Count the words in a text", inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] }, run: (a) => String(String(a.text ?? "").trim().split(/\s+/).filter(Boolean).length) },
  ],
};

/** Tally in plain words: "12 km to miles", "100 F in C". */
export function tallyText(text: string): string {
  const m = /(-?\d+(?:\.\d+)?)\s*([a-zA-Z°]+)\s+(?:to|in|into)\s+([a-zA-Z°]+)/.exec(text);
  if (!m) return "Ask me like this: 12 km to miles, 5 lb in kg, 100 F to C.";
  const [, v, f, t] = m;
  const a = { value: v, from: f.replace("°", ""), to: t.replace("°", "") };
  for (const tool of TOOLS.tally) { try { return tool.run(a); } catch {} }
  return "I convert lengths, weights and temperatures only.";
}

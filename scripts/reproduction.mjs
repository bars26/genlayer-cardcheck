// Writes docs/REPRODUCTION.md from docs/demo-run.json (written by scripts/demo.mjs).
//   node scripts/reproduction.mjs
import { readFileSync, writeFileSync } from "fs";

const run = JSON.parse(readFileSync(new URL("../docs/demo-run.json", import.meta.url), "utf8"));
const d = run.deployments;
const GL = "https://explorer-studio.genlayer.com";
const BS = "https://sepolia.basescan.org";
const cell = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\s+/g, " ");
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
const gtx = (h) => (h ? `[${h.slice(0, 10)}…](${GL}/tx/${h})` : "");
const btx = (h) => (h ? `[${h.slice(0, 10)}…](${BS}/tx/${h})` : "");
const gad = (a) => `[\`${a}\`](${GL}/address/${a})`;
const bad = (a) => `[\`${a}\`](${BS}/address/${a})`;
const note = (n) => (n == null ? "" : typeof n === "string" ? n : "`" + cut(JSON.stringify(n), 700) + "`");

const out = ["# Live run", ""];
out.push(
  "Run by `scripts/demo.mjs` with throwaway accounts on two test networks: GenLayer Studio and Base Sepolia.",
  "**owner** owns the three demo agents and asks for validation; **scout** calls CardCheck; **attestor1** and **attestor2** read each",
  "order on GenLayer and sign its sha256; **attestor3** confirms what GenLayer recorded and vetoes the rest; **relayer** only sends",
  "signed orders and settles them (gas, no say). In this demo one person holds all three attestor keys; the contract",
  "enforces the numbers whoever holds them.",
  "",
  `- CardCheck (GenLayer Studio): ${gad(d.card_check)}. Check its code: \`node scripts/verify-code.mjs ${d.card_check}\`.`,
  `- CardCheckValidator (Base Sepolia): ${bad(d.validator)}: ${d.threshold} of ${d.attestors.length} attestors (${d.attestors.map((a) => `\`${a}\``).join(", ")}) must sign; an order waits ${d.delay_seconds / 60} minutes and settles only with the confirmation of an attestor that did not queue it; any one attestor can veto it until then.`,
  `- ERC-8004 Identity Registry: ${bad(d.identity_registry)}; Validation Registry: ${bad(d.validation_registry)}.`,
  `- Demo agents: ${Object.entries(d.agents).map(([k, a]) => `${k} #${a.id}`).join(", ")}, files on [${run.site.replace("https://", "")}](${run.site}).`,
  "",
  `The run comes from [\`demo-run.json\`](demo-run.json).${run.interruption ? ` ${run.interruption}` : ""}`,
  ""
);
for (const s of run.steps) {
  out.push(`## ${s.name}`, "", `${s.at.slice(0, 16).replace("T", " ")} UTC. ${note(s.note)}`, "");
  if (s.genlayer?.length) {
    out.push("GenLayer Studio:", "", "| Who | Call | Status | Result | Transaction |", "|---|---|---|---|---|");
    for (const t of s.genlayer) {
      let r = String(t.returned ?? t.refused ?? "");
      try { const o = JSON.parse(r); r = `order #${o.seq} ${o.kind}: ${o.response}/100, ${o.why}`; } catch {}
      out.push(`| ${t.who} | \`${cell(cut(t.call, 110))}\` | ${t.status} / ${t.exec} | ${cell(cut(r, 240))} | ${gtx(t.hash)} |`);
    }
    out.push("");
  }
  if (s.base?.length) {
    out.push("Base Sepolia:", "", "| Call | Result | Transaction |", "|---|---|---|");
    for (const t of s.base) {
      const r = [];
      if (t.status === "reverted") r.push(`**reverted**: ${t.refused}`);
      if (t.genlayer_hash) r.push(t.same ? `same sha256 as GenLayer \`${t.base_hash.slice(0, 12)}…\`` : "**different from GenLayer**");
      if (t.forged_hash && t.status !== "reverted") r.push(`forged sha256 \`${t.forged_hash.slice(0, 12)}…\` (GenLayer has no such order)`);
      if (t.state) r.push(t.state);
      if (t.ready_at) r.push(`ready ${t.ready_at.slice(11, 16)} UTC`);
      if (t.refused && t.status !== "reverted") r.push(`refused: ${t.refused}`);
      out.push(`| ${cell(cut(t.call, 140))}${t.block ? ` (block ${t.block})` : ""} | ${cell(r.join("; "))} | ${btx(t.tx)} |`);
    }
    out.push("");
  }
}
if (run.registry) {
  out.push("## The Validation Registry after the run", "", "| Request | Response | Tag |", "|---|---|---|");
  for (const [k, v] of Object.entries(run.registry.status)) out.push(`| ${k} | ${v.response} | ${v.tag} |`);
  out.push("", "| Agent | getSummary(agent, [CardCheckValidator], cardcheck-v1) |", "|---|---|");
  for (const [k, v] of Object.entries(run.registry.summary)) out.push(`| ${k} #${d.agents[k].id} | count ${v.count}, average ${v.average} |`);
  out.push("", `Read ${run.registry.read_at.slice(0, 16).replace("T", " ")} UTC.`, "");
}
writeFileSync(new URL("../docs/REPRODUCTION.md", import.meta.url), out.join("\n"));
console.log("wrote docs/REPRODUCTION.md");

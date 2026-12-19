import "./style.css";
import type { Hex } from "viem";
import { agentOnBase, checksForAgent, getOrder, listChecks, listOrders, nextSeq, requestInTx, standing, stats, getCheck, unbacked, type Check } from "./chain";
import { BASESCAN, CARD_CHECK, IDENTITY, IPFS_GATEWAY, STUDIO_EXPLORER, VALIDATION, VALIDATOR } from "./config";
import { askValidation, check, connect, pointAtSandbox, recheck, registerAgent, relay } from "./wallet";

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const short = (s: string, n = 6) => (s && s.length > 2 * n + 2 ? `${s.slice(0, n + 2)}…${s.slice(-n)}` : s);
const link = (href: string, text: string) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>`;
const baseAddr = (a: string, n = 4) => link(`${BASESCAN}/address/${a}`, short(a, n));
const glAddr = (a: string) => link(`${STUDIO_EXPLORER}/address/${a}`, short(a, 4));
const glTx = (h: string) => link(`${STUDIO_EXPLORER}/tx/${h}`, short(h));
const baseTx = (h: string) => link(`${BASESCAN}/tx/${h}`, short(h));
const fileHref = (u: string) => (u.startsWith("ipfs://") ? IPFS_GATEWAY + u.slice(7) : u);
const pill = (text: string, kind: "ok" | "bad" | "wait" | "mid") => `<span class="pill ${kind}">${esc(text)}</span>`;
const tone = (n: number) => (n >= 90 ? "ok" : n >= 50 ? "mid" : "bad");
const when = (iso: string) => (iso ? iso.replace("T", " ").slice(0, 16) + " UTC" : "-");

$("#addrs").innerHTML = `CardCheck ${glAddr(CARD_CHECK)} · CardCheckValidator ${baseAddr(VALIDATOR)} · ERC-8004 Identity ${baseAddr(IDENTITY)} · Validation ${baseAddr(VALIDATION)}`;
$("#validator-addr").innerHTML = baseAddr(VALIDATOR, 6);

// ------------------------------------------------------------------ one check

function readingHtml(c: Check) {
  const r = c.reading || ({} as any);
  const domains = (r.domains || []).map((d: any) => `<tr><td>${esc(d.host)}</td><td>${d.claims_agent ? pill("claims the agent", "ok") : pill("does not", "bad")}</td><td class="reason">${esc(d.how)}</td></tr>`).join("");
  const eps = (r.endpoints || []).map((e: any) => `<tr><td>${esc(e.kind.toUpperCase())}</td><td>${link(e.endpoint, short(e.endpoint.replace(/^https:\/\//, ""), 22))}</td>
      <td>${e.live ? pill("answers", "ok") : pill(e.status ? `HTTP ${e.status}` : "no answer", "bad")}</td>
      <td>${(e.items || []).length ? `<ul class="items">${e.items.map((i: string) => `<li>${esc(i)}</li>`).join("")}</ul>` : "-"}</td></tr>`).join("");
  return `
    ${domains ? `<h3 style="margin:14px 0 4px;font-size:15px">Domains</h3><table><tbody>${domains}</tbody></table>` : ""}
    ${eps ? `<h3 style="margin:14px 0 4px;font-size:15px">Endpoints as read</h3><table><thead><tr><th>Kind</th><th>Endpoint</th><th>Live</th><th>Skills / tools</th></tr></thead><tbody>${eps}</tbody></table>` : ""}
    ${r.answer ? `<p class="small muted" style="margin-top:10px">Model's comparison: <b>${esc(r.answer)}</b></p>` : ""}`;
}

async function checkHtml(c: Check) {
  const o = await getOrder(c.last_seq).catch(() => null);
  const st = o ? await standing(o) : { kind: "wait" as const, text: "no order on GenLayer" };
  const baseState = pill(`order #${c.last_seq}: ${st.text}`, st.kind);
  return `<div class="check">
    <div class="head"><div class="score ${tone(c.response)}">${c.response}</div>
      <div><b>${esc(c.name || `agent #${c.agent_id}`)}</b> · agent #${c.agent_id}<br /><span class="why">${esc(c.why)}</span></div></div>
    <dl>
      <dt>File</dt><dd>${c.file_uri ? link(fileHref(c.file_uri), c.file_uri) : "-"}</dd>
      <dt>Request</dt><dd class="mono">${esc(short(c.request_hash, 10))} · block ${c.block}</dd>
      <dt>Checked</dt><dd>${when(c.checked_at)}${c.n_checks > 1 ? ` · ${c.n_checks} checks since ${when(c.first_checked_at)}` : ""}</dd>
      <dt>On Base</dt><dd>${baseState}</dd>
    </dl>
    ${readingHtml(c)}
  </div>`;
}

async function lookup(raw: string) {
  const out = $("#agent-out");
  const id = Number(raw);
  if (!/^\d+$/.test(raw) ) { out.innerHTML = `<p class="muted">Type an agent id (a number).</p>`; return; }
  out.innerHTML = `<p class="muted">Reading Base Sepolia and GenLayer Studio…</p>`;
  const [agent, checks, forged] = await Promise.all([agentOnBase(id), checksForAgent(id).catch(() => null), unbacked(id).catch(() => null)]);
  if (!agent.owner) { out.innerHTML = `<p class="verdict bad">No agent #${id} in the Identity Registry on Base Sepolia.</p>`; return; }
  const head = `<dl style="margin-top:8px">
      <dt>Owner</dt><dd>${baseAddr(agent.owner, 6)}</dd>
      <dt>File now</dt><dd>${agent.uri ? link(fileHref(agent.uri), agent.uri) : "none"}</dd>
      <dt>CardCheck on Base</dt><dd>${agent.count ? `${agent.count} response${agent.count > 1 ? "s" : ""}, average <b>${agent.average}</b> (getSummary, tag cardcheck-v1)` : "no CardCheck response yet"}</dd>
    </dl>
    ${forged === null ? `<p class="muted small">Could not compare the registry with GenLayer just now; treat the average as unchecked.</p>` : ""}
    ${(forged || []).map((f) => `<p class="verdict bad">The registry holds ${f.response} for request ${esc(short(f.requestHash, 8))}, a score GenLayer did not record. Do not rely on the average.</p>`).join("")}`;
  if (!checks) { out.innerHTML = head + `<p class="muted">GenLayer Studio did not answer; try again in a moment.</p>`; return; }
  if (!checks.length) { out.innerHTML = head + `<p class="muted">CardCheck has not checked a request for this agent yet.</p>`; return; }
  const blocks = await Promise.all([...checks].reverse().map(checkHtml));
  out.innerHTML = head + blocks.join("");
}

$("#agent-form").addEventListener("submit", (e) => { e.preventDefault(); lookup(($("#agent-in") as HTMLInputElement).value.trim()); });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-agent]"))
  b.onclick = () => { ($("#agent-in") as HTMLInputElement).value = b.dataset.agent!; lookup(b.dataset.agent!); };

// ------------------------------------------------------------------ the book

async function book() {
  try {
    const s = await stats();
    $("#stats").textContent = `${s.requests} request${s.requests === 1 ? "" : "s"} checked · ${s.orders} order${s.orders === 1 ? "" : "s"}`;
    const lastChecks = await listChecks(Math.max(0, s.requests - 25));
    $("#checks").innerHTML = [...lastChecks.checks].reverse().map((c) => `<tr>
      <td><button class="link" data-agent-row="${c.agent_id}">${esc(c.name || "agent")} #${c.agent_id}</button></td>
      <td><span class="score ${tone(c.response)}" style="font-size:20px">${c.response}</span></td>
      <td class="reason">${esc(c.why)}</td><td>${when(c.checked_at)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">none yet</td></tr>`;
    for (const b of document.querySelectorAll<HTMLButtonElement>("[data-agent-row]"))
      b.onclick = () => { ($("#agent-in") as HTMLInputElement).value = b.dataset.agentRow!; lookup(b.dataset.agentRow!); location.hash = "#agent"; };
    const [feed, next] = await Promise.all([listOrders(Math.max(0, s.orders - 25)), nextSeq()]);
    const rows = await Promise.all([...feed.orders].reverse().map(async (o) => {
      const st = await standing(o, next);
      const onBase = pill(st.text, st.kind);
      return `<tr><td>${o.seq}</td><td>${esc(o.kind)}</td><td>#${o.agent_id}</td><td>${o.response}</td><td class="mono">${esc(short(o.hash, 8))}</td><td>${onBase}</td></tr>`;
    }));
    $("#orders").innerHTML = rows.join("") || `<tr><td colspan="6" class="muted">none yet</td></tr>`;
  } catch (e: any) {
    $("#stats").textContent = `Could not read GenLayer Studio right now (${String(e?.message || e).slice(0, 80)}).`;
  }
}

// ------------------------------------------------------------------ MetaMask

let owner: Hex | null = null;
let agentId: number | null = null;
let pending: { requestHash: string; block: number } | null = null;
const status = (s: string, bad = false) => { $("#status").innerHTML = bad ? `<span class="bad-text">${esc(s)}</span>` : s; };
const done = (n: number, html?: string) => { $(`#s${n}`).classList.add("done"); if (html) $(`#s${n}-text`) && ($(`#s${n}-text`).innerHTML = html); };
const btn = (id: string) => $(id) as HTMLButtonElement;
const ownId = () => ($("#own-id") as HTMLInputElement).value.trim();

async function run(b: HTMLButtonElement, fn: () => Promise<void>) {
  b.disabled = true;
  try { await fn(); } catch (e: any) { status(String(e?.shortMessage || e?.message || e).slice(0, 400), true); } finally { b.disabled = false; }
}

btn("#connect").onclick = () => run(btn("#connect"), async () => {
  owner = await connect();
  $("#who").innerHTML = `Connected ${baseAddr(owner, 4)}`;
  for (const id of ["#b-register", "#b-point", "#b-ask", "#b-tx"]) btn(id).disabled = false;
  status("");
});

$("#own-id").addEventListener("input", () => { btn("#b-register").textContent = ownId() ? "Use it" : "Register"; });

btn("#b-register").onclick = () => run(btn("#b-register"), async () => {
  if (ownId()) {
    const a = await agentOnBase(Number(ownId()));
    if (!a.owner) throw new Error(`no agent #${ownId()}`);
    if (a.owner.toLowerCase() !== owner!.toLowerCase()) throw new Error(`agent #${ownId()} belongs to ${a.owner}; only its owner can ask for validation`);
    agentId = Number(ownId());
    done(1);
    $("#s2-text").innerHTML = `Agent #${agentId} points at ${a.uri ? link(fileHref(a.uri), a.uri) : "no file yet"}.`;
    return status(`Using agent #${agentId}.`);
  }
  const r = await registerAgent(owner!, status);
  agentId = r.id;
  ($("#own-id") as HTMLInputElement).value = String(r.id);
  done(1);
  status(`Agent #${r.id} registered: ${baseTx(r.tx)}`);
});

btn("#b-point").onclick = () => run(btn("#b-point"), async () => {
  if (agentId === null) throw new Error("first register an agent or use one you own (step 1)");
  const r = await pointAtSandbox(owner!, agentId, status);
  done(2, `Agent #${agentId} now points at ${link(r.uri, r.uri.replace("https://", ""))}`);
  status(`Pointed: ${baseTx(r.tx)}`);
});

btn("#b-ask").onclick = () => run(btn("#b-ask"), async () => {
  if (agentId === null) throw new Error("first register an agent or use one you own (step 1)");
  const r = await askValidation(owner!, agentId, status);
  pending = { requestHash: r.requestHash, block: r.block };
  done(3, `Request <span class="mono">${esc(short(r.requestHash, 8))}</span> in block ${r.block}: ${baseTx(r.tx)}`);
  btn("#b-check").disabled = false;
  status("Requested. Now let GenLayer check it (step 4).");
});

async function afterCheck(requestHash: string, tx: string, out: any) {
  const c = await getCheck(requestHash);
  status(`GenLayer: ${glTx(tx)} · score <b>${out?.response ?? c?.response}</b>. Asking two attestors to sign it and queue it on Base…`);
  btn("#b-relay").disabled = false;
  await relayAndShow(requestHash);
}

/** Asks /api/relay to queue new orders (two attestor signatures) and settle ready ones, then shows where this one stands. */
async function relayAndShow(requestHash: string) {
  const r = await relay().catch((e) => ({ error: String(e) }));
  const txs = (r?.done || []).filter((d: any) => d.tx).map((d: any) => `${d.step} #${d.seq} ${baseTx(d.tx)}`).join(", ");
  const c = await getCheck(requestHash);
  const o = c ? await getOrder(c.last_seq) : null;
  const st = o ? await standing(o) : null;
  if (st && st.kind === "ok") {
    done(5); done(6, `The Validation Registry holds <b>${o!.response}</b> for this request: read back from Base, the same score, evidence hash and sha256 GenLayer recorded.`);
    btn("#b-settle").disabled = true;
    status(`On Base: ${esc(st.text)}.${txs ? ` ${txs}` : ""}`);
  } else if (st && st.b && st.b.state === "queued" && st.kind === "wait") {
    const at = new Date(st.b.readyAt * 1000);
    done(5, `Order #${o!.seq} queued with two attestor signatures; same sha256 as GenLayer. It can settle after ${at.toISOString().slice(11, 16)} UTC, if attestor 3 finds the same order on GenLayer; any attestor can veto it until then.`);
    btn("#b-settle").disabled = false;
    status(`Queued on Base${txs ? ` (${txs})` : ""}. After ${at.toLocaleTimeString()} press Settle to write it into the Validation Registry.`);
  } else {
    // Vetoed, refused, replaced, or a registry that holds something else: never shown as landed.
    $("#s6").classList.remove("done");
    $("#s6-text").textContent = st ? `Not landed. Order #${o!.seq}: ${st.text}.` : "Not landed: the order is not on Base yet.";
    status(st ? `Order #${o!.seq}: ${esc(st.text)}${r?.error ? ` (${esc(r.error)})` : ""}` : `Not on Base yet${r?.error ? ` (${esc(r.error)})` : ""}; press Queue now in a moment.`, st?.kind === "bad");
  }
  if (c) { ($("#agent-in") as HTMLInputElement).value = String(c.agent_id); lookup(String(c.agent_id)); }
  book();
}

btn("#b-check").onclick = () => run(btn("#b-check"), async () => {
  if (!pending) throw new Error("first ask CardCheck (step 3)");
  const r = await check(owner!, pending.requestHash, pending.block, status);
  done(4, `Checked on GenLayer: ${glTx(r.hash)} · score <b>${r.out?.response}</b>`);
  await afterCheck(pending.requestHash, r.hash, r.out);
});

const relayClick = (b: HTMLButtonElement) => () => run(b, async () => {
  if (pending) await relayAndShow(pending.requestHash);
  else { const r = await relay(); status(`Base: ${esc(JSON.stringify(r).slice(0, 200))}`); book(); }
});
btn("#b-relay").onclick = relayClick(btn("#b-relay"));
btn("#b-settle").onclick = relayClick(btn("#b-settle"));

$("#tx-form").addEventListener("submit", (e) => {
  e.preventDefault();
  run(btn("#b-tx"), async () => {
    const tx = ($("#tx-in") as HTMLInputElement).value.trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(tx)) throw new Error("paste a transaction hash (0x and 64 hex digits)");
    status("Reading the transaction on Base Sepolia…");
    const q = await requestInTx(tx);
    if (!q) throw new Error("no ValidationRequest in that transaction");
    if (q.validator !== VALIDATOR.toLowerCase()) throw new Error(`that request names validator ${q.validator}, not CardCheckValidator`);
    pending = { requestHash: q.requestHash, block: q.block };
    const already = await getCheck(q.requestHash);
    const r = already ? await recheck(owner!, q.requestHash, status) : await check(owner!, q.requestHash, q.block, status);
    await afterCheck(q.requestHash, r.hash, r.out);
  });
});

book();
const first = new URLSearchParams(location.search).get("agent");
if (first) { ($("#agent-in") as HTMLInputElement).value = first; lookup(first); }

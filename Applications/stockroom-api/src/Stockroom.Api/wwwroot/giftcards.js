// BFWLA gift cards: look up, redeem, issue, print. Talks to /api/giftcards.
const AMOUNTS = [25, 50, 75, 100, 150];
let cards = [], tab = "all", q = "", hitId = null;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (cents) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const fmtTime = (iso) => new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const group = (code) => code.replace(/(\d{5})(?=\d)/g, "$1 ");   // 80021 15307 31753, easier to read back
const digits = (s) => String(s || "").replace(/\D/g, "");
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const dollars = (v) => {   // "$1,250.50" → 1250.5; throws on anything that isn't a number
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  if (String(v ?? "").trim() === "" || !Number.isFinite(n)) throw new Error("Enter an amount in dollars, like 25 or 12.50.");
  return n;
};
const who = (by) => (by || "").split("@")[0];

/* ---------- API ---------- */
async function api(method, path, body) {
  const res = await fetch("/api/giftcards" + path, {
    method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) { location.href = "/signin?returnUrl=/giftcards.html"; throw new Error("Signing you in again…"); }
  if (!res.ok) {
    let msg = `The server answered ${res.status}.`;
    try { const p = await res.json(); msg = p.detail || p.title || msg; } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

function banner(t) { $("banner").textContent = t || ""; $("banner").hidden = !t; }

async function refresh() {
  try {
    const [list, s] = await Promise.all([api("GET", ""), api("GET", "/summary")]);
    cards = list;
    $("sOut").textContent = money(s.outstandingCents); $("sOutD").textContent = plural(s.active, "card") + " with a balance";
    $("sIss").textContent = s.issued; $("sIssD").textContent = money(s.issuedCents) + " total" + (s.voided ? ` · ${s.voided} void` : "");
    $("sUsed").textContent = s.usedUp; $("sUsedD").textContent = "balance $0";
    render();
    $("status").textContent = `${plural(s.issued, "card")} · updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    banner("");
    if (hitId) showHit(hitId, true);
  } catch (e) {
    $("status").textContent = "Can't reach the server";
    banner("Couldn't load gift cards: " + e.message);
  }
}

/* ---------- list ---------- */
const state = (c) => c.status === "Void" ? "void" : c.balanceCents === 0 ? "used" : "active";
function pills(c) {
  const st = state(c);
  if (st === "void") return `<span class="pill void">${money(c.balanceCents)}</span><span class="pill used">void</span>`;
  if (st === "used") return `<span class="pill used">used up · was ${money(c.initialCents)}</span>`;
  return `<span class="pill ok">${money(c.balanceCents)} left</span>${c.balanceCents !== c.initialCents ? `<span class="pill have">of ${money(c.initialCents)}</span>` : ""}`;
}
function people(c) {
  const bits = [];
  if (c.purchaser) bits.push("bought by " + esc(c.purchaser));
  if (c.recipient) bits.push("for " + esc(c.recipient));
  if (c.soldOn) bits.push(esc(c.soldOn));
  if (c.source !== "Sold") bits.push(esc(c.source.toLowerCase()));
  bits.push("issued " + fmtDate(c.issuedAt));
  return bits.join(" · ");
}

function render() {
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  let rows = cards;
  if (tab !== "all") rows = rows.filter(c => state(c) === tab);
  if (q) {
    const t = q.toLowerCase(), d = digits(q);
    rows = rows.filter(c => [c.purchaser, c.recipient, c.soldOn, c.notes].join(" ").toLowerCase().includes(t) || (d.length >= 4 && c.code.includes(d)));
  }
  const list = $("list");
  if (!cards.length) { list.innerHTML = `<div class="empty">No gift cards yet. Press <b>+ New gift card</b> to make one, or <b>Add existing card</b> for cards printed before this app.</div>`; return; }
  if (!rows.length) { list.innerHTML = `<div class="empty">No cards match.</div>`; return; }
  list.innerHTML = rows.map(c => `
    <div class="row" data-id="${c.id}">
      <div class="name"><span class="code">${group(c.code)}</span><span class="desc">${people(c)}${c.notes ? " — " + esc(c.notes) : ""}</span></div>
      <div class="counts">${pills(c)}</div>
      <div class="actions">
        ${state(c) === "active" ? `<button class="small" data-act="redeem">Redeem</button>` : ""}
        <button class="small" data-act="print">Print</button>
        <button class="small" data-act="details">Details</button>
      </div>
    </div>`).join("");
}

/* ---------- lookup ---------- */
async function lookup(e) {
  e?.preventDefault();
  const d = digits($("code").value);
  if (!d) return;
  try {
    const r = await api("GET", "/lookup/" + d);
    hitId = r.card.id; renderHit(r);
  } catch (err) {
    hitId = null;
    $("hit").innerHTML = `<div class="card-hit"><div class="banner">${esc(err.message)}</div></div>`; $("hit").hidden = false;
  }
}
async function showHit(id, quiet) {
  try { renderHit(await api("GET", "/" + id)); } catch (e) { if (!quiet) banner(e.message); }
}
function renderHit(r) {
  const c = r.card, st = state(c);
  const last = r.history.find(h => h.kind === "Redeemed");
  $("hit").innerHTML = `<div class="card-hit">
    <div class="row" style="border:0;padding:0" data-id="${c.id}">
      <div class="name"><span class="code">${group(c.code)}</span><span class="desc">${people(c)}</span></div>
      <div class="bal">${money(c.balanceCents)} <small>${st === "void" ? "VOID — can't be used" : `left of ${money(c.initialCents)}`}</small></div>
    </div>
    ${last ? `<div class="note">Last used ${fmtTime(last.at)} — ${money(-last.amountCents)}${last.ref ? " on " + esc(last.ref) : ""}</div>` : ""}
    ${st === "active" ? `<form class="inline" id="hitRedeem">
      <label>Amount to use<input name="amount" inputmode="decimal" required placeholder="0.00"></label>
      <label>Used on (optional)<input name="ref" placeholder="ORD-1280"></label>
      <button type="button" id="hitAll">Whole balance</button><button class="primary" type="submit">Redeem</button></form>
      <div class="err banner" hidden></div>` : ""}
    <div class="actions"><button class="small" id="hitPrint">Print</button><button class="small" id="hitDetails">Details</button><button class="small" id="hitClear">Clear</button></div>
  </div>`;
  $("hit").hidden = false;
  $("hitPrint").onclick = () => printCards([c.id]);
  $("hitDetails").onclick = () => details(c.id);
  $("hitClear").onclick = () => { hitId = null; $("hit").hidden = true; $("code").value = ""; $("code").focus(); };
  if (st === "active") {
    const f = $("hitRedeem");
    $("hitAll").onclick = () => { f.amount.value = (c.balanceCents / 100).toFixed(2); };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = f.querySelector("button[type=submit]"); btn.disabled = true;
      try {
        const amount = dollars(f.amount.value);
        renderHit(await api("POST", `/${c.id}/redeem`, { amount, ref: f.ref.value }));
        await refresh();
      } catch (err) { const m = $("hit").querySelector(".err"); m.textContent = err.message; m.hidden = false; btn.disabled = false; }
    };
  }
}

/* ---------- sheet dialog ---------- */
const errLine = `<div class="err banner" hidden></div>`;
const btns = (ok) => `<div class="btns"><button type="button" data-close>Cancel</button><button type="submit" class="primary">${ok}</button></div>`;

function openSheet(html, onSubmit) {
  $("sheet").innerHTML = `<form id="f" novalidate>${html}</form>`;
  $("scrim").hidden = false;
  const f = $("f");
  const first = f.querySelector("input,select,textarea"); if (first) setTimeout(() => first.focus(), 30);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector("button[type=submit]"); if (btn) btn.disabled = true;
    // A handler returns exactly true to keep the dialog open (anything else, e.g. the API's JSON, closes it).
    try { const keepOpen = await onSubmit(new FormData(f), f) === true; if (!keepOpen) closeSheet(); await refresh(); }
    catch (err) { const m = f.querySelector(".err"); m.textContent = err.message; m.hidden = false; if (btn) btn.disabled = false; }
  });
  f.querySelectorAll("[data-close]").forEach(b => b.onclick = closeSheet);
  return f;
}
function closeSheet() { $("scrim").hidden = true; $("sheet").innerHTML = ""; }
$("scrim").addEventListener("click", (e) => { if (e.target === $("scrim")) closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("scrim").hidden) closeSheet(); });

const peopleFields = (c = {}) => `<div class="grid2">
  <label>Bought by<input name="purchaser" value="${esc(c.purchaser)}" placeholder="optional"></label>
  <label>For<input name="recipient" value="${esc(c.recipient)}" placeholder="optional"></label>
  <label>Sold on<input name="soldOn" value="${esc(c.soldOn)}" placeholder="ORD-1290 (optional)"></label>
  <label>Notes<input name="notes" value="${esc(c.notes)}" placeholder="optional"></label></div>`;

function newCard() {
  const f = openSheet(`<h2>New gift card</h2>
    <label>Amount<input name="amount" inputmode="decimal" required placeholder="150"></label>
    <div class="quick">${AMOUNTS.map(a => `<button type="button" class="small" data-amt="${a}">$${a}</button>`).join("")}</div>
    <div class="grid2"><label>How many<input name="count" type="number" min="1" max="50" value="1" inputmode="numeric"></label>
    <label>Type<select name="source"><option>Sold</option><option>Promo</option></select></label></div>
    ${peopleFields()}${errLine}${btns("Make card")}`,
  async (fd, form) => {
    const made = await api("POST", "", {
      amount: dollars(fd.get("amount")), count: parseInt(fd.get("count"), 10) || 1, source: fd.get("source"),
      purchaser: fd.get("purchaser"), recipient: fd.get("recipient"), soldOn: fd.get("soldOn"), notes: fd.get("notes"),
    });
    $("sheet").innerHTML = `<h2>${made.length === 1 ? "Card ready" : plural(made.length, "card") + " ready"}</h2>
      <p class="note">${money(made[0].initialCents)} each. Print now, or later from the list.</p>
      <div class="codes">${made.map(c => `<div>${group(c.code)}</div>`).join("")}</div>
      <div class="btns"><button type="button" data-close>Done</button><button type="button" class="primary" id="printNew">Print ${made.length === 1 ? "card" : "cards"}</button></div>`;
    $("sheet").querySelector("[data-close]").onclick = closeSheet;
    $("printNew").onclick = () => { printCards(made.map(c => c.id)); closeSheet(); };
    return true;
  });
  f.querySelectorAll("[data-amt]").forEach(b => b.onclick = () => { f.amount.value = b.dataset.amt; });
}

function existingCard() {
  openSheet(`<h2>Add an existing card</h2>
    <p class="note">For cards printed before this app. Enter the number exactly as printed.</p>
    <label>Card number<input name="code" inputmode="numeric" required placeholder="800211530731753" maxlength="21"></label>
    <div class="grid2"><label>Card amount<input name="amount" inputmode="decimal" required placeholder="150"></label>
    <label>Balance left<input name="balance" inputmode="decimal" placeholder="same as amount"></label></div>
    <div class="ok-line note" hidden></div>${peopleFields()}${errLine}${btns("Add card")}`,
  async (fd, form) => {
    const card = await api("POST", "/existing", {
      code: digits(fd.get("code")), amount: dollars(fd.get("amount")),
      balance: fd.get("balance") === "" ? null : dollars(fd.get("balance")),
      purchaser: fd.get("purchaser"), recipient: fd.get("recipient"), soldOn: fd.get("soldOn"), notes: fd.get("notes"),
    });
    // Stay open for the next card: confirm, clear the form, re-enable the button.
    const ok = form.querySelector(".ok-line");
    ok.textContent = `Added ${group(card.code)} — ${money(card.balanceCents)} left of ${money(card.initialCents)}. Enter the next card, or Cancel to finish.`;
    ok.hidden = false;
    form.querySelector(".err").hidden = true;
    form.reset();
    form.querySelector("button[type=submit]").disabled = false;
    form.code.focus();
    return true;
  });
}

function redeem(c) {
  const f = openSheet(`<h2>Redeem ${group(c.code)}</h2><p class="note">${money(c.balanceCents)} left of ${money(c.initialCents)}.</p>
    <div class="grid2"><label>Amount to use<input name="amount" inputmode="decimal" required placeholder="0.00"></label>
    <label>Used on (optional)<input name="ref" placeholder="ORD-1280"></label></div>
    <div class="quick"><button type="button" class="small" id="all">Whole balance (${money(c.balanceCents)})</button></div>
    <label>Note<input name="note" placeholder="optional"></label>${errLine}${btns("Redeem")}`,
  (fd) => api("POST", `/${c.id}/redeem`, { amount: dollars(fd.get("amount")), ref: fd.get("ref"), note: fd.get("note") }));
  $("all").onclick = () => { f.amount.value = (c.balanceCents / 100).toFixed(2); };
}

async function details(id) {
  let r;
  try { r = await api("GET", "/" + id); } catch (e) { banner(e.message); return; }
  const c = r.card, isVoid = c.status === "Void";
  const hist = r.history.map(h => `<div>${fmtTime(h.at)} — ${esc(h.kind.toLowerCase())}${h.amountCents ? " " + (h.amountCents > 0 ? "+" : "−") + money(Math.abs(h.amountCents)) : ""}
    → ${money(h.balanceAfterCents)}${h.ref ? " · " + esc(h.ref) : ""}${h.note ? " · " + esc(h.note) : ""}${h.by ? " · " + esc(who(h.by)) : ""}</div>`).join("");
  openSheet(`<h2>${group(c.code)}</h2>
    <div class="bal">${money(c.balanceCents)} <small>${isVoid ? "VOID" : "left of " + money(c.initialCents)} · ${esc(c.source.toLowerCase())}, issued ${fmtDate(c.issuedAt)}${c.issuedBy ? " by " + esc(who(c.issuedBy)) : ""}</small></div>
    ${peopleFields(c)}
    <div><div class="note">History</div><div class="history">${hist}</div></div>
    <div id="more"></div>${errLine}
    <div class="btns">
      ${isVoid ? `<button type="button" id="restoreBtn">Restore card</button>` : `<button type="button" class="danger" id="voidBtn">Void card</button><button type="button" id="adjBtn">Correct balance</button>`}
      <button type="button" id="printBtn">Print</button><span style="flex:1"></span>
      <button type="button" data-close>Close</button><button type="submit" class="primary">Save</button></div>`,
  (fd) => api("PUT", "/" + c.id, { purchaser: fd.get("purchaser"), recipient: fd.get("recipient"), soldOn: fd.get("soldOn"), notes: fd.get("notes") }));

  const more = $("more"), err = (e) => { const m = $("f").querySelector(".err"); m.textContent = e.message; m.hidden = false; };
  const act = async (path, body) => { try { await api("POST", `/${c.id}/${path}`, body); closeSheet(); await refresh(); } catch (e) { err(e); } };
  $("printBtn").onclick = () => printCards([c.id]);
  if (isVoid) {
    $("restoreBtn").onclick = () => act("restore", { note: "" });
  } else {
    $("voidBtn").onclick = () => {
      more.innerHTML = `<div class="banner inline"><label>Why void it?<input id="voidNote" placeholder="printed by mistake"></label>
        <button type="button" class="small danger" id="voidYes">Void card</button></div>`;
      $("voidYes").onclick = () => act("void", { note: $("voidNote").value });
    };
    $("adjBtn").onclick = () => {
      more.innerHTML = `<div class="inline"><label>Add (or −take off)<input id="adjAmt" inputmode="decimal" placeholder="-10.00"></label>
        <label>Reason<input id="adjNote" placeholder="redeemed twice by mistake"></label>
        <button type="button" class="small" id="adjYes">Correct</button></div>`;
      $("adjYes").onclick = () => { try { act("adjust", { amount: dollars($("adjAmt").value), note: $("adjNote").value }); } catch (e) { err(e); } };
    };
  }
}

function printCards(ids) { window.open("/print.html?ids=" + ids.join(","), "_blank"); }

/* ---------- events ---------- */
$("newBtn").onclick = newCard;
$("existingBtn").onclick = existingCard;
$("lookupForm").addEventListener("submit", lookup);
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
$("q").addEventListener("input", (e) => { q = e.target.value.trim(); render(); });
$("list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const c = cards.find(x => x.id === Number(b.closest(".row").dataset.id)); if (!c) return;
  if (b.dataset.act === "redeem") redeem(c);
  else if (b.dataset.act === "print") printCards([c.id]);
  else details(c.id);
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && $("scrim").hidden) refresh(); });
setInterval(() => { if (!document.hidden && $("scrim").hidden) refresh(); }, 30000);

fetch("/api/me").then(r => r.ok ? r.json() : null).then(me => { if (me) { $("who").textContent = me.name || me.email; $("who").title = me.email; } }).catch(() => {});
refresh();
$("code").focus();

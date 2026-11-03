// BFWLA Stockroom frontend. Talks to the Stockroom.Api endpoints under /api.
const SIZES = ["YXS","YS","YM","YL","YXL","2T","3T","4T","5T","XS","S","M","L","XL","2XL","3XL","4XL","5XL","OS"];
const SUPPLIERS = ["S&S", "SanMar", "Other"];
let items = [], tab = "all", q = "";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = (iso) => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
const label = (it) => `${it.style} ${it.color} ${it.size}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

/* ---------- API ---------- */
async function api(method, path, body) {
  const res = await fetch("/api" + path, {
    method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) {   // session expired: sign in again, then come back here
    location.href = "/signin?returnUrl=/";
    throw new Error("Signing you in again…");
  }
  if (!res.ok) {
    let msg = `The server answered ${res.status}.`;
    try { const p = await res.json(); msg = p.detail || p.title || msg; } catch {}
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

async function refresh() {
  try {
    const [list, sum] = await Promise.all([api("GET", "/items"), api("GET", "/summary")]);
    items = list;
    renderSummary(sum);
    render();
    $("status").textContent = `${plural(sum.items, "item")} · updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
    banner("");
  } catch (e) {
    $("status").textContent = "Can't reach the server";
    banner("Couldn't load the stockroom: " + e.message);
  }
}

function banner(t) { $("banner").textContent = t || ""; $("banner").hidden = !t; }

/* ---------- render ---------- */
function renderSummary(s) {
  $("sNeed").textContent = s.needPieces; $("sNeedD").textContent = plural(s.needItems, "item");
  $("sWay").textContent = s.wayPieces; $("sWayD").textContent = `${plural(s.wayItems, "item")} · ${plural(s.wayOrders, "order")}`;
  $("sHave").textContent = s.shelfPieces; $("sHaveD").textContent = plural(s.items, "item") + (s.uncounted ? ` · ${s.uncounted} not counted` : "");
}

function render() {
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  let rows = items;
  if (tab === "need") rows = rows.filter(i => i.needed > 0);
  else if (tab === "way") rows = rows.filter(i => i.onOrder > 0);
  if (q) { const t = q.toLowerCase(); rows = rows.filter(i => [i.brand, i.style, i.color, i.size, i.notes].join(" ").toLowerCase().includes(t)); }

  const list = $("list");
  if (!items.length) { list.innerHTML = `<div class="empty">Nothing in the stockroom yet. Press <b>+ Add item</b> to add a blank you keep on the shelf.</div>`; return; }
  if (!rows.length) { list.innerHTML = `<div class="empty">No items ${tab === "need" ? "need ordering" : tab === "way" ? "are on the way" : "match"}${q ? ` “${esc(q)}”` : ""}.</div>`; return; }
  list.innerHTML = rows.map(it => `
    <div class="row" data-id="${it.id}">
      <div class="name"><span class="sku">${esc(it.style)} · ${esc(it.color)} · ${esc(it.size)}</span>
        <span class="desc">${esc(it.brand)}${it.notes ? " — " + esc(it.notes) : ""}</span></div>
      <div class="counts"><span class="pill have">${it.onHand == null ? "not counted" : it.onHand + " on shelf"}</span>
        ${it.needed ? `<span class="pill need">${it.needed} to order</span>` : ""}
        ${it.onOrder ? `<span class="pill way">${it.onOrder} on the way</span>` : ""}</div>
      ${it.lots.length ? `<div class="lots">${it.lots.map(l => `<div class="lot"><b>${l.qty}</b>
        <span class="grow">${esc(l.supplier)}${l.ref ? " #" + esc(l.ref) : ""} · ordered ${fmtDate(l.orderedAt)}${l.forOrder ? " · " + esc(l.forOrder) : ""}</span>
        <button class="small" data-act="arrive" data-lot="${l.id}">Arrived</button></div>`).join("")}</div>` : ""}
      <div class="actions">
        <button class="small" data-act="pull">Pulled from stock</button>
        <button class="small" data-act="order">Mark ordered</button>
        <button class="small" data-act="count">Count</button>
        <button class="small" data-act="details">Details</button>
      </div>
    </div>`).join("");
}

/* ---------- sheet dialog ---------- */
const errLine = `<div class="err banner" hidden></div>`;
const btns = (ok) => `<div class="btns"><button type="button" data-close>Cancel</button><button type="submit" class="primary">${ok}</button></div>`;

function openSheet(html, onSubmit) {
  $("sheet").innerHTML = `<form id="f">${html}</form>`;
  $("scrim").hidden = false;
  const f = $("f");
  const first = f.querySelector("input,select,textarea"); if (first) setTimeout(() => first.focus(), 30);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector("button[type=submit]"); btn.disabled = true;
    try { await onSubmit(new FormData(f)); closeSheet(); await refresh(); }
    catch (err) { const m = f.querySelector(".err"); m.textContent = err.message; m.hidden = false; btn.disabled = false; }
  });
  f.querySelectorAll("[data-close]").forEach(b => b.onclick = closeSheet);
}
function closeSheet() { $("scrim").hidden = true; $("sheet").innerHTML = ""; }
$("scrim").addEventListener("click", (e) => { if (e.target === $("scrim")) closeSheet(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("scrim").hidden) closeSheet(); });

const int = (v, min = 0) => Math.max(min, parseInt(v, 10) || 0);

function itemFields(it = {}) {
  return `<div class="grid2">
    <label>Brand<input name="brand" value="${esc(it.brand)}" placeholder="Gildan"></label>
    <label>Style<input name="style" required value="${esc(it.style)}" placeholder="3000B"></label>
    <label>Color<input name="color" required value="${esc(it.color)}" placeholder="White"></label>
    <label>Size<input name="size" required value="${esc(it.size)}" placeholder="S" list="sizes"></label>
  </div><datalist id="sizes">${SIZES.map(s => `<option value="${s}">`).join("")}</datalist>`;
}

function addItem() {
  openSheet(`<h2>Add an item</h2>${itemFields()}
    <div class="grid2"><label>On the shelf now<input name="onHand" type="number" min="0" inputmode="numeric" placeholder="blank = not counted"></label>
    <label>Notes<input name="notes" placeholder="optional"></label></div>${errLine}${btns("Add item")}`,
  (fd) => api("POST", "/items", {
    brand: fd.get("brand"), style: fd.get("style"), color: fd.get("color"), size: fd.get("size"), notes: fd.get("notes"),
    onHand: fd.get("onHand") === "" ? null : int(fd.get("onHand")),
  }));
}

function pull(it) {
  openSheet(`<h2>Pulled from stock</h2><p class="note">${esc(label(it))} — moves pieces from the shelf to <b>Need to order</b>.</p>
    <div class="grid2"><label>How many<input name="qty" type="number" min="1" value="1" required inputmode="numeric"></label>
    <label>For order (optional)<input name="forOrder" placeholder="ORD-1251"></label></div>${errLine}${btns("Record")}`,
  (fd) => api("POST", `/items/${it.id}/pull`, { qty: int(fd.get("qty"), 1), forOrder: fd.get("forOrder") }));
}

function order(it) {
  openSheet(`<h2>Mark ordered</h2><p class="note">${esc(label(it))}${it.needed ? ` — ${it.needed} need ordering.` : "."}</p>
    <div class="grid2"><label>Quantity ordered<input name="qty" type="number" min="1" value="${it.needed || 1}" required inputmode="numeric"></label>
    <label>Supplier<select name="supplier">${SUPPLIERS.map(s => `<option>${s}</option>`).join("")}</select></label>
    <label>Order / PO #<input name="ref" placeholder="77432390"></label>
    <label>Ordered on<input name="date" type="date" value="${today()}"></label>
    <label>For order (optional)<input name="forOrder" placeholder="ORD-1251"></label></div>${errLine}${btns("Mark ordered")}`,
  (fd) => api("POST", `/items/${it.id}/order`, {
    qty: int(fd.get("qty"), 1), supplier: fd.get("supplier"), ref: fd.get("ref"), orderedAt: fd.get("date") || null, forOrder: fd.get("forOrder"),
  }));
}

function arrive(it, lotId) {
  const l = it.lots.find(z => z.id === lotId); if (!l) return;
  openSheet(`<h2>Arrived</h2><p class="note">${esc(label(it))} — ${esc(l.supplier)}${l.ref ? " #" + esc(l.ref) : ""}, ${l.qty} ordered ${fmtDate(l.orderedAt)}.</p>
    <label>How many arrived<input name="qty" type="number" min="1" max="${l.qty}" value="${l.qty}" required inputmode="numeric"></label>
    <p class="note">If fewer arrived, the rest stays on the way.</p>${errLine}${btns("Add to shelf")}`,
  (fd) => api("POST", `/lots/${lotId}/arrive`, { qty: int(fd.get("qty"), 1) }));
}

function count(it) {
  openSheet(`<h2>Count on shelf</h2><p class="note">${esc(label(it))} — the number you see on the shelf right now.</p>
    <label>On the shelf<input name="qty" type="number" min="0" value="${it.onHand ?? ""}" required inputmode="numeric"></label>${errLine}${btns("Save count")}`,
  (fd) => api("POST", `/items/${it.id}/count`, { onHand: int(fd.get("qty")) }));
}

async function details(it) {
  let history = [];
  try { history = (await api("GET", `/items/${it.id}`)).history; } catch {}
  const hist = history.map(h => `<div>${fmtDate(h.at)} — ${esc(h.kind.toLowerCase())} ${h.qty ?? ""}${h.ref ? " · " + esc(h.ref) : ""}${h.by ? " · " + esc(h.by.split("@")[0]) : ""}</div>`).join("") || "<div>No history yet.</div>";
  openSheet(`<h2>${esc(label(it))}</h2>${itemFields(it)}
    <div class="grid2"><label>Need to order<input name="needed" type="number" min="0" value="${it.needed}" inputmode="numeric"></label>
    <label>Notes<input name="notes" value="${esc(it.notes)}"></label></div>
    <div><div class="note">History</div><div class="history">${hist}</div></div>
    <div id="delwrap"></div>${errLine}
    <div class="btns"><button type="button" class="danger" id="delBtn">Remove item</button><span style="flex:1"></span>
      <button type="button" data-close>Close</button><button type="submit" class="primary">Save changes</button></div>`,
  (fd) => api("PUT", `/items/${it.id}`, {
    brand: fd.get("brand"), style: fd.get("style"), color: fd.get("color"), size: fd.get("size"), needed: int(fd.get("needed")), notes: fd.get("notes"),
  }));
  $("delBtn").onclick = () => {
    $("delwrap").innerHTML = `<div class="banner">Remove ${esc(label(it))} and its history? <button type="button" class="small danger" id="delYes">Yes, remove</button></div>`;
    $("delYes").onclick = async () => {
      try { await api("DELETE", `/items/${it.id}`); closeSheet(); await refresh(); }
      catch (e) { banner("Couldn't remove: " + e.message); }
    };
  };
}

/* ---------- events ---------- */
$("addBtn").onclick = addItem;
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
$("q").addEventListener("input", (e) => { q = e.target.value.trim(); render(); });
$("list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const it = items.find(i => i.id === Number(b.closest(".row").dataset.id)); if (!it) return;
  const act = b.dataset.act;
  if (act === "arrive") arrive(it, Number(b.dataset.lot));
  else ({ pull, order, count, details })[act](it);
});
// Pick up changes made on another computer.
document.addEventListener("visibilitychange", () => { if (!document.hidden && $("scrim").hidden) refresh(); });
setInterval(() => { if (!document.hidden && $("scrim").hidden) refresh(); }, 30000);

api("GET", "/me").then(me => { $("who").textContent = me.name || me.email; $("who").title = me.email; }).catch(() => {});
refresh();

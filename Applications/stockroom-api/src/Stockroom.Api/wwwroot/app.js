// BFWLA Stockroom frontend. Talks to the Stockroom.Api endpoints under /api.
// Layout: brand (collapsible) → style (collapsible) → a table with one row per color + size,
// the same columns as the daily order sheet: Color | Size | On shelf | To order | On the way.
const SIZES = ["YXS","YS","YM","YL","YXL","2T","3T","4T","5T","XS","S","M","L","XL","2XL","3XL","4XL","5XL","OS"];
const SUPPLIERS = ["S&S", "SanMar", "Other"];
const NO_BRAND = "(no brand)";
const OPEN_KEY = "stockroom.open";
const VIEW_KEY = "stockroom.view";
let view = "grid";   // "grid": colors × sizes; "list": one row per color + size
try { view = localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch {}
let items = [], tab = "all", q = "";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const fmtDate = (iso) => iso ? new Date(iso.length === 10 ? iso + "T12:00:00" : iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
const label = (it) => `${it.brand ? it.brand + " " : ""}${it.style} ${it.color} ${it.size}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const sizeRank = (s) => { const i = SIZES.indexOf(String(s).toUpperCase()); return i < 0 ? 99 : i; };
const brandOf = (it) => it.brand?.trim() || NO_BRAND;
const sum = (rows, f) => rows.reduce((n, r) => n + (f(r) || 0), 0);

/* ---------- which groups are open (remembered per browser) ---------- */
let open = new Set();
try { open = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || "[]")); } catch {}
const saveOpen = () => { try { localStorage.setItem(OPEN_KEY, JSON.stringify([...open])); } catch {} };
const bKey = (b) => "b:" + b.toLowerCase();
const mKey = (b, s) => "m:" + b.toLowerCase() + "|" + s.toLowerCase();
let firstLoad = true;   // no saved state yet on this browser
try { firstLoad = localStorage.getItem(OPEN_KEY) == null; } catch {}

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
    if (firstLoad) {   // first visit on this browser: open every brand, styles stay closed
      firstLoad = false;
      new Set(items.map(brandOf)).forEach(b => open.add(bKey(b)));
      saveOpen();
    }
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

/* ---------- garment color swatches ---------- */
// Approximate colors for the names suppliers use. Exact names first, then the last word that
// names a color ("Sport Dark Navy" → navy). Heathers get a speckle. Unknown names get a
// striped "no swatch" chip; add them to COLOR_HEX to fix.
const COLOR_HEX = {
  "white": "#ffffff", "black": "#111111", "jet black": "#0b0b0b", "natural": "#efe6d2", "soft cream": "#f3e9d3", "cream": "#f2e8d0",
  "ash": "#d9d9d6", "sport grey": "#a7a8aa", "sport gray": "#a7a8aa", "heather grey": "#a9a9a9", "heather gray": "#a9a9a9",
  "athletic heather": "#b3b3b1", "dark grey": "#4a4a4a", "dark gray": "#4a4a4a", "charcoal": "#45484c", "dark grey heather": "#4f5052",
  "graphite": "#53565a", "sport graphite": "#53565a", "silver": "#c0c2c4", "sport silver": "#c0c2c4", "black heather": "#2b2b2b",
  "navy": "#1f2a44", "true navy": "#1d2b4f", "sport dark navy": "#1b2238", "midnight navy": "#1c2235", "royal": "#2a4fa0", "true royal": "#2552a6",
  "baby blue": "#a9cbe8", "light blue": "#b7d3ec", "carolina blue": "#7ba4db", "columbia blue": "#9cc3e6", "steel blue": "#4f6f8f",
  "red": "#c8102e", "cardinal": "#8a1e32", "maroon": "#6b1d2b", "burgundy": "#6d1f2f", "orange": "#f26b1d", "burnt orange": "#c1501c",
  "sport burnt orange": "#c1501c", "gold": "#f2b51d", "yellow": "#f6d64a", "daisy": "#f5d54e", "mustard": "#d4a52a",
  "kelly": "#1e8c45", "kelly green": "#1e8c45", "forest": "#22402f", "forest green": "#22402f", "military green": "#5b5e43",
  "olive": "#6b6b3a", "synthetic green": "#46d16e", "mint": "#b8e6cc", "mint green": "#b8e6cc", "neon green": "#7cf03b", "safety green": "#c6f12a",
  "purple": "#5b2c86", "lavender": "#c7b6e3", "pink": "#f4b6c8", "light pink": "#f6cad6", "heather mauve": "#b08b93", "mauve": "#b98c97",
  "rose quartz": "#e8bfc0", "blossom": "#f2c4d4", "carnation pink": "#f4a6c1", "tri-dusk": "#6b5d78", "lieutenant": "#5b6b4f",
  "chocolate": "#4b2e22", "brown": "#5a3b2a", "tan": "#cbb08a", "sand": "#d8c7a5", "khaki": "#bfae86",
  "vintage white": "#f1ece0", "heather slate": "#5f6b78", "slate": "#5f6b78", "teal": "#147a80", "turquoise": "#2cb5c0",
};
function colorHex(name) {
  const n = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
  if (COLOR_HEX[n]) return COLOR_HEX[n];
  const first = n.split("/")[0].trim();                     // "Vintage White/Maroon" → first color
  if (COLOR_HEX[first]) return COLOR_HEX[first];
  const words = first.split(" ");
  for (let i = 1; i < words.length; i++) { const tail = words.slice(i).join(" "); if (COLOR_HEX[tail]) return COLOR_HEX[tail]; }
  return null;
}
// Near-white colors (White, Natural, Cream…) disappear against the page, so their band gets an edge.
function isLight(hex) {
  if (!hex) return false;
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.85;
}
function swatch(name) {
  const hex = colorHex(name);
  const heather = /heather|tri-|triblend/i.test(name);
  if (!hex) return `<span class="sw unknown" title="No swatch for “${esc(name)}”"></span>`;
  return `<span class="sw${heather ? " heather" : ""}" style="--sw:${hex}" aria-hidden="true"></span>`;
}

/* ---------- render ---------- */
function renderSummary(s) {
  $("sNeed").textContent = s.needPieces; $("sNeedD").textContent = plural(s.needItems, "item");
  $("sWay").textContent = s.wayPieces; $("sWayD").textContent = `${plural(s.wayItems, "item")} · ${plural(s.wayOrders, "order")}`;
  $("sHave").textContent = s.shelfPieces; $("sHaveD").textContent = plural(s.items, "item") + (s.uncounted ? ` · ${s.uncounted} not counted` : "");
}

function visibleItems() {
  let rows = items;
  if (tab === "need") rows = rows.filter(i => i.needed > 0);
  else if (tab === "way") rows = rows.filter(i => i.onOrder > 0);
  if (q) { const t = q.toLowerCase(); rows = rows.filter(i => [i.brand, i.style, i.color, i.size, i.notes].join(" ").toLowerCase().includes(t)); }
  return rows;
}

// brand → style → rows, each level sorted (brand A–Z with "(no brand)" last, style A–Z, color A–Z then size run order)
function group(rows) {
  const brands = new Map();
  for (const it of rows) {
    const b = brandOf(it);
    if (!brands.has(b)) brands.set(b, new Map());
    const styles = brands.get(b);
    if (!styles.has(it.style)) styles.set(it.style, []);
    styles.get(it.style).push(it);
  }
  const byName = (a, b) => (a === NO_BRAND) - (b === NO_BRAND) || a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  return [...brands.entries()].sort(([a], [b]) => byName(a, b)).map(([brand, styles]) => ({
    brand,
    styles: [...styles.entries()].sort(([a], [b]) => byName(a, b)).map(([style, rows]) => ({
      style,
      rows: rows.sort((x, y) => x.color.localeCompare(y.color, undefined, { sensitivity: "base" }) || sizeRank(x.size) - sizeRank(y.size)),
    })),
  }));
}

// The three numbers shown on brand and style headers.
function rollup(rows) {
  const shelf = sum(rows, r => r.onHand), need = sum(rows, r => r.needed), way = sum(rows, r => r.onOrder);
  const uncounted = rows.filter(r => r.onHand == null).length;
  return `<span class="pill have" title="On the shelf">${shelf} on shelf${uncounted ? ` <span class="faint">+${uncounted} not counted</span>` : ""}</span>`
    + (need ? `<span class="pill need">${need} to order</span>` : "")
    + (way ? `<span class="pill way">${way} on the way</span>` : "");
}

function sizeRun(rows) {   // "Black S–XL · White M, L" — a quick read of what the style holds
  const byColor = new Map();
  rows.forEach(r => { if (!byColor.has(r.color)) byColor.set(r.color, []); byColor.get(r.color).push(r.size); });
  const parts = [...byColor.entries()].map(([c, sizes]) => `${c} ${sizes.join(", ")}`);
  return parts.length > 3 ? `${plural(byColor.size, "color")} · ${plural(rows.length, "size")}` : parts.join(" · ");
}

function render() {
  document.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
  const tree = $("tree");
  if (!items.length) { tree.innerHTML = `<div class="empty">Nothing in the stockroom yet. Press <b>+ Add item</b> to add a blank you keep on the shelf.</div>`; return; }
  const rows = visibleItems();
  if (!rows.length) { tree.innerHTML = `<div class="empty">No items ${tab === "need" ? "need ordering" : tab === "way" ? "are on the way" : "match"}${q ? ` “${esc(q)}”` : ""}.</div>`; return; }
  // While filtering or searching, every group with a match is open so nothing is hidden.
  const forceOpen = tab !== "all" || !!q;

  tree.innerHTML = group(rows).map(({ brand, styles }) => {
    const all = styles.flatMap(s => s.rows);
    return `<details class="brand" data-key="${esc(bKey(brand))}" ${forceOpen || open.has(bKey(brand)) ? "open" : ""}>
      <summary><span class="chev" aria-hidden="true"></span><span class="gname">${esc(brand)}</span>
        <span class="gmeta">${plural(styles.length, "style")}</span><span class="counts">${rollup(all)}</span></summary>
      <div class="styles">${styles.map(({ style, rows }) => `
        <details class="model" data-key="${esc(mKey(brand, style))}" ${forceOpen || open.has(mKey(brand, style)) ? "open" : ""}>
          <summary><span class="chev" aria-hidden="true"></span><span class="gname mono">${esc(style)}</span>
            <span class="gmeta">${esc(sizeRun(rows))}</span><span class="counts">${rollup(rows)}</span></summary>
          ${view === "grid" ? sizeGrid(brand, style, rows) : `<table class="stock">
            <thead><tr><th>Color</th><th>Size</th><th class="num">On shelf</th><th class="num">To order</th><th class="num">On the way</th><th><span class="sr">Actions</span></th></tr></thead>
            <tbody>${rows.map(itemRow).join("")}</tbody>
          </table>`}
          <button class="small addhere" data-brand="${esc(brand === NO_BRAND ? "" : brand)}" data-style="${esc(style)}">+ Add a color or size of ${esc(style)}</button>
        </details>`).join("")}
      </div>
    </details>`;
  }).join("");
}

// Grid view: colors down the side, sizes across the top, shelf count in each cell.
// A cell's edge and badges show what's to order (orange) and on the way (blue); empty cells add that color/size.
function sizeGrid(brand, style, rows) {
  const sizes = [...new Set(rows.map(r => r.size))].sort((a, b) => sizeRank(a) - sizeRank(b) || a.localeCompare(b));
  const colors = [...new Set(rows.map(r => r.color))];
  const at = new Map(rows.map(r => [r.color + "\u0000" + r.size, r]));
  const b = esc(brand === NO_BRAND ? "" : brand);
  const cell = (color, size) => {
    const it = at.get(color + "\u0000" + size);
    if (!it) return `<td><button class="cell empty" data-addcell data-brand="${b}" data-style="${esc(style)}" data-color="${esc(color)}" data-size="${esc(size)}"
      title="Add ${esc(color)} ${esc(size)}" aria-label="Add ${esc(color)} ${esc(size)}">+</button></td>`;
    const state = it.needed ? "need" : it.onOrder ? "way" : "";
    const tip = [`${it.onHand ?? "not counted"} on shelf`, it.needed ? `${it.needed} to order` : "", it.onOrder ? `${it.onOrder} on the way` : "", it.notes].filter(Boolean).join(" · ");
    const hex = colorHex(color);
    return `<td><button class="cell ${state}${hex ? " banded" : ""}${isLight(hex) ? " light" : ""}" data-panel="${it.id}" ${hex ? `style="--sw:${hex}"` : ""} title="${esc(color)} ${esc(size)}: ${esc(tip)}">
      <span class="have">${it.onHand ?? "—"}</span>
      <span class="badges">${it.needed ? `<span class="b need">${it.needed}</span>` : ""}${it.onOrder ? `<span class="b way">${it.onOrder}</span>` : ""}</span>
      ${it.notes ? `<span class="dot" aria-hidden="true"></span>` : ""}</button></td>`;
  };
  return `<div class="gridwrap"><table class="sizegrid">
      <thead><tr><th class="cname">Color</th>${sizes.map(z => `<th>${esc(z)}</th>`).join("")}</tr></thead>
      <tbody>${colors.map(c => `<tr><th class="cname" scope="row">${swatch(c)}${esc(c)}</th>${sizes.map(z => cell(c, z)).join("")}</tr>`).join("")}</tbody>
    </table></div>`;
}

// What a grid cell opens: the item's numbers, its shipments, and the same actions as a list row.
function itemPanel(it) {
  openSheet(`<h2>${swatch(it.color)}${esc(label(it))}</h2>
    <div class="panelnums">
      <div><span class="l">On shelf</span><span class="n">${it.onHand ?? "—"}</span>${it.onHand == null ? `<span class="faint">not counted</span>` : ""}</div>
      <div class="need"><span class="l">To order</span><span class="n">${it.needed}</span></div>
      <div class="way"><span class="l">On the way</span><span class="n">${it.onOrder}</span></div>
    </div>
    ${it.notes ? `<p class="note">${esc(it.notes)}</p>` : ""}
    ${it.lots.map(l => `<div class="lot"><b>${l.qty}</b><span class="grow">on the way · ${esc(l.supplier)}${l.ref ? " #" + esc(l.ref) : ""} · ordered ${fmtDate(l.orderedAt)}${l.forOrder ? " · for " + esc(l.forOrder) : ""}</span>
      <button type="button" class="small" data-pact="arrive" data-lot="${l.id}">Arrived</button></div>`).join("")}
    <div class="btns" style="justify-content:flex-start">
      <button type="button" data-pact="pull">Pulled from stock</button><button type="button" data-pact="order">Mark ordered</button>
      <button type="button" data-pact="count">Count</button><button type="button" data-pact="details">Edit / history</button>
      <span style="flex:1"></span><button type="button" data-close>Close</button></div>`, async () => {});
  $("f").querySelectorAll("[data-pact]").forEach(b => b.onclick = () => {
    const act = b.dataset.pact;
    if (act === "arrive") arrive(it, Number(b.dataset.lot));
    else ({ pull, order, count, details })[act](it);
  });
}

/* ---------- brand names: which spellings are the same brand ---------- */
async function brandNames() {
  let data;
  try { data = await api("GET", "/brands"); } catch (e) { banner(e.message); return; }
  const draw = () => {
    const byMain = new Map();
    data.aliases.forEach(a => { if (!byMain.has(a.brand)) byMain.set(a.brand, []); byMain.get(a.brand).push(a); });
    const names = [...new Set([...data.brands.map(b => b.name), ...data.aliases.map(a => a.brand)])].sort((a, b) => a.localeCompare(b));
    $("sheet").innerHTML = `<form id="f">
      <h2>Brand names</h2>
      <p class="note">Spellings listed under a brand are saved as that brand, so they're grouped together. Spacing, capitals and punctuation never matter
        (“BELLA + CANVAS” = “Bella+Canvas”), so only truly different names need adding here.</p>
      <div class="aliases">${[...byMain.entries()].map(([main, list]) => `
        <div class="aliasrow"><b>${esc(main)}</b><span class="faint">also</span>
          ${list.map(a => `<span class="chip">${esc(a.alias)}<button type="button" class="x" data-del="${a.id}" title="Stop treating ${esc(a.alias)} as ${esc(main)}" aria-label="Remove ${esc(a.alias)}">×</button></span>`).join("")}
        </div>`).join("") || `<div class="faint">No other spellings yet.</div>`}</div>
      <div class="inline">
        <label>This name<input name="alias" required list="bnames" placeholder="B+C"></label>
        <label>is the same brand as<input name="brand" required list="bnames" placeholder="Bella+Canvas"></label>
        <button type="submit" class="primary">Save</button>
      </div>
      <p class="note">Items already saved under the first name are renamed now. To rename a brand, put the old name first and the new name second.
        To make a short name the main one, put the main name first (e.g. Bella+Canvas → B+C).</p>
      <datalist id="bnames">${names.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
      <div class="note">In use: ${data.brands.map(b => `${esc(b.name)} (${b.items})`).join(", ") || "none yet"}</div>
      ${errLine}
      <div class="btns"><button type="button" data-close>Done</button></div></form>`;
    const f = $("f"), err = (e) => { const m = f.querySelector(".err"); m.textContent = e.message; m.hidden = false; };
    f.querySelectorAll("[data-close]").forEach(b => b.onclick = () => { closeSheet(); refresh(); });
    f.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => {
      try { data = await api("DELETE", `/brands/aliases/${b.dataset.del}`); draw(); } catch (e) { err(e); }
    });
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { data = await api("POST", "/brands/aliases", { alias: f.alias.value, brand: f.brand.value }); draw(); refresh(); }
      catch (x) { err(x); }
    };
    setTimeout(() => f.alias.focus(), 30);
  };
  $("scrim").hidden = false;
  draw();
}

function itemRow(it) {
  const state = it.needed ? "need" : it.onOrder ? "way" : "";
  const lots = it.lots.map(l => `
    <tr class="lotrow"><td colspan="6"><div class="lot"><b>${l.qty}</b>
      <span class="grow">on the way · ${esc(l.supplier)}${l.ref ? " #" + esc(l.ref) : ""} · ordered ${fmtDate(l.orderedAt)}${l.forOrder ? " · for " + esc(l.forOrder) : ""}</span>
      <button class="small" data-act="arrive" data-id="${it.id}" data-lot="${l.id}">Arrived</button></div></td></tr>`).join("");
  return `<tr class="item ${state}" data-id="${it.id}">
      <td data-l="Color"><span class="color">${swatch(it.color)}${esc(it.color)}</span>${it.notes ? `<span class="itemnote" title="${esc(it.notes)}">${esc(it.notes)}</span>` : ""}</td>
      <td data-l="Size" class="mono size">${esc(it.size)}</td>
      <td data-l="On shelf" class="num">${it.onHand == null ? `<span class="faint" title="Never counted">—</span>` : it.onHand}</td>
      <td data-l="To order" class="num">${it.needed ? `<span class="pill need">${it.needed}</span>` : `<span class="faint">0</span>`}</td>
      <td data-l="On the way" class="num">${it.onOrder ? `<span class="pill way">${it.onOrder}</span>` : `<span class="faint">0</span>`}</td>
      <td class="acts">
        <button class="small" data-act="pull" data-id="${it.id}" title="Pulled from stock for an order">Pull</button>
        <button class="small" data-act="order" data-id="${it.id}" title="Mark ordered from a supplier">Order</button>
        <button class="small" data-act="count" data-id="${it.id}" title="Set the shelf count">Count</button>
        <button class="small" data-act="details" data-id="${it.id}" title="Edit, history, remove" aria-label="Details">⋯</button>
      </td>
    </tr>${lots}`;
}

/* ---------- sheet dialog ---------- */
const errLine = `<div class="err banner" hidden></div>`;
const btns = (ok) => `<div class="btns"><button type="button" data-close>Cancel</button><button type="submit" class="primary">${ok}</button></div>`;

function openSheet(html, onSubmit) {
  $("sheet").innerHTML = `<form id="f">${html}</form>`;
  $("scrim").hidden = false;
  const f = $("f");
  const first = f.querySelector("input:not([value]),input[value=''],select,textarea") || f.querySelector("input");
  if (first) setTimeout(() => first.focus(), 30);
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
  const brands = [...new Set(items.map(i => i.brand).filter(Boolean))].sort();
  return `<div class="grid2">
    <label>Brand<input name="brand" value="${esc(it.brand)}" placeholder="Gildan" list="brands"></label>
    <label>Style<input name="style" required value="${esc(it.style)}" placeholder="3000B"></label>
    <label>Color<input name="color" required value="${esc(it.color)}" placeholder="White"></label>
    <label>Size<input name="size" required value="${esc(it.size)}" placeholder="S" list="sizes"></label>
  </div><datalist id="sizes">${SIZES.map(s => `<option value="${s}">`).join("")}</datalist>
  <datalist id="brands">${brands.map(b => `<option value="${esc(b)}">`).join("")}</datalist>`;
}

function addItem(prefill = {}) {
  openSheet(`<h2>Add an item</h2>${itemFields(prefill)}
    <div class="grid2"><label>On the shelf now<input name="onHand" type="number" min="0" inputmode="numeric" placeholder="blank = not counted"></label>
    <label>Notes<input name="notes" placeholder="optional"></label></div>${errLine}${btns("Add item")}`,
  async (fd) => {
    await api("POST", "/items", {
      brand: fd.get("brand"), style: fd.get("style"), color: fd.get("color"), size: fd.get("size"), notes: fd.get("notes"),
      onHand: fd.get("onHand") === "" ? null : int(fd.get("onHand")),
    });
    // Open the groups the new item lands in.
    const b = fd.get("brand").trim() || NO_BRAND;
    open.add(bKey(b)); open.add(mKey(b, fd.get("style").trim().toUpperCase())); saveOpen();
  });
}

function pull(it) {
  openSheet(`<h2>Pulled from stock</h2><p class="note">${esc(label(it))} — moves pieces from the shelf to <b>To order</b>.</p>
    <div class="grid2"><label>How many<input name="qty" type="number" min="1" value="1" required inputmode="numeric"></label>
    <label>For order (optional)<input name="forOrder" placeholder="ORD-1251"></label></div>${errLine}${btns("Record")}`,
  (fd) => api("POST", `/items/${it.id}/pull`, { qty: int(fd.get("qty"), 1), forOrder: fd.get("forOrder") }));
}

function order(it) {
  openSheet(`<h2>Mark ordered</h2><p class="note">${esc(label(it))}${it.needed ? ` — ${it.needed} to order.` : "."}</p>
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
    <div class="grid2"><label>To order<input name="needed" type="number" min="0" value="${it.needed}" inputmode="numeric"></label>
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
$("addBtn").onclick = () => addItem();
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
$("q").addEventListener("input", (e) => { q = e.target.value.trim(); render(); });

// Remember what's open — only when the user opens/closes it, not while a filter forces groups open.
$("tree").addEventListener("toggle", (e) => {
  const d = e.target; if (!(d instanceof HTMLDetailsElement) || tab !== "all" || q) return;
  d.open ? open.add(d.dataset.key) : open.delete(d.dataset.key);
  saveOpen();
}, true);

function setAll(isOpen) {
  if (isOpen) group(items).forEach(({ brand, styles }) => { open.add(bKey(brand)); styles.forEach(s => open.add(mKey(brand, s.style))); });
  else open.clear();
  saveOpen();
  document.querySelectorAll("#tree details").forEach(d => { d.open = isOpen; });
}
function setView(v) {
  view = v;
  try { localStorage.setItem(VIEW_KEY, v); } catch {}
  document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === v)));
  render();
}
document.querySelectorAll("[data-view]").forEach(b => b.onclick = () => setView(b.dataset.view));
document.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
$("brandsBtn").onclick = brandNames;
$("expandAll").onclick = () => setAll(true);
$("collapseAll").onclick = () => setAll(false);

$("tree").addEventListener("click", (e) => {
  const add = e.target.closest(".addhere");
  if (add) { addItem({ brand: add.dataset.brand, style: add.dataset.style }); return; }
  const addCell = e.target.closest("[data-addcell]");
  if (addCell) { const d = addCell.dataset; addItem({ brand: d.brand, style: d.style, color: d.color, size: d.size }); return; }
  const cell = e.target.closest("[data-panel]");
  if (cell) { const it = items.find(i => i.id === Number(cell.dataset.panel)); if (it) itemPanel(it); return; }
  const b = e.target.closest("button[data-act]"); if (!b) return;
  const it = items.find(i => i.id === Number(b.dataset.id)); if (!it) return;
  const act = b.dataset.act;
  if (act === "arrive") arrive(it, Number(b.dataset.lot));
  else ({ pull, order, count, details })[act](it);
});

// Pick up changes made on another computer.
document.addEventListener("visibilitychange", () => { if (!document.hidden && $("scrim").hidden) refresh(); });
setInterval(() => { if (!document.hidden && $("scrim").hidden) refresh(); }, 30000);

api("GET", "/me").then(me => { $("who").textContent = me.name || me.email; $("who").title = me.email; }).catch(() => {});
refresh();

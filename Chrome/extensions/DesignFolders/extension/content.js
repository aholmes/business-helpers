// Big Frog Design Folders: adds a "Design folder" button to CoreBridge estimate and order pages.
// Click: open the linked folder. Not linked yet: pick a likely folder, or create a new one.
// The ▾ next to it shows the current link and lets you change or remove it.
// Nothing is ever written to CoreBridge; links live as marker files in the job folders.
(() => {
  const ROUTE = /^\/sales\/(orders|estimates|invoices)\/(\d+)(?:[/?#]|$)/i;
  let host = null;       // shadow host element
  let ui = null;         // { root, btn, more, panel, toast }
  let routeKey = null;   // "orders/1717" while on a job page
  let job = null;        // last value from BFJob.read()

  const send = (msg) => new Promise((res) => {
    try { chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message || "No reply" })); }
    catch (e) { res({ ok: false, error: "The extension was reloaded. Refresh this page." }); }
  });

  // ---------- route tracking (CoreBridge is a single-page app) ----------
  function tick() {
    const m = location.pathname.match(ROUTE);
    const key = m ? `${m[1].toLowerCase()}/${m[2]}` : null;
    if (key !== routeKey) {
      routeKey = key;
      job = null;
      remove();
      if (key) mount(key);
    } else if (key && host && !host.isConnected) {
      placeHost(); // the page re-rendered and dropped our button
    }
  }
  setInterval(tick, 700);
  tick();

  // ---------- UI ----------
  function remove() { host?.remove(); host = null; ui = null; }

  async function mount(key) {
    host = document.createElement("span");
    host.id = "bf-design-folders";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        .wrap { font: 13px/1.3 system-ui, "Segoe UI", sans-serif; display: inline-flex; position: relative; vertical-align: middle; margin-left: 8px; }
        .wrap.float { position: fixed; right: 18px; bottom: 18px; z-index: 2147483000; margin: 0; }
        button { font: inherit; cursor: pointer; border: 1px solid #1f7a3a; background: #2e8b47; color: #fff; padding: 6px 10px; }
        button:hover { background: #24733a; }
        button:disabled { opacity: .6; cursor: progress; }
        .main { border-radius: 6px 0 0 6px; display: inline-flex; gap: 6px; align-items: center; }
        .lbl { display: inline-flex; gap: 5px; align-items: center; border-left: 1px solid #1a6631; }
        .more { border-radius: 0 6px 6px 0; border-left: 1px solid #1a6631; padding: 6px 7px; }
        .panel { position: absolute; top: calc(100% + 6px); right: 0; width: 440px; max-height: 70vh; overflow: auto;
                 background: #fff; color: #222; border: 1px solid #cfd8d2; border-radius: 8px; box-shadow: 0 8px 28px rgba(0,0,0,.18); padding: 10px 12px; }
        .float .panel { top: auto; bottom: calc(100% + 6px); }
        .panel[hidden], .toast[hidden] { display: none; }
        h4 { margin: 4px 0 6px; font-size: 13px; }
        .muted { color: #667; font-size: 12px; }
        .err { color: #a40000; white-space: pre-wrap; }
        ul { list-style: none; margin: 0 0 8px; padding: 0; }
        li { display: flex; align-items: center; gap: 8px; padding: 5px 4px; border-bottom: 1px solid #eef1ef; }
        li .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .tag { font-size: 11px; padding: 1px 6px; border-radius: 9px; background: #eef3f0; color: #335; white-space: nowrap; }
        .tag.Pending { background: #fff4d6; } .tag.Production { background: #dff3e6; } .tag.Archive { background: #eceef1; }
        li button, .row button { padding: 3px 8px; border-radius: 5px; font-size: 12px; }
        button.ghost { background: #fff; color: #1f7a3a; }
        button.ghost:hover { background: #f1f8f3; }
        .row { display: flex; gap: 6px; align-items: center; margin: 6px 0; }
        input { flex: 1; font: inherit; padding: 4px 6px; border: 1px solid #b9c4bd; border-radius: 5px; }
        .toast { position: absolute; top: calc(100% + 6px); right: 0; background: #1f2d24; color: #fff; padding: 6px 10px; border-radius: 6px; white-space: nowrap; font-size: 12px; }
        .float .toast { top: auto; bottom: calc(100% + 6px); }
        details summary { cursor: pointer; color: #1f7a3a; margin: 4px 0; }
      </style>
      <span class="wrap">
        <button class="main" title="Open this job's design folder">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M10 4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/></svg>
          <span class="label">Design folder</span>
        </button><button class="lbl" title="Print the production label for this job">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 2h12v5H6zM4 8h16a2 2 0 0 1 2 2v6h-4v6H6v-6H2v-6a2 2 0 0 1 2-2zm4 8v4h8v-4z"/></svg>
          <span>Label</span>
        </button><button class="more" title="Change or remove the folder link">▾</button>
        <div class="panel" hidden></div>
        <div class="toast" hidden></div>
      </span>`;
    ui = {
      root, wrap: root.querySelector(".wrap"), btn: root.querySelector(".main"), more: root.querySelector(".more"),
      lbl: root.querySelector(".lbl"),
      panel: root.querySelector(".panel"), toast: root.querySelector(".toast"),
    };
    ui.btn.addEventListener("click", () => onOpen());
    ui.lbl.addEventListener("click", () => onLabel());
    ui.more.addEventListener("click", () => (ui.panel.hidden ? onManage() : hidePanel()));
    document.addEventListener("click", (e) => { if (ui && !e.composedPath().includes(host)) hidePanel(); }, true);
    placeHost();
  }

  function placeHost() {
    if (!host || !ui) return;
    const anchor = window.BFJob?.anchor?.();
    if (anchor) { ui.wrap.classList.remove("float"); anchor.insertAdjacentElement("afterend", host); }
    else { ui.wrap.classList.add("float"); document.body.appendChild(host); }
  }

  function hidePanel() { if (ui) ui.panel.hidden = true; }
  function busy(on) { if (ui) { ui.btn.disabled = on; ui.more.disabled = on; ui.lbl.disabled = on; } }
  function toast(text, ms = 3500) {
    if (!ui) return;
    ui.toast.textContent = text; ui.toast.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => ui && (ui.toast.hidden = true), ms);
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function currentJob() {
    if (job) return job;
    job = await window.BFJob.read(routeKey);
    if (!job) throw new Error("Couldn't read the job number from this page yet. Wait for it to finish loading and try again.");
    return job;
  }

  function showError(msg) {
    ui.panel.innerHTML = `<h4>Design folder</h4><div class="err">${esc(msg)}</div>`;
    ui.panel.hidden = false;
  }

  // ---------- actions ----------
  // Production label: always fetch fresh (the due date may have just changed), then open the
  // label page in a new tab with the details filled in and editable.
  async function onLabel() {
    hidePanel(); busy(true);
    try {
      const r = await window.BFJob.fetchSummary(routeKey);
      const data = { number: r.number, first: r.first, last: r.last, contactName: r.contactName,
                     dueISO: r.dueISO, description: r.description };
      const res = await send({ type: "openLabel", data });
      if (!res.ok) showError(res.error);
    } catch (e) { showError(e.message); }
    finally { busy(false); }
  }

  async function onOpen() {
    hidePanel(); busy(true);
    try {
      const j = await currentJob();
      const r = await send({ cmd: "find", number: j.number, names: j.names, date: j.date });
      if (!r.ok) return showError(r.error);
      if (r.linked.length === 1) return openPath(r.linked[0]);
      if (r.linked.length > 1) return renderLinked(j, r, "This job is linked to more than one folder:");
      renderChooser(j, r);
    } catch (e) { showError(e.message); }
    finally { busy(false); }
  }

  async function onManage() {
    busy(true);
    try {
      const j = await currentJob();
      const r = await send({ cmd: "find", number: j.number, names: j.names, date: j.date, relink: true });
      if (!r.ok) return showError(r.error);
      if (r.linked.length) renderLinked(j, r, `${j.label} is linked to:`, true);
      else renderChooser(j, r);
    } catch (e) { showError(e.message); }
    finally { busy(false); }
  }

  async function openPath(f) {
    const r = await send({ cmd: "open", path: f.path });
    if (!r.ok) return showError(r.error);
    toast(`Opened ${f.folder}${f.sub ? " › " + f.sub : ""} (${f.stage})`);
  }

  async function link(j, f) {
    busy(true);
    try {
      const r = await send({ cmd: "link", number: j.number, path: f.path, label: j.label });
      if (!r.ok) return showError(r.error);
      hidePanel(); toast(`Linked ${j.label} → ${r.folder}${r.sub ? " › " + r.sub : ""}`);
    } finally { busy(false); }
  }

  async function unlink(j, f) {
    busy(true);
    try {
      const r = await send({ cmd: "unlink", number: j.number, path: f.path });
      if (!r.ok) return showError(r.error);
      toast(`Removed the link from ${f.folder}`);
      onManage();
    } finally { busy(false); }
  }

  async function create(j, name) {
    busy(true);
    try {
      const r = await send({ cmd: "create", number: j.number, name, date: j.date, label: j.label });
      if (!r.ok) return showError(r.error);
      hidePanel(); toast(`Created ${r.stage} › ${r.folder}`);
    } finally { busy(false); }
  }

  // ---------- panels ----------
  function folderItem(f, buttons) {
    const li = document.createElement("li");
    const others = (f.linkedJobs || []).filter((n) => n !== job?.number);
    li.innerHTML = `<span class="tag ${esc(f.stage)}">${esc(f.stage)}</span>
      <span class="name" title="${esc(f.path)}">${esc(f.folder)}${f.sub ? " › " + esc(f.sub) : ""}</span>
      ${others.length ? `<span class="tag" title="Already linked to these jobs">#${others.map(esc).join(", #")}</span>` : ""}`;
    for (const [text, fn, ghost] of buttons) {
      const b = document.createElement("button");
      b.textContent = text; if (ghost) b.className = "ghost";
      b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
      li.appendChild(b);
    }
    return li;
  }

  function renderLinked(j, r, heading, withChooser = false) {
    ui.panel.innerHTML = `<h4>${esc(heading)}</h4><ul class="linked"></ul>`;
    const ul = ui.panel.querySelector(".linked");
    for (const f of r.linked) ul.appendChild(folderItem(f, [["Open", () => openPath(f)], ["Unlink", () => unlink(j, f), true]]));
    if (withChooser) appendChooser(j, r, "Link a different folder instead");
    ui.panel.hidden = false;
  }

  function renderChooser(j, r) {
    ui.panel.innerHTML = `<h4>${esc(j.label)} isn't linked to a folder yet</h4>`;
    appendChooser(j, r);
    ui.panel.hidden = false;
  }

  function appendChooser(j, r, heading) {
    const p = ui.panel;
    if (heading) p.insertAdjacentHTML("beforeend", `<h4>${esc(heading)}</h4>`);
    if (r.candidates?.length) {
      p.insertAdjacentHTML("beforeend", `<div class="muted">Folders that look like ${esc(j.names[0] || "this customer")}:</div><ul class="cand"></ul>`);
      const ul = p.querySelector("ul.cand");
      for (const f of r.candidates) ul.appendChild(folderItem(f, [["Link & open", async () => { await link(j, f); openPath(f); }]]));
    } else {
      p.insertAdjacentHTML("beforeend", `<div class="muted">No folder name matches ${esc(j.names.join(" / ") || "this customer")}.</div>`);
    }
    if (r.recent?.length) {
      const d = document.createElement("details");
      d.innerHTML = `<summary>Other recent folders</summary><ul></ul>`;
      for (const f of r.recent) d.querySelector("ul").appendChild(folderItem(f, [["Link & open", async () => { await link(j, f); openPath(f); }, true]]));
      p.appendChild(d);
    }
    const proposed = r.newFolderName || `${j.names[0] || ""} ${j.date || ""}`.trim();
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<input value="${esc(proposed.replace(/ \d{4}-\d{2}-\d{2}$/, ""))}" title="Folder name (the date is added)"><button>Create new folder</button>`;
    const input = row.querySelector("input");
    row.querySelector("button").addEventListener("click", (e) => { e.stopPropagation(); if (input.value.trim()) create(j, input.value.trim()); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) create(j, input.value.trim()); });
    p.insertAdjacentHTML("beforeend", `<h4>Or start a new one in Pending</h4><div class="muted">Adds ${esc(j.date || "today's date")} to the name, with the standard subfolders.</div>`);
    p.appendChild(row);
  }
})();

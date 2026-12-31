// Adds two buttons to CoreBridge order and estimate pages (hideable with the × next to them):
//   "Print"   – label + invoice (orders) or label + estimate (estimates), straight to the printers.
//   "Label…"  – opens the label page to check or edit it first.
// Also answers the background script's "readJob" and shows its status messages.
// CoreBridge is a single-page app, so the route is watched continuously.
(() => {
  "use strict";
  const X = window.BFLabelExtract;
  let host = null;
  let toastTimer = null;

  // Wait (up to ~8 s) for CoreBridge to finish drawing the job before reading it.
  function readWhenReady(timeout = 8000) {
    return new Promise((resolve) => {
      const done = () => { obs.disconnect(); clearTimeout(timer); resolve(X.extract(document, location)); };
      if (X.ready(document)) return resolve(X.extract(document, location));
      const obs = new MutationObserver(() => { if (X.ready(document)) done(); });
      obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      const timer = setTimeout(done, timeout);
    });
  }

  async function readJob() {
    if (!X.ROUTE.test(location.pathname)) {
      return { ok: false, error: "This CoreBridge page isn't an order or estimate. Open one and try again." };
    }
    return { ok: true, data: await readWhenReady() };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg && msg.type === "readJob") { readJob().then(reply); return true; }
    if (msg && msg.type === "toast") { showToast(msg.text, msg.kind); return false; }
    return false;
  });

  // ---------- buttons and status ----------
  const docNoun = () => (/^\/sales\/estimates\//i.test(location.pathname) ? "estimate" : "invoice");

  function mount() {
    if (host) return;
    host = document.createElement("span");
    host.id = "bf-production-label";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        .wrap { position: fixed; right: 18px; bottom: 64px; z-index: 2147483000; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
                font: 600 13px/1.3 system-ui, "Segoe UI", sans-serif; }
        .row { display: flex; gap: 6px; }
        button { display: inline-flex; gap: 6px; align-items: center; cursor: pointer; border: 1px solid #1f7a3a; border-radius: 6px;
                 background: #2e8b47; color: #fff; padding: 8px 12px; box-shadow: 0 2px 8px rgba(0,0,0,.2); font: inherit; }
        button:hover { background: #24733a; }
        button.secondary { background: #fff; color: #1f7a3a; }
        button.secondary:hover { background: #eef7f0; }
        button:disabled { opacity: .6; cursor: progress; }
        .toast { max-width: 360px; padding: 9px 12px; border-radius: 6px; box-shadow: 0 2px 8px rgba(0,0,0,.2); background: #1d2228; color: #fff; font-weight: 500; }
        .toast.ok { background: #1f7a3a; }
        .toast.error { background: #b3261e; }
        .toast[hidden], .row[hidden] { display: none; }
        button.hide { padding: 8px 9px; background: #fff; color: #5c6670; border-color: #b8c0c8; }
        button.hide:hover { background: #f1f3f5; }
      </style>
      <div class="wrap">
        <div class="toast" role="status" hidden></div>
        <div class="row" hidden>
          <button type="button" class="hide" data-act="hide" title="Hide these buttons (bring them back from the extension's toolbar icon: right-click → Show buttons on CoreBridge pages)" aria-label="Hide these buttons">×</button>
          <button type="button" class="secondary" data-act="label" title="Open the label to check or edit it (toolbar icon)">Label…</button>
          <button type="button" data-act="print" title="Print the label and the invoice/estimate (Alt+Shift+P)">
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6 2h12v5H6V2zm-2 7h16a2 2 0 0 1 2 2v6h-4v5H6v-5H2v-6a2 2 0 0 1 2-2zm4 8v3h8v-3H8z"/></svg>
            <span class="lbl">Print</span>
          </button>
        </div>
      </div>`;
    const print = root.querySelector('[data-act="print"]');
    const label = root.querySelector('[data-act="label"]');
    const setNoun = () => { print.querySelector(".lbl").textContent = `Print label + ${docNoun()}`; };
    setNoun();
    host.__setNoun = setNoun;

    // Show or hide the buttons per the saved setting (status messages still show when hidden).
    const row = root.querySelector(".row");
    const applyHidden = (hidden) => { row.hidden = !!hidden; };
    chrome.storage.sync.get({ hideButtons: false }).then((s) => applyHidden(s.hideButtons), () => applyHidden(false));
    host.__applyHidden = applyHidden;
    root.querySelector('[data-act="hide"]').addEventListener("click", () => {
      chrome.storage.sync.set({ hideButtons: true }).catch(() => {});
      showToast("Buttons hidden. To bring them back, right-click the extension's toolbar icon → Show buttons on CoreBridge pages. Alt+Shift+P and Alt+Shift+L still work.", "ok");
    });

    print.addEventListener("click", async () => {
      print.disabled = true;
      try {
        await chrome.runtime.sendMessage({ type: "printBoth" });
      } catch {
        showToast("The label extension was updated. Refresh this page (F5) and try again.", "error");
      } finally {
        print.disabled = false;
      }
    });
    label.addEventListener("click", async () => {
      label.disabled = true;
      try {
        await chrome.runtime.sendMessage({ type: "openLabel" });
      } catch {
        showToast("The label extension was updated. Refresh this page (F5) and try again.", "error");
      } finally {
        label.disabled = false;
      }
    });
    document.body.appendChild(host);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "sync" && changes.hideButtons && host && host.__applyHidden) host.__applyHidden(changes.hideButtons.newValue);
  });

  function showToast(text, kind) {
    if (!host) mount();
    const t = host.shadowRoot.querySelector(".toast");
    t.textContent = String(text || "");
    t.className = "toast " + (kind || "");
    t.hidden = !text;
    clearTimeout(toastTimer);
    if (kind !== "busy") toastTimer = setTimeout(() => { t.hidden = true; }, kind === "error" ? 15000 : 6000);
  }

  function unmount() { host?.remove(); host = null; }

  function tick() {
    if (X.ROUTE.test(location.pathname)) {
      if (!host || !host.isConnected) { host = null; mount(); }
      else host.__setNoun && host.__setNoun();
    } else unmount();
  }
  setInterval(tick, 700);
  tick();
})();

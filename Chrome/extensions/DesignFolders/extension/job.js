// Reads the current CoreBridge job for the Design Folders button and the production label.
// Data comes from the Windows helper ("job" command), which runs cb_job.py with the store's
// KeePass vault: read-only Developer API calls, no keys in the browser.
(() => {
  const KIND = { orders: "order", estimates: "estimate", invoices: "invoice" };

  const send = (msg) => new Promise((res) => {
    try { chrome.runtime.sendMessage(msg, (r) => res(r || { ok: false, error: chrome.runtime.lastError?.message || "No reply" })); }
    catch { res({ ok: false, error: "The extension was reloaded. Refresh this page." }); }
  });

  const pad = (n) => String(n).padStart(2, "0");
  // ISO instant -> local yyyy-MM-dd (this PC is in the store's time zone)
  function localDate(iso) {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : null;
  }

  // routeKey "orders/2021" -> raw summary from CoreBridge (throws with a readable message)
  async function fetchSummary(routeKey) {
    const [section, id] = String(routeKey || "").split("/");
    const kind = KIND[section];
    if (!kind || !/^\d+$/.test(id || "")) throw new Error("This isn't an order or estimate page.");
    const r = await send({ cmd: "job", kind, id: Number(id) });
    if (!r.ok) throw new Error(r.error || "CoreBridge lookup failed.");
    return r;
  }

  window.BFJob = {
    fetchSummary,

    // {number, label, names[], date} for the design-folder commands
    async read(routeKey) {
      const r = await fetchSummary(routeKey);
      const person = r.first && r.last ? `${r.last}, ${r.first}` : (r.contactName || "");
      const names = [];
      if (r.company && !r.companyIsAdHoc) names.push(r.company);
      if (person) names.push(person);
      if (r.company && r.companyIsAdHoc && !names.includes(r.company)) names.push(r.company);
      return { number: r.number, label: r.number, names, date: localDate(r.createdISO), raw: r };
    },

    // Where to put the button. Until the CoreBridge page layout is mapped, the button floats
    // in the bottom-right corner (null here).
    anchor() { return null; },
  };
})();

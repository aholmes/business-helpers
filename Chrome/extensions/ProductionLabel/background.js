// Big Frog Production Label: background script.
//
// Two jobs:
//  1. "Print": label + invoice (orders) or label + estimate (estimates), no print dialogs.
//     Reads the job from the open CoreBridge page, opens CoreBridge's own document preview in a
//     background tab to get the invoice/estimate PDF, closes that tab, and hands both to the
//     Big Frog Print helper on this PC, which prints the label to the label printer and the
//     document to the office printer.
//  2. "Label…": opens the label page to check or edit the label and print it (by itself or
//     with the document).
//
// Nothing is written to CoreBridge, and no CoreBridge login token is read.

const LABEL = chrome.runtime.getURL("label/label.html");
const HOST = "com.bigfrog.printhelper";
const PREVIEW_TIMEOUT_MS = 45000;

// CoreBridge document templates (Documents menu → Invoice → "BF Invoice", Estimate → "BF Estimate").
const DOCS = {
  order: { reportType: 3, sourceKind: "order", documentId: 1034, noun: "invoice" },
  estimate: { reportType: 1, sourceKind: "estimate", documentId: 1032, noun: "estimate" },
};
const ROUTE = /^https:\/\/evo\.corebridge\.net\/sales\/(orders|estimates|invoices)\/(\d+)(?:[/?#]|$)/i;

// ---------- helpers ----------

function jobFromUrl(url) {
  const m = String(url || "").match(ROUTE);
  if (!m) return null;
  const kind = m[1].toLowerCase() === "estimates" ? "estimate" : "order";
  return { kind, id: Number(m[2]), noun: DOCS[kind].noun };
}

function openLabel(data, opener) {
  const url = LABEL + "#" + encodeURIComponent(JSON.stringify(data || {}));
  return chrome.tabs.create({ url, index: opener ? opener.index + 1 : undefined, openerTabId: opener ? opener.id : undefined });
}

async function readJob(tab) {
  try {
    const r = await chrome.tabs.sendMessage(tab.id, { type: "readJob" });
    if (r && r.ok) return r.data;
    throw new Error(r && r.error ? r.error : "Couldn't read this page.");
  } catch (e) {
    if (/Receiving end does not exist|Could not establish connection/i.test(String(e && e.message))) {
      throw new Error("This CoreBridge tab was open before the extension was installed or updated. Refresh it (F5) and try again.");
    }
    throw e;
  }
}

// What a label can't be printed without. Estimates have no due date in CoreBridge, so theirs may be blank.
function missingForLabel(data, job) {
  const miss = [];
  if (!data.number) miss.push("job number");
  if (!data.contactName) miss.push("customer name");
  if (!data.description) miss.push("project name");
  if (job.kind === "order" && !/^\d{2}\/\d{2}\/\d{4}$/.test(data.due || "")) miss.push("due date");
  return miss;
}

// Opens CoreBridge's document preview in a background tab and waits for the PDF that CoreBridge
// sends that page (captured by docgrab-main.js / docgrab.js), then closes the tab.
const pendingDocs = new Map(); // tabId -> {resolve, reject, timer}
async function fetchDocumentPdf(job, opener) {
  const d = DOCS[job.kind];
  const url = `https://evo.corebridge.net/document-preview?documentReportType=${d.reportType}&sourceKind=${d.sourceKind}` +
    `&sourceId=${job.id}&documentId=${d.documentId}&bfprint=1`;
  const tab = await chrome.tabs.create({ url, active: false, index: opener ? opener.index + 1 : undefined, openerTabId: opener ? opener.id : undefined });
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingDocs.delete(tab.id);
        reject(new Error(`CoreBridge didn't produce the ${d.noun} PDF within ${PREVIEW_TIMEOUT_MS / 1000} seconds.`));
      }, PREVIEW_TIMEOUT_MS);
      pendingDocs.set(tab.id, { resolve, reject, timer });
    });
  } finally {
    pendingDocs.delete(tab.id);
    chrome.tabs.remove(tab.id).catch(() => {});
  }
}

chrome.tabs.onRemoved.addListener((tabId) => {
  const p = pendingDocs.get(tabId);
  if (p) { clearTimeout(p.timer); pendingDocs.delete(tabId); p.reject(new Error("The document preview tab was closed before the PDF arrived.")); }
});

function sendToHelper(msg) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendNativeMessage(HOST, msg, (reply) => {
      const err = chrome.runtime.lastError;
      if (err) {
        const m = String(err.message || err);
        reject(new Error(/not found|forbidden|Specified native messaging host/i.test(m)
          ? "The Big Frog Print helper isn't installed on this PC (run Install-PrintHelper.cmd)."
          : "The Big Frog Print helper didn't answer: " + m));
        return;
      }
      if (!reply) return reject(new Error("The Big Frog Print helper sent no reply."));
      if (!reply.ok) return reject(new Error(reply.error || "The Big Frog Print helper reported an error."));
      resolve(reply);
    });
  });
}

// label: the data the label page reads (from extract.js), optionally with `fields` (edited text).
async function printBoth(job, label, opener) {
  const doc = await fetchDocumentPdf(job, opener);
  return sendToHelper({
    cmd: "print",
    job: { kind: job.kind, id: job.id, number: label.number || "" },
    label,
    document: { kind: job.noun, pdf: doc.pdf },
  });
}

// Shows a short message on the CoreBridge page (content.js draws it).
function toast(tab, text, kind) {
  if (tab && tab.id != null) chrome.tabs.sendMessage(tab.id, { type: "toast", text, kind }).catch(() => {});
}

// ---------- the one-press path ----------

async function printFromTab(tab) {
  const job = jobFromUrl(tab && tab.url);
  if (!job) {
    toast(tab, "Open a CoreBridge order or estimate first.", "error");
    return { ok: false };
  }
  let data;
  try {
    data = await readJob(tab);
  } catch (e) {
    toast(tab, e.message, "error");
    return { ok: false, error: e.message };
  }
  const miss = missingForLabel(data, job);
  if (miss.length) {
    // Don't print a label with holes in it: open the label page to fill them in.
    data.warnings = [`Fill in the ${miss.join(", ")}, then press "Print label + ${job.noun}".`].concat(data.warnings || []);
    data.job = job;
    await openLabel(data, tab);
    return { ok: false, opened: "label" };
  }
  toast(tab, `Printing the label and ${job.noun} for ${data.number}…`, "busy");
  try {
    const r = await printBoth(job, { ...data, job }, tab);
    toast(tab, `Printed: label → ${r.label.printer}; ${job.noun} → ${r.document.printer}.`, "ok");
    return { ok: true };
  } catch (e) {
    toast(tab, e.message, "error");
    return { ok: false, error: e.message };
  }
}

async function labelPageFromTab(tab) {
  const job = jobFromUrl(tab && tab.url);
  if (!tab || !/^https:\/\/evo\.corebridge\.net\//.test(tab.url || "")) {
    return openLabel({ warnings: ["Open a CoreBridge order or estimate first, or fill the label in by hand."] }, tab);
  }
  try {
    const data = await readJob(tab);
    if (job) data.job = job;
    return openLabel(data, tab);
  } catch (e) {
    return openLabel({ warnings: [e.message] }, tab);
  }
}

// ---------- show/hide the on-page buttons (toolbar icon → right-click) ----------

const MENU_ID = "show-buttons";
async function syncMenu() {
  const { hideButtons } = await chrome.storage.sync.get({ hideButtons: false });
  chrome.contextMenus.update(MENU_ID, { checked: !hideButtons }).catch(() => {});
}
chrome.runtime.onInstalled.addListener(async () => {
  const { hideButtons } = await chrome.storage.sync.get({ hideButtons: false });
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, type: "checkbox", title: "Show buttons on CoreBridge pages", checked: !hideButtons, contexts: ["action"] });
  });
});
chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === MENU_ID) chrome.storage.sync.set({ hideButtons: !info.checked });
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.hideButtons) syncMenu();
});

// ---------- entry points ----------

chrome.action.onClicked.addListener((tab) => { labelPageFromTab(tab); });

chrome.commands.onCommand.addListener(async (cmd) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (cmd === "print-both") printFromTab(tab);
  else if (cmd === "open-label") labelPageFromTab(tab);
});

const FROM_EVO = (sender) => !!(sender.url && sender.url.startsWith("https://evo.corebridge.net/"));
const FROM_LABEL_PAGE = (sender) => !!(sender.url && sender.url.startsWith(LABEL));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.type !== "string") return false;

  // The captured PDF, from a preview tab this script opened.
  if (msg.type === "docPdf" && FROM_EVO(sender) && sender.tab) {
    const p = pendingDocs.get(sender.tab.id);
    if (p) { clearTimeout(p.timer); p.resolve({ pdf: msg.pdf, bytes: msg.bytes }); }
    return false;
  }

  // Buttons on the CoreBridge page.
  if (msg.type === "printBoth" && FROM_EVO(sender) && sender.tab) {
    printFromTab(sender.tab).then(reply, (e) => reply({ ok: false, error: e.message }));
    return true;
  }
  if (msg.type === "openLabel" && FROM_EVO(sender) && sender.tab) {
    labelPageFromTab(sender.tab).then(() => reply({ ok: true }), (e) => reply({ ok: false, error: e.message }));
    return true;
  }

  // The label page's "Print label + invoice" button, with the label as edited there.
  if (msg.type === "printBothFromLabel" && FROM_LABEL_PAGE(sender)) {
    const job = msg.job && DOCS[msg.job.kind] && Number.isInteger(msg.job.id) ? { kind: msg.job.kind, id: msg.job.id, noun: DOCS[msg.job.kind].noun } : null;
    if (!job) { reply({ ok: false, error: "This label isn't tied to a CoreBridge order or estimate, so there's no document to print." }); return false; }
    printBoth(job, msg.label || {}, sender.tab).then(
      (r) => reply({ ok: true, label: r.label, document: r.document }),
      (e) => reply({ ok: false, error: e.message }));
    return true;
  }
  return false;
});

// Relays requests from the CoreBridge page to the Windows helper (Native Messaging host).
const HOST = "com.bigfrogwestla.designfolders";

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.url || !sender.url.startsWith("https://evo.corebridge.net/")) return false;
  if (msg && msg.type === "openLabel") {
    const url = chrome.runtime.getURL("label/label.html") + "#" + encodeURIComponent(JSON.stringify(msg.data || {}));
    chrome.tabs.create({ url, index: sender.tab ? sender.tab.index + 1 : undefined })
      .then(() => reply({ ok: true }), (e) => reply({ ok: false, error: "Couldn't open the label: " + e.message }));
    return true;
  }
  chrome.runtime.sendNativeMessage(HOST, msg, (res) => {
    const err = chrome.runtime.lastError;
    if (err) {
      const missing = /not found|forbidden|exited|native messaging host/i.test(err.message || "");
      reply({
        ok: false,
        error: missing
          ? "The Design Folders helper isn't installed on this computer (run Install.cmd), or it was installed for a different extension ID."
          : "Helper error: " + err.message,
      });
    } else {
      reply(res || { ok: false, error: "The helper sent no reply." });
    }
  });
  return true; // reply asynchronously
});

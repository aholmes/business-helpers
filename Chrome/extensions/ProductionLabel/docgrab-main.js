// Runs in CoreBridge's own page context on document-preview pages, before CoreBridge's code.
// It watches the page's own requests and, when CoreBridge's server returns the document as a
// PDF, hands a copy of those bytes to docgrab.js (the extension side) with window.postMessage.
//
// Nothing is sent anywhere, no request is made or changed, and no login token is read:
// it only copies a response the page already asked for.
(() => {
  "use strict";
  const isPdf = (url, type) => /\/preview-pdf(?:[/?#]|$)/i.test(url) || /application\/pdf/i.test(type || "");
  const post = (buf, url) => { try { window.postMessage({ __bfDocPdf: true, url: String(url), bytes: buf }, location.origin, [buf]); } catch {} };

  const open = XMLHttpRequest.prototype.open;
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__bfUrl = String(url);
    return open.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("load", async () => {
      try {
        if (this.status < 200 || this.status >= 300) return;
        if (!isPdf(this.__bfUrl || "", this.getResponseHeader("content-type"))) return;
        const r = this.response;
        if (r instanceof Blob) post(await r.arrayBuffer(), this.__bfUrl);
        else if (r instanceof ArrayBuffer) post(r.slice(0), this.__bfUrl);
      } catch {}
    });
    return send.apply(this, arguments);
  };

  const origFetch = window.fetch;
  window.fetch = async function (input, init) {
    const res = await origFetch.apply(this, arguments);
    try {
      const url = String((input && input.url) || input);
      if (res.ok && isPdf(url, res.headers.get("content-type"))) res.clone().arrayBuffer().then((b) => post(b, url), () => {});
    } catch {}
    return res;
  };
})();

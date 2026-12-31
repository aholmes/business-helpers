// Extension side of the document capture (see docgrab-main.js). Only on preview pages that this
// extension opened for printing (their address carries bfprint=1) does it pass the PDF on to
// the background script. Previews you open yourself are left alone.
(() => {
  "use strict";
  // Read the marker now, at document start: CoreBridge's router may tidy the address later.
  const forPrint = /[?&]bfprint=1(?:&|$)/.test(location.search);
  if (!forPrint) return;
  let sent = false;

  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  window.addEventListener("message", (e) => {
    if (sent || e.source !== window || !e.data || e.data.__bfDocPdf !== true) return;
    const buf = e.data.bytes;
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < 100) return;
    const head = String.fromCharCode(...new Uint8Array(buf, 0, 5));
    if (head !== "%PDF-") return;
    sent = true;
    chrome.runtime.sendMessage({ type: "docPdf", pdf: toBase64(buf), bytes: buf.byteLength }).catch(() => {});
  });
})();

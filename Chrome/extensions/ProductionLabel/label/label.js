// Production label page. Data arrives in the URL hash as JSON (read from the CoreBridge page by extract.js):
//   { number: "ORD-1382", first, last, contactName, due: "mm/dd/yyyy", description, warnings: [] }
// Every field is editable before printing; edits re-fit live.
(() => {
  "use strict";
  const F = window.LabelFit;
  const $ = (id) => document.getElementById(id);

  // Geometry from PRODUCTION LABEL.ai, in points, origin top-left.
  const NAME = { x: 17.578, right: 279, centerY: 25.85, maxSize: 29.92 };
  const DUE = { right: 282, left: 9.5, centerY: 96.9, maxSize: 48 };
  // Project text may use up to 3 lines but must stay inside the box above the "#" (cap top 301.75 to ~357).
  const PROJECT = { capTop: 301.75, bottom: 349.6, maxWidth: 192, maxHeight: 55, maxSize: 30, preferMinSize: 18, minSize: 12, maxLines: 3, lineGap: 0.867, capHeight: 0.727 };
  const NUMBER = { x: 29.153, right: 203, baseline: 414.77, maxSize: 71 };
  const CAP = 0.727; // cap height / em (Swiss 721 Heavy ≈ Inter Black)

  const ctx = document.createElement("canvas").getContext("2d");
  const measure = (text, size) => { ctx.font = `900 ${size}px LabelFont`; return ctx.measureText(text).width; };

  let loadNote = "";
  let source = {};
  try { source = JSON.parse(decodeURIComponent(location.hash.slice(1)) || "{}"); } catch { source = {}; }

  // "Last, First"; if that would print smaller than 22pt, use "Last, F." instead.
  function shortName() {
    const full = F.personName(source.first, source.last, source.contactName);
    const first = String(source.first || "").trim(), last = String(source.last || "").trim();
    if (!first || !last) return full;
    return F.fitLine(full, NAME.maxSize, NAME.right - NAME.x, measure) >= 22 ? full : `${last}, ${first[0]}.`;
  }

  function defaults() {
    const d = F.fitProject(source.description || "", PROJECT, measure);
    return {
      name: shortName(),
      due: source.due || F.dueDate(source.dueISO),
      project: d.text,
      number: F.jobDigits(source.number),
      projectFit: d,
    };
  }

  function setText(el, text, size, x, y) {
    el.textContent = text;
    el.setAttribute("font-size", size);
    el.setAttribute("x", x);
    el.setAttribute("y", y);
  }

  function render() {
    // Customer: one line, shrink to fit, centered in its box.
    const name = $("f-name").value.trim();
    let s = F.fitLine(name, NAME.maxSize, NAME.right - NAME.x, measure);
    setText($("t-name"), name, s, NAME.x, NAME.centerY + (CAP * s) / 2);

    // Due date: one line, centered.
    const due = $("f-due").value.trim();
    s = F.fitLine(due, DUE.maxSize, DUE.right - DUE.left, measure);
    setText($("t-due"), due, s, (DUE.left + DUE.right) / 2, DUE.centerY + (CAP * s) / 2);

    // Project: up to two lines. Typed text is shown as typed (uppercased) but still sized to fit.
    const proj = F.clean($("f-project").value);
    const fit = F.bestSize(proj, PROJECT, measure) || F.fitProject(proj, PROJECT, measure);
    const t = $("t-project");
    t.replaceChildren();
    t.setAttribute("font-size", fit.size);
    const lh = PROJECT.lineGap * fit.size;
    const block = CAP * fit.size + lh * (fit.lines.length - 1);
    const top = fit.lines.length === 1 ? (PROJECT.capTop + PROJECT.bottom) / 2 - (CAP * fit.size) / 2 : PROJECT.capTop + Math.max(0, (PROJECT.bottom - PROJECT.capTop - block) / 2);
    fit.lines.forEach((line, i) => {
      const span = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      span.setAttribute("x", 11.691);
      span.setAttribute("y", top + CAP * fit.size + i * lh);
      span.textContent = line;
      t.appendChild(span);
    });
    $("project-note").textContent = fit.truncated ? "Cut to fit the label: " + fit.lines.join(" ") : loadNote;

    // Number.
    const num = $("f-number").value.trim();
    s = F.fitLine(num, NUMBER.maxSize, NUMBER.right - NUMBER.x, measure);
    setText($("t-number"), num, s, NUMBER.x, NUMBER.baseline);
  }

  function load() {
    const d = defaults();
    // Text already checked or edited on the label page (sent back to us by the print helper).
    const f = source.fields || {};
    $("f-name").value = f.name ?? d.name;
    $("f-due").value = f.due ?? d.due;
    $("f-project").value = f.project ?? d.project;
    $("f-number").value = f.number ?? d.number;
    const desc = (source.description || "").trim();
    $("source").textContent = [source.number, desc && `“${desc}”`].filter(Boolean).join(" · ") || "No CoreBridge data; fill in the fields.";
    if (source.number) document.title = "Label " + source.number;
    loadNote = d.projectFit.shortened ? "Shortened from the description." : "";
    const warn = [].concat(source.warnings || [], source.error ? [source.error] : []);
    $("error").replaceChildren(...warn.map((w) => Object.assign(document.createElement("li"), { textContent: w })));
    $("error").hidden = !warn.length;
    render();
  }

  const FIELDS = ["f-name", "f-due", "f-project", "f-number"];
  function markEmpty() { for (const id of FIELDS) $(id).classList.toggle("missing", !$(id).value.trim()); }
  const DUE_OK = /^\d{2}\/\d{2}\/\d{4}$/;
  function printLabel() {
    markEmpty();
    const empty = FIELDS.filter((id) => !$(id).value.trim()).map((id) => $(id).closest("label").firstChild.textContent.trim());
    const due = $("f-due").value.trim();
    if (empty.length && !confirm("These are blank on the label: " + empty.join(", ") + ".\n\nPrint anyway?")) return;
    if (due && !DUE_OK.test(due) && !confirm("The due date isn't mm/dd/yyyy (" + due + ").\n\nPrint anyway?")) return;
    window.print();
  }
  // "Print label + invoice/estimate": only when opened by the extension from a CoreBridge job.
  const job = source.job && /^(order|estimate)$/.test(source.job.kind) ? source.job : null;
  const canSend = !!(job && window.chrome && chrome.runtime && chrome.runtime.sendMessage);
  function status(text, kind) {
    const s = $("status");
    s.textContent = text || "";
    s.className = "status " + (kind || "");
    s.hidden = !text;
  }
  async function printBoth() {
    markEmpty();
    const empty = FIELDS.filter((id) => !$(id).value.trim()).map((id) => $(id).closest("label").firstChild.textContent.trim());
    const due = $("f-due").value.trim();
    if (empty.length && !confirm("These are blank on the label: " + empty.join(", ") + ".\n\nPrint anyway?")) return;
    if (due && !DUE_OK.test(due) && !confirm("The due date isn't mm/dd/yyyy (" + due + ").\n\nPrint anyway?")) return;
    const btn = $("print-both");
    btn.disabled = true;
    status(`Printing the label and ${job.noun || "document"}…`, "busy");
    try {
      const fields = { name: $("f-name").value.trim(), due, project: $("f-project").value.trim(), number: $("f-number").value.trim() };
      const r = await chrome.runtime.sendMessage({ type: "printBothFromLabel", job, label: { ...source, warnings: [], fields } });
      if (r && r.ok) status(`Printed: label → ${r.label.printer}; ${job.noun} → ${r.document.printer}.`, "ok");
      else status((r && r.error) || "Printing failed.", "error");
    } catch (e) {
      status("Printing failed: " + (e && e.message ? e.message : e), "error");
    } finally {
      btn.disabled = false;
    }
  }
  if (canSend) {
    const b = $("print-both");
    b.textContent = `Print label + ${job.noun || "document"}`;
    b.hidden = false;
    b.addEventListener("click", printBoth);
    $("print").classList.add("secondary");
  }

  for (const id of FIELDS) $(id).addEventListener("input", () => { markEmpty(); render(); });
  $("f-project").addEventListener("input", () => { loadNote = ""; render(); });
  $("reset").addEventListener("click", () => { load(); markEmpty(); });
  $("print").addEventListener("click", printLabel);
  document.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); printLabel(); } });

  document.fonts.load("900 30px LabelFont").finally(() => {
    load();
    markEmpty();
    document.documentElement.dataset.ready = "1"; // the print helper waits for this
    if (source.headless) return;
    $("f-name").focus();
    if (source.autoprint) setTimeout(printLabel, 100);
  });
})();

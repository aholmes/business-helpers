// Production label page. Data arrives in the URL hash as JSON:
//   { number: "ORD-1382", first, last, contactName, dueISO, description }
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
      due: F.dueDate(source.dueISO),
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
    $("f-name").value = d.name;
    $("f-due").value = d.due;
    $("f-project").value = d.project;
    $("f-number").value = d.number;
    const desc = (source.description || "").trim();
    $("source").textContent = [source.number, desc && `“${desc}”`].filter(Boolean).join(" · ") || "No CoreBridge data; fill in the fields.";
    loadNote = d.projectFit.shortened ? "Shortened from the description." : "";
    if (source.error) { $("error").textContent = source.error; $("error").hidden = false; }
    render();
  }

  for (const id of ["f-name", "f-due", "f-project", "f-number"]) $(id).addEventListener("input", render);
  $("f-project").addEventListener("input", () => { loadNote = ""; render(); });
  $("reset").addEventListener("click", load);
  $("print").addEventListener("click", () => window.print());

  document.fonts.load("900 30px LabelFont").finally(() => {
    load();
    if (source.autoprint) setTimeout(() => window.print(), 100);
  });
})();

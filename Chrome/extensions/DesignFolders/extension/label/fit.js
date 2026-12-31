// Text fitting and shortening for the production label.
// Pure functions; works in the browser (window.LabelFit) and in Node (module.exports) for tests.
// measure(text, sizePt) must return the rendered width of `text` in points.
(function (root) {
  "use strict";

  // Applied only when the full description doesn't fit; order matters (longest phrases first).
  const ABBREV = [
    [/\bT[\s-]?SHIRTS?\b/g, "TEES"],
    [/\bLONG[\s-]SLEEVES?\b/g, "LS"],
    [/\bSHORT[\s-]SLEEVES?\b/g, "SS"],
    [/\bSWEATSHIRTS?\b/g, "SWEATS"],
    [/\bHOODIES?\b|\bHOODED SWEATSHIRTS?\b/g, "HOODIES"],
    [/\bEMBROIDER(?:Y|ED)\b/g, "EMB"],
    [/\bSCREEN[\s-]?PRINT(?:ED|ING)?\b/g, "SP"],
    [/\bPRINTED\b/g, "PRINT"],
    [/\bAND\b/g, "&"],
    [/\bCOMPANY\b/g, "CO"],
    [/\bCORPORATION\b/g, "CORP"],
    [/\bASSOCIATION\b/g, "ASSN"],
    [/\bDEPARTMENT\b/g, "DEPT"],
    [/\bINTERNATIONAL\b/g, "INTL"],
    [/\bUNIVERSITY\b/g, "UNIV"],
    [/\bSCHOOL\b/g, "SCH"],
    [/\bTOURNAMENT\b/g, "TOURNEY"],
    [/\bANNIVERSARY\b/g, "ANNIV"],
    [/\bBIRTHDAY\b/g, "BDAY"],
  ];
  const FILLER = new Set(["THE", "A", "AN", "OF", "FOR", "WITH", "ON", "IN", "TO", "CUSTOM", "ORDER", "NEW", "REORDER"]);

  function clean(s) {
    return String(s || "")
      .replace(/\([^)]*\)|\[[^\]]*\]/g, " ") // parentheticals are usually notes
      .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
      .replace(/\s+/g, " ")
      .trim()
      .toUpperCase();
  }

  function abbreviate(s) {
    let out = s;
    for (const [re, rep] of ABBREV) out = out.replace(re, rep);
    return out.replace(/\s+/g, " ").trim();
  }

  function dropFiller(s) {
    const words = s.split(" ");
    const kept = words.filter((w, i) => i === 0 || !FILLER.has(w.replace(/[^A-Z]/g, "")));
    return kept.join(" ");
  }

  // Greedy word wrap into at most maxLines lines of maxWidth at size; null if it doesn't fit.
  function wrap(text, size, maxWidth, maxLines, measure) {
    const words = text.split(" ").filter(Boolean);
    const lines = [];
    let cur = "";
    for (const w of words) {
      if (measure(w, size) > maxWidth) return null; // a single word too wide
      const next = cur ? cur + " " + w : w;
      if (measure(next, size) <= maxWidth) cur = next;
      else {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines) return null;
      }
    }
    if (cur) lines.push(cur);
    return lines.length <= maxLines ? lines : null;
  }

  // Height of a block of n lines at size s: cap height of the first line plus line gaps.
  function blockHeight(n, s, box) {
    return (box.capHeight ?? 0.727) * s + (box.lineGap ?? 1.2) * s * (n - 1);
  }

  // Largest size (step 0.5pt) in [min, max] at which `text` wraps into maxLines
  // and (if box.maxHeight is set) the block fits vertically.
  function bestSize(text, box, measure) {
    for (let s = box.maxSize; s >= box.minSize; s -= 0.5) {
      const lines = wrap(text, s, box.maxWidth, box.maxLines, measure);
      if (lines && (!box.maxHeight || blockHeight(lines.length, s, box) <= box.maxHeight)) return { size: s, lines };
    }
    return null;
  }

  // Fit a project description into the box, shortening only as much as needed.
  // Returns { text, lines, size, shortened, truncated }.
  function fitProject(description, box, measure) {
    const full = clean(description);
    if (!full) return { text: "", lines: [], size: box.maxSize, shortened: false, truncated: false };
    const prefer = Math.max(box.minSize, box.preferMinSize ?? box.minSize);
    const candidates = [full, abbreviate(full), dropFiller(abbreviate(full))]
      .filter((t, i, a) => t && a.indexOf(t) === i);

    // 1) The least-shortened text that fits at a comfortable size.
    for (const t of candidates) {
      const r = bestSize(t, { ...box, minSize: prefer }, measure);
      if (r) return { text: t, ...r, shortened: t !== full, truncated: false };
    }
    // 2) Allow smaller text down to the hard minimum.
    for (const t of candidates) {
      const r = bestSize(t, box, measure);
      if (r) return { text: t, ...r, shortened: t !== full, truncated: false };
    }
    // 3) Drop words from the end until it fits at the minimum size.
    const words = candidates[candidates.length - 1].split(" ");
    while (words.length > 1) {
      words.pop();
      const t = words.join(" ");
      const r = bestSize(t, box, measure);
      if (r) return { text: t, ...r, shortened: true, truncated: true };
    }
    // 4) One very long word: cut characters.
    let w = words[0] || "";
    while (w.length > 1 && measure(w, box.minSize) > box.maxWidth) w = w.slice(0, -1);
    return { text: w, lines: [w], size: box.minSize, shortened: true, truncated: true };
  }

  // Single-line fit: largest size <= maxSize whose width <= maxWidth.
  function fitLine(text, maxSize, maxWidth, measure, minSize = 6) {
    let s = maxSize;
    const w = measure(text, s);
    if (w > maxWidth) s = Math.max(minSize, Math.floor((s * maxWidth / w) * 2) / 2);
    while (s > minSize && measure(text, s) > maxWidth) s -= 0.5;
    return s;
  }

  // "Last, First"; falls back to whatever name is available.
  function personName(first, last, fallback) {
    first = String(first || "").trim();
    last = String(last || "").trim();
    if (first && last) return `${last}, ${first}`;
    return last || first || String(fallback || "").trim();
  }

  // ISO instant (UTC) -> "mm/dd/yyyy" in the store's time zone.
  function dueDate(iso, timeZone = "America/Los_Angeles") {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const p = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
    const g = (t) => p.find((x) => x.type === t).value;
    return `${g("month")}/${g("day")}/${g("year")}`;
  }

  // "ORD-1382" / "EST-1364" / "INV-1385" / "1382" -> "1382"
  function jobDigits(n) {
    const m = String(n || "").match(/(\d+)/);
    return m ? m[1] : "";
  }

  const api = { blockHeight, clean, abbreviate, dropFiller, wrap, bestSize, fitProject, fitLine, personName, dueDate, jobDigits };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LabelFit = api;
})(typeof self !== "undefined" ? self : this);

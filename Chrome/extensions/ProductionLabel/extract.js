// Reads the production-label fields from an open CoreBridge (Evo) estimate or order page.
// Pure DOM reading: nothing is sent anywhere and nothing is written to CoreBridge.
//
// Each field is found by more than one route, so a small CoreBridge layout change shouldn't
// break it. Anything that can't be found comes back empty with a warning, and the label page
// asks for it before printing.
(function (root) {
  "use strict";

  const ROUTE = /^\/sales\/(orders|estimates|invoices)\/(\d+)(?:[/?#]|$)/i;
  const NUMBER = /\b(ORD|EST|INV)-(\d{3,})\b/;
  const DATE = /\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/;
  const DUE_LABEL = /^(order|production)\s+due$/i;

  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();

  // Visible leaf texts under an element, in document order. Repeats are kept: a personal
  // customer shows the same name as both company and contact.
  function leafTexts(el) {
    const out = [];
    if (!el) return out;
    const walker = el.ownerDocument.createTreeWalker(el, 4 /* SHOW_TEXT */);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = norm(n.nodeValue);
      if (!t) continue;
      const p = n.parentElement;
      if (p && /^(script|style|template)$/i.test(p.tagName)) continue;
      out.push(t);
    }
    return out;
  }

  function findNumber(doc) {
    const fromTitle = norm(doc.title).match(NUMBER);
    if (fromTitle) return { value: `${fromTitle[1]}-${fromTitle[2]}`, how: "page title" };
    for (const sel of ["h1", "h2", "[class*=breadcrumb]", "header", "main"]) {
      for (const el of doc.querySelectorAll(sel)) {
        const m = norm(el.textContent).match(NUMBER);
        if (m) return { value: `${m[1]}-${m[2]}`, how: sel };
      }
    }
    return { value: "", how: "" };
  }

  // The customer card: company, contact, description, then "Salesperson: …".
  function customerCard(doc) {
    const byTour = doc.querySelector('[data-tour-id*="customer" i]');
    if (byTour) return { el: byTour, how: "customer card" };
    const companyLink = doc.querySelector('main a[href*="/sales/companies/"], a[href*="/companies/"]');
    if (companyLink) {
      // Walk up until the block also holds the description (at least 3 texts).
      let el = companyLink.parentElement;
      while (el && el.tagName !== "MAIN" && leafTexts(el).length < 3) el = el.parentElement;
      if (el && el.tagName !== "MAIN") return { el, how: "company link" };
    }
    return { el: null, how: "" };
  }

  function readCustomer(doc) {
    const { el, how } = customerCard(doc);
    const res = { company: "", contactName: "", description: "", how };
    if (!el) return res;
    const companyLink = el.querySelector('a[href*="/companies/"]');
    const company = companyLink ? norm(companyLink.textContent) : "";
    const contactLink = el.querySelector('a[href*="/contacts/"]');
    let texts = leafTexts(el);
    // Stop at the salesperson / location section.
    const stop = texts.findIndex((t) => /^salesperson\b|^entered by\b|^big frog\b/i.test(t));
    if (stop >= 0) texts = texts.slice(0, stop);
    // Drop button captions and badges that CoreBridge sometimes puts in the card.
    texts = texts.filter((t) => !/^(edit|change|\*?\s*repeat|prepay|locked|copy)$/i.test(t));

    let i = 0;
    if (company) {
      res.company = company;
      const at = texts.indexOf(company);
      i = at >= 0 ? at + 1 : 0;
    } else if (texts.length) {
      res.company = texts[0];
      i = 1;
    }
    if (contactLink) {
      res.contactName = norm(contactLink.textContent);
      const at = texts.indexOf(res.contactName, i);
      if (at >= 0) i = at + 1;
    } else if (texts[i] !== undefined) {
      res.contactName = texts[i++];
    }
    res.description = texts[i] || "";
    // A card with only company + description: the second text was the description.
    if (!res.description && res.contactName && res.contactName !== res.company && texts.length === 2) {
      res.description = res.contactName;
      res.contactName = "";
    }
    // Personal customers: the contact may be missing but the "company" is the person.
    if (!res.contactName && res.company) res.contactName = res.company;
    return res;
  }

  // "Order Due" label, then the first date in the same small block.
  function readDue(doc) {
    const els = doc.querySelectorAll("main *, body *");
    for (const el of els) {
      if (el.children.length) continue;
      if (!DUE_LABEL.test(norm(el.textContent))) continue;
      let box = el.parentElement;
      for (let up = 0; up < 3 && box; up++, box = box.parentElement) {
        const after = leafTexts(box);
        const start = after.findIndex((t) => DUE_LABEL.test(t));
        for (const t of after.slice(start + 1, start + 4)) {
          const m = t.match(DATE);
          if (m) return { value: toMDY(m), raw: t, how: norm(el.textContent) };
        }
      }
    }
    return { value: "", raw: "", how: "" };
  }

  function toMDY(m) {
    let [, mo, d, y] = m;
    if (y.length === 2) y = "20" + y;
    return `${mo.padStart(2, "0")}/${d.padStart(2, "0")}/${y}`;
  }

  // "Trey Jara" -> {first: "Trey", last: "Jara"}; "Mary Ann Van Dyke" -> first "Mary Ann", last "Van Dyke"
  function splitName(full) {
    const parts = norm(full).replace(/\s*\(.*?\)\s*$/, "").split(" ").filter(Boolean);
    if (parts.length < 2) return { first: parts[0] || "", last: "" };
    const particles = /^(van|von|de|del|della|da|di|du|la|le|st\.?|mc|mac)$/i;
    let cut = parts.length - 1;
    while (cut > 1 && particles.test(parts[cut - 1])) cut--;
    return { first: parts.slice(0, cut).join(" "), last: parts.slice(cut).join(" ") };
  }

  function extract(doc, loc) {
    doc = doc || document;
    loc = loc || location;
    const warnings = [];
    const route = String(loc.pathname || "").match(ROUTE);
    const kind = route ? route[1].toLowerCase() : "";

    const num = findNumber(doc);
    if (!num.value) warnings.push("Couldn't find the ORD/EST number.");

    const cust = readCustomer(doc);
    const person = splitName(cust.contactName || "");
    if (!cust.contactName) warnings.push("Couldn't find the customer's contact name.");
    if (!cust.description) warnings.push("Couldn't find the job description (project name).");

    const due = readDue(doc);
    if (!due.value) {
      warnings.push(kind === "estimates" || /^EST/.test(num.value)
        ? "Estimates have no due date in CoreBridge; type one in."
        : "Couldn't find the order due date.");
    }

    return {
      number: num.value,
      kind,
      company: cust.company,
      contactName: cust.contactName,
      first: person.first,
      last: person.last,
      description: cust.description,
      due: due.value,
      dueRaw: due.raw,
      found: { number: num.how, customer: cust.how, due: due.how },
      warnings,
      pageUrl: String(loc.href || ""),
      readAt: new Date().toISOString(),
    };
  }

  // True when the page has rendered enough to read (used to wait for CoreBridge's SPA).
  function ready(doc) {
    doc = doc || document;
    return !!(findNumber(doc).value && customerCard(doc).el);
  }

  const api = { extract, ready, splitName, leafTexts, ROUTE };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BFLabelExtract = api;
})(typeof self !== "undefined" ? self : this);

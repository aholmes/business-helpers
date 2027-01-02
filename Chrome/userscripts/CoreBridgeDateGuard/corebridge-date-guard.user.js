// ==UserScript==
// @name         CoreBridge Evo - Date guard
// @namespace    https://bfwla.store
// @version      1.0.0
// @description  Warns when an estimate's Follow-up or an order's Order Due date is not the date someone set, and offers to put it back.
// @match        https://evo.corebridge.net/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/userscripts/CoreBridgeDateGuard/corebridge-date-guard.user.js
// @downloadURL  https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/userscripts/CoreBridgeDateGuard/corebridge-date-guard.user.js
// ==/UserScript==

// How it works
//
// - When someone saves a Follow-up or Order Due date in the Due Dates dialog, the script
//   remembers it under the job number. An estimate and the order made from it share a
//   number (EST-1620 -> ORD-1620), so the estimate's Follow-up carries over to the order.
// - The first time a job is opened here without a saved date, the date on the page is
//   remembered instead.
// - When the page shows a different date, a warning appears under the date box with a
//   button to put the remembered date back (it fills in the Due Dates dialog and saves it)
//   and a button to keep the new date.
//
// Dates are kept in this browser profile only (localStorage on evo.corebridge.net).
//
// Matches the whole site because Evo is a single-page app; the script only acts on
// estimate and order pages.

(() => {
  'use strict';

  const STORE_KEY = 'bfwla.dateGuard.v1';
  const KEEP_DAYS = 365;
  const PAGE = /^\/sales\/(estimates|orders)\/\d+\/?$/;
  const BOX_LABEL = { estimates: /^follow-?up$/i, orders: /^order due$/i };
  const TITLE = { estimates: /^EST-(\d+)$/, orders: /^(?:ORD|INV)-(\d+)$/ };
  const DATE_TEXT = /(\d{2})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2}) ([AP]M)/;
  const KEY_TYPES = new Set(['Followup', 'ProductionDue']);
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];
  const NAME = { Followup: 'Follow-up', ProductionDue: 'Order Due' };

  // ---------- dates ----------

  // "01/06/27 09:00 AM" -> parts, or null
  function parse(text) {
    const m = DATE_TEXT.exec(text || '');
    if (!m) return null;
    const [, mo, d, yy, hh, mi, ap] = m;
    return { y: 2000 + +yy, mo: +mo, d: +d, h12: +hh, mi: +mi, ap };
  }
  const pad = (n) => String(n).padStart(2, '0');
  const show = (p) => `${pad(p.mo)}/${pad(p.d)}/${pad(p.y % 100)} ${pad(p.h12)}:${pad(p.mi)} ${p.ap}`;
  const same = (a, b) => a && b && show(a) === show(b);

  // ISO from the API, shown in this browser's time zone the way Evo shows it
  function fromIso(iso) {
    const t = new Date(iso);
    if (isNaN(t)) return null;
    const h = t.getHours();
    return { y: t.getFullYear(), mo: t.getMonth() + 1, d: t.getDate(),
      h12: h % 12 || 12, mi: t.getMinutes(), ap: h < 12 ? 'AM' : 'PM' };
  }

  const shortDay = (ms) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  // ---------- storage ----------

  function load() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
  }
  function save(all) {
    const cutoff = Date.now() - KEEP_DAYS * 864e5;
    for (const k of Object.keys(all)) if (!(all[k].at > cutoff)) delete all[k];
    try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch { /* storage full or blocked */ }
  }
  function remember(num, rec) {
    const all = load();
    all[num] = { ...rec, at: Date.now() };
    save(all);
  }

  // ---------- the page ----------

  const kindOfPage = () => PAGE.exec(location.pathname)?.[1] ?? null;

  // "EST-1620" / "ORD-1620" from the page header, with the date box next to it.
  // Both come from the same part of the page, so during in-app navigation they always
  // describe the same job.
  function page(kind) {
    const col = document.querySelector('.order-edit-right-column');
    const layout = col?.closest('.evo-order-edit-layout');
    if (!layout) return null;

    let j = null;
    for (const el of layout.querySelectorAll('div, span, h1, h2, h3')) {
      const m = el.children.length === 0 && TITLE[kind].exec(el.textContent.trim());
      if (m && m[0] === el.textContent.trim()) { j = { num: m[1], label: m[0] }; break; }
    }
    if (!j) return null;

    for (const el of col.querySelectorAll('div, span')) {
      if (el.children.length === 0 && BOX_LABEL[kind].test(el.textContent.trim())) {
        const box = el.closest('.cursor-pointer') || el.parentElement;
        const date = parse(box.textContent);
        return date ? { ...j, box, date } : null;
      }
    }
    return null;
  }

  const visible = (el) => !!el && el.getClientRects().length > 0;

  // The dialog titled "EST-1620 Due Dates" / "ORD-1620 Due Dates"
  const DIALOG_TITLE = /^(?:EST|ORD|INV)-\d+ Due Dates$/;
  function dueDatesDialog() {
    return [...document.querySelectorAll('.p-dialog')].find((d) => visible(d) &&
      [...d.querySelectorAll('div, span, h1, h2, h3')].some((e) => e.children.length === 0 && DIALOG_TITLE.test(e.textContent.trim())));
  }

  // Evo's date field opens its calendar on mousedown, not click
  function press(el) {
    for (const type of ['mousedown', 'mouseup', 'click']) {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window }));
    }
  }

  // ---------- remember dates people save ----------
  // Evo saves the Due Dates dialog with POST api.corebridge.net/api/orderkeydate/upsert,
  // a list of changed dates. The order-level one has no OrderItemID or DestinationID.

  function watchSaves() {
    const XHR = XMLHttpRequest.prototype;
    const open = XHR.open;
    const send = XHR.send;
    XHR.open = function (method, url) {
      this.__dgUpsert = /post/i.test(method) && /\/api\/orderkeydate\/upsert\b/i.test(String(url));
      return open.apply(this, arguments);
    };
    XHR.send = function (body) {
      if (this.__dgUpsert && typeof body === 'string' && dueDatesDialog()) {
        const kind = kindOfPage();
        const j = kind && page(kind);
        let entry = null;
        try {
          entry = JSON.parse(body).find((e) => KEY_TYPES.has(e.KeyDateType) && e.OrderItemID == null && e.DestinationID == null);
        } catch { /* not ours */ }
        const date = entry && fromIso(entry.KeyDT);
        if (j && date) {
          this.addEventListener('load', () => {
            let ok = this.status >= 200 && this.status < 300;
            try { ok = ok && JSON.parse(this.responseText).Success !== false; } catch { /* keep status result */ }
            if (ok) {
              remember(j.num, { date: show(date), type: entry.KeyDateType, job: j.label, how: 'saved' });
              schedule();
            }
          });
        }
      }
      return send.apply(this, arguments);
    };
  }

  // ---------- warning ----------

  let host = null;      // element holding the warning
  let busy = false;     // putting a date back

  function removeWarning() {
    host?.remove();
    host = null;
  }

  function warn(box, rec, now, kind, j) {
    const key = `${j.num}|${rec.date}|${show(now)}`;
    if (host && host.dataset.key === key && host.isConnected && host.previousElementSibling === box) return;
    removeWarning();

    host = document.createElement('div');
    host.dataset.key = key;
    const root = host.attachShadow({ mode: 'open' });
    const here = NAME[kind === 'orders' ? 'ProductionDue' : 'Followup'];
    const where = rec.how === 'saved'
      ? `${rec.job === j.label ? 'It was set' : `It was set on ${rec.job}`} to <b>${rec.date}</b> (${shortDay(rec.at)}).`
      : rec.how === 'kept'
        ? `It was <b>${rec.date}</b> when it was last checked here (${shortDay(rec.at)}).`
        : `It was <b>${rec.date}</b> when this job was first opened here (${shortDay(rec.at)}).`;
    root.innerHTML = `
      <style>
        :host { display: block; position: relative; max-width: 300px; margin: 8px 0 4px; font: 13px/1.4 system-ui, sans-serif; }
        .w { border: 2px solid #c62828; background: #fdecea; color: #5f1010; border-radius: 10px; padding: 10px 12px; text-align: left;
             animation: pulse 0.9s ease-in-out 3; }
        .t { font-weight: 700; margin-bottom: 4px; color: #b71c1c; }
        .b { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
        button { font: inherit; border-radius: 6px; padding: 4px 10px; cursor: pointer; border: 1px solid #c62828; background: #fff; color: #7f1515; }
        button.p { background: #c62828; border-color: #c62828; color: #fff; font-weight: 600; }
        button:disabled { opacity: .6; cursor: default; }
        .m { margin-top: 6px; color: #7f1515; }
        /* red arrow to the left of the box, pointing at it for a few seconds */
        .a { position: absolute; left: -44px; top: 14px; width: 0; height: 0; pointer-events: none;
             border-top: 14px solid transparent; border-bottom: 14px solid transparent; border-left: 26px solid #d32f2f;
             filter: drop-shadow(0 1px 2px rgba(0,0,0,.35));
             animation: nudge 0.6s ease-in-out 6, gone 0.4s ease-out 3.6s forwards; }
        @keyframes nudge { 0%, 100% { transform: translateX(0); } 50% { transform: translateX(12px); } }
        @keyframes gone { to { opacity: 0; } }
        @keyframes pulse { 0%, 100% { box-shadow: 0 0 0 0 rgba(198,40,40,0); } 50% { box-shadow: 0 0 0 6px rgba(198,40,40,.35); } }
        @media (prefers-reduced-motion: reduce) { .w { animation: none; } .a { animation: gone 0.4s ease-out 3.6s forwards; } }
      </style>
      <div class="a" aria-hidden="true"></div>
      <div class="w" role="alert">
        <div class="t">${here} changed to ${show(now)}</div>
        <div>${where}</div>
        <div class="b">
          <button class="p" id="back">Change back to ${rec.date}</button>
          <button id="keep">Keep ${show(now)}</button>
        </div>
        <div class="m" id="msg" hidden></div>
      </div>`;
    const msg = root.getElementById('msg');
    const buttons = root.querySelectorAll('button');
    root.getElementById('keep').addEventListener('click', () => {
      remember(j.num, { date: show(now), type: rec.type, job: j.label, how: 'kept' });
      removeWarning();
    });
    root.getElementById('back').addEventListener('click', async () => {
      buttons.forEach((b) => { b.disabled = true; });
      msg.hidden = false;
      msg.textContent = 'Setting the date…';
      busy = true;
      try {
        const moved = await putBack(box, parse(rec.date), kind);
        msg.textContent = moved ? `Saved, with ${moved} line item${moved > 1 ? 's' : ''} set to ${rec.date} too.` : 'Saved.';
      } catch (e) {
        msg.textContent = `${e.message} The Due Dates window is left open so you can set ${rec.date} by hand.`;
        buttons.forEach((b) => { b.disabled = false; });
      } finally {
        busy = false;
        schedule();
      }
    });
    box.after(host);
  }

  // ---------- putting the date back ----------
  // Fills in Evo's own Due Dates dialog and presses Save, so Evo saves it the usual way.

  const tick = (ms = 60) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, what, ms = 6000) {
    const end = Date.now() + ms;
    for (;;) {
      const v = fn();
      if (v) return v;
      if (Date.now() > end) throw new Error(`Couldn't find ${what}.`);
      await tick(80);
    }
  }
  // The hour and minute arrows act on mousedown/mouseup (holding repeats), and ignore
  // a mouseup that arrives in the same instant.
  async function spin(button) {
    button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1 }));
    await tick(50);
    button.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window, button: 0 }));
    await tick(60);
  }
  const buttonIn = (el, label) => el.querySelector(`p-button[aria-label="${label}"] button, button[aria-label="${label}"]`);
  const num = (el) => parseInt(el?.textContent.replace(/\D/g, ''), 10);

  const order = (p) => ((((p.y * 100 + p.mo) * 100 + p.d) * 100 + (p.h12 % 12) + (p.ap === 'PM' ? 12 : 0)) * 100) + p.mi;
  const openCalendar = () => [...document.querySelectorAll('.p-popover')].find((p) => visible(p) && p.querySelector('p-datepicker'));

  // Set one of the dialog's date fields by working its calendar, then close the calendar.
  async function setField(input, target, dialog, what) {
    if (same(parse(input.value), target)) return;
    press(input);
    const pop = (await waitFor(openCalendar, 'the calendar')).closest('.p-popover');

    // month and year
    for (let i = 0; i < 120; i++) {
      const [m, y] = [...pop.querySelectorAll('.p-datepicker-title button')].map((b) => b.textContent.trim());
      const diff = (target.y - +y) * 12 + (target.mo - 1 - MONTHS.indexOf(m));
      if (diff === 0) break;
      const btn = pop.querySelector(diff > 0 ? '.p-datepicker-next-button' : '.p-datepicker-prev-button');
      if (!btn) throw new Error("Couldn't change the calendar month.");
      btn.click();
      await tick();
    }

    // day
    const day = [...pop.querySelectorAll('td:not(.p-datepicker-other-month) .p-datepicker-day')]
      .find((x) => num(x) === target.d && !x.classList.contains('p-disabled'));
    if (!day) throw new Error(`Couldn't pick day ${target.d} on the calendar.`);
    day.click();
    await tick();

    // time: hour, AM/PM, then minutes
    const hour = await waitFor(() => pop.querySelector('.p-datepicker-hour-picker'), 'the hour setting');
    const shown = (picker) => num([...picker.querySelectorAll('span')].find((x) => /^\d{1,2}$/.test(x.textContent.trim())));
    for (let i = 0; i < 24 && shown(hour) !== target.h12; i++) await spin(buttonIn(hour, 'Next Hour'));
    const ampm = () => [...pop.querySelectorAll('.p-datepicker-time-picker span')]
      .map((x) => x.textContent.trim()).find((t) => t === 'AM' || t === 'PM');
    for (let i = 0; i < 2 && ampm() !== target.ap; i++) {
      buttonIn(pop, 'am')?.click(); // toggles AM/PM
      await tick(60);
    }
    const minute = pop.querySelector('.p-datepicker-minute-picker');
    const quick = target.mi % 15 === 0 &&
      [...pop.querySelectorAll('button')].find((b) => b.textContent.trim() === pad(target.mi));
    if (quick) { quick.click(); await tick(60); }
    for (let i = 0; i < 60 && minute && shown(minute) !== target.mi; i++) await spin(buttonIn(minute, 'Next Minute'));

    // close the calendar by clicking on the dialog outside it
    press(dialog);
    await waitFor(() => !openCalendar(), 'the calendar closing', 3000).catch(() => {});
    await tick(150);
    if (!same(parse(input.value), target)) {
      throw new Error(`${what} shows ${input.value || 'nothing'} instead of ${show(target)}.`);
    }
  }

  // Put the date back through Evo's own Due Dates dialog, then press Save so Evo saves it
  // the usual way. On an order, every line item's Production Due is set to the same date.
  // Evo won't accept an Order Due earlier than any line item's Production Due, so when the
  // date moves earlier the line items go first, and when it moves later the order goes first.
  async function putBack(box, target, kind) {
    box.click();
    const dialog = await waitFor(dueDatesDialog, 'the Due Dates window');
    const main = await waitFor(() => dialog.querySelector('evo-datetime-picker input'), 'the date field');
    // the line item rows load a moment after the dialog opens
    if (kind === 'orders') await waitFor(() => dialog.querySelector('input[aria-label^="Production due date for"]') ||
      /No Line Items/i.test(dialog.textContent), 'the line items', 4000).catch(() => {});
    await tick(200);

    const lines = kind !== 'orders' ? [] : [...dialog.querySelectorAll('input[aria-label^="Production due date for"]')]
      .filter((i) => !same(parse(i.value), target));
    const setLines = async () => {
      for (const input of lines) {
        await setField(input, target, dialog, input.getAttribute('aria-label').replace(/^Production due date for /, 'Line item '));
      }
    };
    const current = parse(main.value);
    const later = current && order(target) > order(current);
    if (later) { await setField(main, target, dialog, 'The date field'); await setLines(); }
    else { await setLines(); await setField(main, target, dialog, 'The date field'); }

    const saveButton = [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save');
    if (!saveButton || saveButton.disabled) throw new Error("The Save button isn't available.");
    saveButton.click();
    await waitFor(() => !dueDatesDialog(), 'the Due Dates window closing after Save', 10000);
    return lines.length;
  }

  // ---------- main loop ----------

  function check() {
    if (busy) return;
    const kind = kindOfPage();
    const j = kind && page(kind);
    if (!j) { removeWarning(); return; }

    const rec = load()[j.num];
    if (!rec) {
      remember(j.num, { date: show(j.date), type: kind === 'orders' ? 'ProductionDue' : 'Followup', job: j.label, how: 'first seen' });
      removeWarning();
      return;
    }
    if (same(parse(rec.date), j.date)) { removeWarning(); return; }
    warn(j.box, rec, j.date, kind, j);
  }

  let timer = 0;
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(check, 400);
  }

  watchSaves();
  new MutationObserver(schedule).observe(document, { childList: true, subtree: true, characterData: true });
  setInterval(check, 3000);
})();

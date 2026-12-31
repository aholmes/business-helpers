// ==UserScript==
// @name         CoreBridge Evo - Search in URL
// @namespace    https://bfwla.store
// @version      1.2.0
// @description  Keeps the Order Search and Estimate Search text in the query string, and runs the search when a page is loaded with one.
// @match        https://evo.corebridge.net/*
// @run-at       document-start
// @grant        none
// @noframes
// @updateURL    https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/userscripts/CoreBridgeSearchInUrl/corebridge-search-url.user.js
// @downloadURL  https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/userscripts/CoreBridgeSearchInUrl/corebridge-search-url.user.js
// ==/UserScript==

// Matches the whole site because Evo is a single-page app: going from the
// Dashboard to Orders does not reload the page, so a narrower @match would
// miss it. The script only acts on the paths in PATHS.

(() => {
  'use strict';

  const PARAM = 'q';
  const PATHS = new Set(['/sales/orders', '/sales/estimates']);
  const INPUT = 'input.tags-search-input';

  // Evo runs the search about 300 ms after the last keystroke.
  const SEARCH_DELAY_MS = 300;

  const pathOfInput = new WeakMap(); // search input -> path it appeared on
  let timer = 0;

  const currentPath = () => location.pathname.replace(/\/+$/, '');
  const urlValue = () => new URLSearchParams(location.search).get(PARAM) ?? '';

  // The search input, if it belongs to the page the URL points at.
  function activeInput() {
    const input = document.querySelector(INPUT);
    return input && pathOfInput.get(input) === currentPath() ? input : null;
  }

  function saveToUrl() {
    const input = activeInput();
    if (!input) return;

    const value = input.value.trim() ? input.value : '';
    if (value === urlValue()) return;

    const url = new URL(location.href);
    if (value) url.searchParams.set(PARAM, value);
    else url.searchParams.delete(PARAM);

    history.pushState(history.state, '', url); // keep Angular's router state
  }

  function scheduleSave(delay) {
    clearTimeout(timer);
    timer = setTimeout(saveToUrl, delay);
  }

  function loadFromUrl(input) {
    const value = urlValue();
    if (input.value === value) return;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true })); // Evo searches on this
  }

  // Typing
  document.addEventListener('input', (e) => {
    if (e.target instanceof Element && e.target.matches(INPUT)) scheduleSave(SEARCH_DELAY_MS);
  }, true);

  // The clear (x) button empties the box without necessarily firing "input"
  document.addEventListener('click', () => {
    const input = activeInput();
    if (input && !input.value && urlValue()) scheduleSave(SEARCH_DELAY_MS);
  });

  // Back / Forward between searches on the same page
  window.addEventListener('popstate', () => {
    clearTimeout(timer);
    const input = activeInput();
    if (input) loadFromUrl(input);
  });

  // First load, and in-app navigation: act once per search input that appears
  new MutationObserver(() => {
    const path = currentPath();
    if (!PATHS.has(path)) return;
    const input = document.querySelector(INPUT);
    if (!input || pathOfInput.has(input)) return;
    pathOfInput.set(input, path);
    clearTimeout(timer);
    if (urlValue()) loadFromUrl(input);
  }).observe(document, { childList: true, subtree: true });
})();

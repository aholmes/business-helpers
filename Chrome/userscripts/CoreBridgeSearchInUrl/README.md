# CoreBridgeSearchInUrl

A Tampermonkey userscript that keeps the CoreBridge Evo Order Search and Estimate Search text in the URL, so searches can be bookmarked, shared, and stepped through with Back and Forward.

## Install

The store's managed Chrome profiles get this automatically; see [Userscripts](../README.md). To install it by hand instead:

1. In Tampermonkey, create a new script and paste in `corebridge-search-url.user.js`.
2. In `chrome://extensions`, open Tampermonkey's **Details** and turn on **Allow User Scripts**. Without it the script shows as enabled but never runs.
3. Reload any open Evo tabs.

## Behavior

- Works on `/sales/orders` and `/sales/estimates`, using the `q` parameter, e.g. `https://evo.corebridge.net/sales/orders?q=banner`.
- Each time Evo runs a search (about 300 ms after typing stops), the text is pushed to browser history.
- Loading either page with `q` set fills in the search box and runs the search.
- Clearing the box removes `q`.
- Column filters, sorting, and page number are not saved.

## If it stops working

The script finds the search box by Evo's `tags-search-input` class. If a CoreBridge update renames it, change the `INPUT` constant.

It matches all of `evo.corebridge.net` because Evo is a single-page app and does not reload between pages.

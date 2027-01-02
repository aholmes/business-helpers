# CoreBridgeDateGuard

A Tampermonkey userscript that warns when an estimate's **Follow-up** or an order's **Order Due** date isn't the date someone set, and puts it back with one click.

## Why

CoreBridge changes these dates on its own. The clearest case: converting an estimate to an order drops the estimate's Follow-up date and sets Order Due to two business days after the conversion. EST-1620 had a Follow-up of 01/06 9:00 AM; ORD-1620 came out due 01/04 6:02 PM.

CoreBridge also refuses an Order Due earlier than the latest line item's Production Due ("Order Due Date cannot be earlier than the latest line item Production Due"). So when a line item's date moves later, the order's date follows it.

## Install

The store's managed Chrome profiles get this automatically; see [Userscripts](../README.md). To install it by hand instead:

1. In Tampermonkey, create a new script and paste in `corebridge-date-guard.user.js`.
2. In `chrome://extensions`, open Tampermonkey's **Details** and turn on **Allow User Scripts**.
3. Reload any open Evo tabs.

## Behavior

- **Saving a date remembers it.** When someone saves the Follow-up or Order Due in the Due Dates window, the script keeps that date under the job number. An estimate and the order made from it share a number (EST-1620 → ORD-1620), so the estimate's Follow-up becomes the date the order is checked against.
- **First look.** A job with no saved date has the date on the page remembered the first time it's opened.
- **Warning.** When the page shows a different date, a red box appears under the date, with a red arrow pointing at it for a few seconds (no motion if Windows' animation effects are turned off). It has:
  - **Change back to …**: opens the Due Dates window, sets the date, and presses Save. On an order, every line item's Production Due is set to the same date too (CoreBridge won't accept an Order Due earlier than a line item's). If anything doesn't come out right, it stops before saving and leaves the window open.
  - **Keep …**: accepts the new date and stops warning about it.
- Only the order-level date is checked. Line item and destination dates aren't.

## Limits

- **One browser profile.** The dates are kept in the browser (localStorage on evo.corebridge.net), so a date saved on one computer isn't known on another. There, the first look becomes the remembered date.
- **First look can be too late.** An order first opened after CoreBridge already changed its date can't be warned about, unless its estimate was opened in the same profile.
- **Dates are kept for a year.**

## If it stops working

It relies on these parts of Evo's page:

- the right-hand column (`.order-edit-right-column`), its box labelled Follow-up or Order Due, and the `EST-` / `ORD-` / `INV-` number in the page header;
- the Due Dates window (title "ORD-1620 Due Dates"), its `evo-datetime-picker` fields, and the line items' `Production due date for …` fields;
- the PrimeNG calendar (`.p-datepicker-*` classes, the Next Hour / Next Minute / am buttons, and the 00/15/30/45 minute buttons);
- the save request, `POST api.corebridge.net/api/orderkeydate/upsert`.

A failed "Change back" shows what it couldn't find, and the Due Dates window stays open for doing it by hand.

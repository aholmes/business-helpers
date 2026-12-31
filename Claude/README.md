# Claude

Instructions and notes for the store's Claude setup: the account skills Claude uses, and the
process docs behind the CoreBridge / ClickUp / purchase-sheet work. The code they rely on is in
[`Windows/ClaudeTools`](../Windows/ClaudeTools/) (credential proxy, CoreBridge fetchers,
purchase-sheet builder) and [`Chrome/extensions`](../Chrome/extensions/).

| Path | What it is |
|---|---|
| `skills/supplier-invoice-to-orders/SKILL.md` | Turns an S&S invoice or SanMar order into the daily purchase sheet mapped to CoreBridge |
| `skills/vendor-order-form/SKILL.md` | Builds a vendor order form page (how-to-order guide + form that writes the PO email) |
| `docs/clickup-board-guide.md` | How CoreBridge statuses map onto the ClickUp board |
| `docs/stockroom-purchase-sheets-spec.md` | README of the "Purchase sheets" page built for Stockroom on 11/13 (that code isn't in this repo yet) |
| `docs/history-*.md` | Setup and handoff history, kept for context |

These copies are snapshots. The live skills are the ones saved in the Claude account; the live
docs are in the "Digital Store Management" Claude project.

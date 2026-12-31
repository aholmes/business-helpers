# BFWLA ClickUp board guide

The same text lives in the BFWLA "List" description in ClickUp.

## Conventions
- **Task name:** Customer – What they ordered (CB number), e.g. `Sean West / The Unruly Corp – Hats (ORD-1082)`. Estimates end in `(EST-####)` and orders in `(ORD-####)`. Typing "EST-" in the board search box shows only estimates.
- **Description:** the CoreBridge number(s), one per line. When an estimate converts to an order, the ORD number is added and the task stays the same.
- **Due date:** copied from CoreBridge Production Due. Claude flags mismatches and missing dates.
- **Comments:** every task Claude creates or updates gets a comment, "Created/Updated by Claude: <why>".

## CoreBridge → ClickUp status

| CoreBridge | ClickUp |
|---|---|
| Estimate: New Opportunity / Emailed to Customer | contacted / have details (or contacted / waiting) |
| Estimate: Lost / Voided | cancelled |
| Order: In Design, unpaid | pending payment |
| Order: In Design, paid | to do |
| Order: IN: Ready to Print | waiting on shirts or in production (see line items below) |
| Order: Awaiting Delivery ("Built") | ready for pickup / ready for delivery |
| Order: Invoiced / Closed – Paid in Full | picked up / delivered |
| Order: Voided | cancelled |
| Refund | refunded |

## Line-item sub-statuses (readable via the API as ItemStatusID; added 2026-10-16)
Claude reads each order's line items (itemlevel=Full) before setting a production status.

| Line-item status (ID) | ClickUp |
|---|---|
| In Design (21) / Pre-Production (1164) / Awaiting Response (1147) / Customer Responded (1149) | to do if paid, pending payment if unpaid |
| IN: Ready to Print (22) | in production, unless the garment tag says the blanks were ordered (below) → waiting on shirts |
| OUT: Embroidery (1088) / OUT: Screen Print (1090) / OUT: Other Vended (1166) | waiting on prints (outsourced) |
| Awaiting Customer Pickup (1038) | ready for pickup |
| Awaiting Delivery (23) / Awaiting Shipping (1040) | ready for delivery |

Decoration names also help: "DTF – GTX" and "DTG" = in-house; "DTF – Vended" = transfers from a vendor; "Embroidery – Espadas" = outsourced embroidery; "Embroidery – InkStitch" = in-house.

## Line-item tags (IDs only — names can't be read from the API)
Inferred from patterns, **not yet confirmed by Aaron**:
- Garment: 1034 = in stock (seen on customer-supplied and in-stock items), 1030 = need to order, 1039 = ordered / on the way
- Payment: 1043 = paid or deposit, 1044 = unpaid
- 1045 / 1046 = likely approved / not approved

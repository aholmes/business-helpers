# Big Frog West LA – purchase sheet kit

This kit turns a supplier invoice (S&S Activewear or SanMar) into the daily purchase sheet `YYYY-MM-DD.xlsx`. Every line is mapped to the CoreBridge order, estimate or invoice it was bought for, or to STOCK. It covers setup, how the CoreBridge credentials are protected, the CoreBridge API, the mapping rules and the sheet format.

Written 2026-10-26. No secrets are in this package.

## Setup (Windows, once per computer)

1. **Before you start:** make sure OneDrive (business account) is signed in and synced, so that `Documents\Tools\Database.kdbx` is on the computer.
2. **Run the installer:** unzip this kit and double-click **`Install.cmd`**.
   - Type the KeePass master password when asked. The input is hidden, and it's checked against the vault before it's saved.
   - Answer **Y** to install Python (if it's missing) and to restart Claude Desktop.
3. **Check it:** in Claude Desktop, ask Claude to "list the vault entry titles". The list should include `evo.corebridge.net`.

The installer is safe to run again; finished steps are skipped. It tests a live, read-only CoreBridge call before it finishes, so "CoreBridge OK" means the auth works. Options, passed after `Install.cmd` in a terminal:

| Option | Use |
|---|---|
| `-Yes` | No questions |
| `-ResetPassword` | After changing the KeePass master password |
| `-KdbxPath "D:\...\Database.kdbx"` | If the wrong vault is found |
| `-WithPdfTools` | Also installs Poppler and LibreOffice (only needed without Claude) |

The installer also creates three commands for working without Claude, usable in any new terminal:

| Command | Example |
|---|---|
| `cb-fetch` | `cb-fetch orders`, `cb-fetch order 1717` |
| `cb-garments` | `cb-garments order_1717.json` |
| `build-sheet` | `build-sheet rows.json out.xlsx` |

**If something fails:**

| Message | Fix |
|---|---|
| "did not open the vault" | Wrong master password. Retype it. |
| "CoreBridge answered HTTP 401" | The token in the `evo.corebridge.net` entry is wrong or expired. |
| Claude can't see the tools | Fully quit Claude Desktop from the tray icon and reopen it. Then check `mcp-server-credential-proxy.log` in Claude's logs folder. |

## Contents

| Path | What it is |
|---|---|
| `README.md` | This runbook |
| `../../Claude/skills/supplier-invoice-to-orders/SKILL.md` | The same procedure as Claude reads it (Claude skill) |
| `Install.cmd` | Double-click setup (runs `tools/Setup-ClaudeTools.ps1`) |
| `tools/Setup-ClaudeTools.ps1` | The installer itself |
| `tools/credential_proxy_server.py` | Local MCP server that injects CoreBridge credentials into requests |
| `tools/cb_fetch.py` | Read-only CoreBridge fetcher for a person (no Claude), same secret storage |
| `tools/cb_garments.py` | Prints the garments (model, color ID, size, qty, tags) on fetched orders/estimates |
| `tools/cb_job.py` | Prints one job's label/folder fields as JSON (used by the Design Folders helper) |
| `tools/make_purchase_sheet_template.py` | Creates a blank sheet with the exact layout and print settings |
| `tools/build_purchase_sheet.py` | Builds a finished sheet from a JSON row list |

Everything the tools need is installed by `Install.cmd`. To read invoices and check printed pages without Claude, also install `pdftotext` and LibreOffice with `-WithPdfTools`.

---

## 1. How the auth works

**Design goal: no API secret ever appears in a chat, a script, a request log or a file.**

- **Where the secrets live:** a KeePass vault, `Database.kdbx`, in the business OneDrive under `Documents\Tools\`. The entry titled **`evo.corebridge.net`** holds:
  - **username** = the CoreBridge APIM subscription key (sent as header `Ocp-Apim-Subscription-Key`)
  - **password** = the CoreBridge bearer token (sent as `Authorization: Bearer <token>`)
- **How the vault is unlocked:** the only secret outside the vault is the KeePass master password, stored in **Windows Credential Manager** under service `BigFrogVault`, name `Claude_IntegrationKeys`. Nothing else is stored in Credential Manager.
- **How requests get the secrets:** `credential_proxy_server.py` is a small local MCP server that runs inside the Claude desktop app on the store/laptop computer. For each call it:
  1. reads the master password from Credential Manager,
  2. opens the vault in memory,
  3. fills the requested headers,
  4. makes the HTTP request,
  5. returns only status, headers and body.
  Values are never returned and never appear in error messages.
- **The two tools it exposes:**
  - `list_vault_entry_titles()`: entry titles only.
  - `call_with_credentials(url, inject, method="GET", headers=None, json_body=None)`.
    - `inject` maps header name → `"Title:field"` (sent verbatim) or a template with `{Title:field}` placeholders.
    - CoreBridge always uses:
      ```json
      {"Authorization": "Bearer {evo.corebridge.net:password}",
       "Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}
      ```
    - A 401 "API Token Not Present" means the `Bearer ` prefix is missing from the template.

**Without Claude**, `cb-fetch` (`tools/cb_fetch.py`) reads the same two places (Credential Manager → KeePass) and makes the same GET requests.

**What the installer changes on the computer:**
- the folder `%USERPROFILE%\claude-tools`, containing a private Python environment and the tools
- one Credential Manager entry
- the user environment variables `BIGFROG_KDBX_PATH` and `PATH`
- a `credential-proxy` entry in each Claude Desktop config it finds (each config is backed up first)


### Standing rules

- **CoreBridge is read-only.** Use GET only; never POST/PUT/PATCH/DELETE unless the owner explicitly says so.
- **Never paste tokens, keys or passwords** into chat, code or requests, and never ask anyone to. All secrets go through the proxy or the vault.

---

## 2. CoreBridge API

Base URL: `https://developer-api.corebridge.net/api/v1/api/`

| Call | Use |
|---|---|
| `order/simplelist` | Every order/invoice (ID + number), most recently modified first. **Pull this fresh right before mapping.** Orders created minutes earlier must be included. |
| `estimate/simplelist` | Same for estimates |
| `order/{id}?companylevel=Full&contactlevel=None&employeelevel=None&itemlevel=Full&orderlinklevel=Full` | Full detail with line items and garments (~50–150 KB) |
| `estimate/{id}?…same…` | Same for estimates |
| `order/{id}?companylevel=None&contactlevel=None&employeelevel=None&itemlevel=None` | Small: status, payment, dates only |

- **Rate limit:** HTTP 429 when more than about 5–6 calls go out at once, and a tighter limit after ~40 calls in a few minutes. Batch 3–5 and wait `Retry-After`.
- **IDs:** `ID` (e.g. 1717) is the API key; `FormattedNumber` (ORD-1248) is what people see. Orders, estimates and "Quick Price" scratch records share one ID sequence. Quick Prices have number `000…` and status 3; ignore them.
- **Numbers change with status:** an order's number changes prefix when invoiced (ORD-1230 → INV-1230), but its ID stays the same.
- **Production dates:** the order's `Dates` list has `ReleasedToWIP` and `Built` timestamps (UTC). Use them to tell whether an order was produced before a shipment arrived.

**Where garments live (per line item → `Components` tree):**
- **Catalog garments:** components with `ComponentType` 12000 (not named "Sourced Garments").
  - `VariantDataJSON` lists `Val1ID` = color ID, `Val2ID` = size ID and `Qty`.
  - `ActualQuantityTotal` set means the garment was pulled or used.
- **Specialty/sourced garments:** typed in by hand in `AssemblyDataJSON` (`Garment`, `Color`, `Size1..8`/`Size1Qty..`).
- **Color names:** the API has none. When unsure, open the order in the CoreBridge UI → Bill of Materials → Expand All; each garment shows as "Model - Brand - Name - Color / Size".

`tools/cb_garments.py` prints all of this in one line per garment.

### Code tables

**Order status (`OrderStatusID`):**

| ID | Status |
|---|---|
| 11 | Estimate pending |
| 12 | Estimate emailed |
| 16 | Estimate approved/converted |
| 18 | Estimate lost |
| 21 | In Design |
| 22 | WIP (Ready to Print) |
| 23 | Built |
| 26 | Invoicing |
| 27 | Closed |
| 29 | Voided |
| 30 | Reopened |

**Item sub-status (`ItemStatusID`):**

| ID | Status |
|---|---|
| 1164 | Pre-Production |
| 1147 | Awaiting Response |
| 1088 | OUT: Embroidery |
| 1090 | OUT: Screen Print |
| 1166 | OUT: Other Vended |
| 1038 | Awaiting Customer Pickup |
| 1040 | Awaiting Shipping |

**Item tags (IDs only; the API won't return tag names, so these are inferred):**

| ID | Meaning |
|---|---|
| 1030 | Need to order |
| 1034 | In stock |
| 1039 | Ordered |
| 1043 | Paid |
| 1044 | Unpaid |
| 1045 | Approved |
| 1046 | Not approved |

**Size IDs:**

| ID | Size |
|---|---|
| 1666 | XS |
| 1478 | S |
| 1479 | M |
| 1480 | L |
| 1481 | XL |
| 1482 | 2XL |
| 1483 | 3XL |
| 1484 | 4XL |
| 2356 / 4943 / 4944 | One size |
| 4069 | Adjustable |
| 5480 | 6/12 (infant) |

**Color IDs.** The API gives no color names, so learn them from matches or the Bill of Materials:

| ID | Color | Confidence |
|---|---|---|
| c3086 | B+C 3001 White | confirmed |
| c3001 | B+C Black | confirmed |
| c3042 | B+C 3001 Navy | confirmed |
| c3073 | B+C Team Navy | confirmed |
| c1711 | B+C 3001 Soft Cream | confirmed by Aaron 10/26 |
| c1728 | B+C 3001 Ash | confirmed by Aaron 12/12 (ORD-1353) |
| c3051 | B+C 3001Y Pink | confirmed in CB BoM 12/12 (ORD-1482) |
| c3055 | B+C 3001Y Red | confirmed in CB BoM 12/12 (ORD-1482) |
| c1491 | B+C 3001 Natural | confirmed in CB BoM 12/12 (ORD-1260) |
| c3041 | B+C 3001Y / 6400 Natural | confirmed in CB BoM 12/12 (ORD-1260) |
| c3100 | B+C 3001CVC Deep Heather | confirmed in CB BoM 12/12 (ORD-1474) |
| c3105 | B+C 6400CVC Heather Blue Lagoon | confirmed in CB BoM 12/12 (ORD-1474) |
| c3412 | Comfort Colors 1717 Chili | confirmed in CB BoM 12/12 (ORD-1478) |
| c3421 | Comfort Colors 1717 Granite | confirmed (ORD-1534) |
| c3430 | Comfort Colors 1717 Ivory | confirmed in CB BoM 12/16 (ORD-1531) |
| c2115 | Comfort Colors 1717 Neon Cantaloupe | confirmed in CB BoM 12/18 (ORD-1543) |
| c2929 | Gildan 5000 Garnet | confirmed (ORD-1447) |
| c1494 / c1508 | Gildan 5000B Garnet / Navy | confirmed (ORD-1447) |
| c2942 / c2941 / c2957 | Gildan 5400 Light Pink / Light Blue / Royal | confirmed (ORD-1499, ORD-1511) |
| c1742 | B+C 3001 Vintage Black | confirmed (ORD-1500) |
| c1870 | B+C 6004 / 3001CVC / 6400CVC Dark Grey Heather | confirmed (ORD-1500, ORD-1284) |
| c1938 | B+C 3001CVC Heather Olive | matched by size (ORD-1254) |
| c5073 | Valucap VC300Y Grey | confirmed (ORD-1447) |
| c1505 (112FPC) | Richardson 112FPC Black | confirmed in CB BoM 12/17 (ORD-1546) |
| c1476 | White (Gildan 3000/4850/64400, M&O 4800, Richardson 112FP, Team 365, CC 1717) | confirmed |
| c2913 | Black (Gildan 3000/5000, M&O 4800, CC 1717, generic) | confirmed |
| c2950 | Gildan/Tultex Navy | confirmed |
| c3736 | Black (Hanes 498PT/5180/5280) | confirmed |
| c3793 | Cap Black | confirmed |
| c4521 | CC 1717 Rose Quartz | confirmed |
| c5320 | Jerzees 437R Charcoal Grey | confirmed |
| c1505 | Tultex 331 Black | confirmed |
| c2928 | Forest Green | confirmed |
| c2948 | Mint Green | confirmed |
| c5113 | Port Authority K200/LK200 River Blue Navy | confirmed in CB BoM 12/16 (ORD-1345) |
| c3135 | B+C 3001CVC Heather Natural | assumed |
| c3623 | Next Level 6010 White | assumed |
| c5544 | B+C 8804/8882B White | assumed |
| c3206 | B+C 100B White | assumed |
| c3973 | Hanes 5280 Athletic Red | assumed |

When a color ID isn't confirmed, check it in the Bill of Materials before relying on it; if that isn't possible, say it's an assumption and ask.

**Substitutions the store uses:**
- Gildan 3000B replaces M&O 4850 (youth).
- Gildan 3000 replaces M&O 4800.

---

## 3. Supplier inputs

- **S&S Activewear invoice PDF:** run `pdftotext -layout invoice.pdf -`. Each line gives item, description (brand – name – model), color, size and pieces.
  - **One invoice per warehouse:** an S&S order splits into one invoice per warehouse, all sharing the same Order #. Look for gaps in the invoice numbers.
  - **$0 invoices:** these can be replacements, with the PO pointing at the original date, or leftovers from a cancelled order.
  - **Fields:** PO is usually blank or a date string. Invoice and Order go in the sheet as numbers.
- **SanMar:** the .xls/PDF "Order Summary" has no SO or invoice number (only a Reference Number). Get them from the SanMar Order Detail PDF: Invoice = `INV-…`, Order = `SO-…`, Supplier = `SM`. Until then, the Reference Number goes in Order and Invoice stays blank.
  - Drop the `BC` prefix from models (BC3001 → 3001).
  - SanMar 437M = CoreBridge 437R.

---

## 4. Mapping each invoice line

1. List the invoice lines: brand, model, color, size, pieces.
2. **Refresh CoreBridge now.** Pull the order simplelist. Fetch full detail for **every** open order regardless of age (status 21/22/23/30) and every recently closed invoice. Estimates are ignored: the store has mostly stopped buying for estimates (Aaron, 12/16). Re-pull right before handing the sheet over: orders created or converted after the first pull are common (12/17: ORD-1145, ORD-1542, ORD-1543). Print their garments. Do this immediately before mapping: an order created that morning can be the one a line was bought for. On 10/26 two such orders (ORD-1247, ORD-1248) were missed because the list was six hours old.
3. **Direct purchases** (the order hasn't been produced, so it hasn't pulled anything from stock): match model + color + size to an order or estimate that still needs the garment (often tagged 1030 "need to order").
   - Label = the plain CB number (`ORD-xxxx`), **even when extras are bought beyond the order's need.** **ORD Qty** = what the order needs. **Quantity** = what was bought; the store usually buys 1–2 extra per size, or ~10% on big runs.
4. **Restocks — the only use of `/S`** (per Aaron 12/14): `ORD-xxxx/S` means that order **pulled the garments from stock**, and this line is both for that order and a replacement for that stock.
   - Evidence of a pull: "actual" quantity set, tagged 1034 in stock, or the order was Built (see `Dates`) before this shipment could have arrived.
   - Stock draw = the order's quantity − what earlier purchase sheets already bought for that order. Check every prior daily sheet for the order number.
   - ORD Qty = the order's need; extra pieces on the same line just add to the shelf.
   - If several orders' draws share one line, split the line into one row per order.
   - **Assume small B+C 3001 orders in White, Black, Ash, Heather Gray, Navy, Red or Soft Cream were pulled from stock**, even if "actual" isn't set yet. Treat matching 3001 lines as restocks for those orders.
   - If it's unclear whether the order was produced before the shipment arrived, ask.
5. **No match:** label `STOCK` (ORD Qty blank). Note any near-miss in the cell comment.
6. **Never invent a mapping.** For anything uncertain (an unknown color ID, an estimate with no garments yet, a sourced garment with no size), write the guess in the cell comment and ask the owner.

Other labels in use: `RETURN`, `WRHC`.

---

## 5. Sheet format (match exactly)

- **Layout:**
  - one sheet holding an Excel table named `Orders`
  - style TableStyleLight15, font Aptos Narrow 11
  - columns A–L: `Date | ORD/EST | PO | Invoice | Order | Supplier | Brand | Model | Color | Size | Quantity | ORD Qty`
  - Date column formatted `mm-dd-yy`
  - M and N are blank spacer columns
- **Rows:** one row per invoice line, split only when a line serves several orders. **Sort rows by order number, STOCK rows last** (per Aaron 12/12). Leave ORD Qty blank on STOCK rows. Put a cell comment (author "Claude") on the ORD/EST cell explaining each non-obvious mapping.
- **Print settings:**
  - landscape, Letter
  - margins: left/right/bottom 0, top 0.75, header/footer 0.3
  - fit to 1 page wide, height automatic
  - **print area `A1:L<last row>` only.** Including M/N prints an extra blank page.
- **File name:** `YYYY-MM-DD.xlsx`, using the invoice/order date.

### Building it

```
build-sheet rows.json out\2026-10-26.xlsx
```

`build_purchase_sheet.py` generates the template with `make_purchase_sheet_template.py`, fills the rows, sets the table range and print area, and prints the row and piece totals.

---

## 6. Check before handing it over

- **Quantities:** for each model/color/size, the sheet's Quantity equals the invoice pieces, and the total matches the invoice ("1 Box, 131 Items").
- **Freshness:** re-pull every referenced order and estimate fresh and confirm model, color, size and quantity. Check the simplelists once more for records created since the mapping.
- **Every row:** correct date, invoice #, order #, supplier, and the label convention.
- **Printing:** `soffice --headless --convert-to pdf out/YYYY-MM-DD.xlsx` then `pdfinfo` shows `Pages: 1` (or the expected count).
- **Report:** list mapped rows, assumptions (color IDs), and loose ends: orders still missing garments, estimates with placeholder sizes, invoices still "In Progress" at S&S.

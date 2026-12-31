# Purchase sheets (Stockroom → "Purchase sheets")

Builds the daily purchase sheet (`YYYY-MM-DD.xlsx`) from supplier documents, matched to CoreBridge orders. No AI involved: it reads the PDFs, applies the store's labeling rules and lets you fix anything before saving.

## Using it

1. Open **Purchase sheets** (`/purchase.html`). Drop in any mix of these documents:
   - S&S Activewear invoices
   - SanMar order summaries
   - SanMar order details (SO-…)
2. **Read documents** does four things:
   - Reads every line from the documents.
   - Checks each document's piece count against the total it prints, and warns if they differ.
   - Pulls every open CoreBridge order (ORD-… In Design / WIP), plus the 40 most recently changed jobs.
   - Suggests a label for each line:
     - `ORD-1314`: bought for that open order. ORD Qty is what the order still needs. Extra pieces stay on the same row, so Quantity is more than ORD Qty.
     - `ORD-1294/S`: replaces pieces pulled from stock for that job. These are jobs tagged "in stock" in CoreBridge or with used quantities.
     - `STOCK`: matches nothing.
     - A line split across two orders becomes two rows.
3. Fix anything in the grid. The label box offers the orders that have that style. Rows marked **⚠ Color not confirmed** matched on style and size, but CoreBridge only stores a color ID for that garment.
4. **Save & download** does five things:
   - Saves the sheet for that date. Saving the same date again replaces it, and documents read later for that date join the same sheet.
   - Downloads the .xlsx in the usual layout: table "Orders", Aptos Narrow, landscape, print area A:L, and comments on the ORD/EST cells.
   - Learns from what you confirmed: color ID → color name (c1476 = White) and style → brand. Fewer rows get flagged over time.
   - Leaves needs that are already covered alone. Lines from later documents for the same order aren't matched to it again.
   - If the box is ticked, adds STOCK and /S rows to the stockroom as **On the way**. Each row is added once, even if the sheet is saved again.
5. **Saved sheets** lets you reopen or download any saved date.
6. **Still to order** lists garments on open orders that aren't on a saved sheet yet.

## Setup: CoreBridge (read-only)

The app only sends GET requests to the CoreBridge Developer API. It needs the same two values as the KeePass entry `evo.corebridge.net`:

| Setting | KeePass field |
|---|---|
| `CoreBridge:SubscriptionKey` | username (the APIM key) |
| `CoreBridge:Token` | password (the bearer token) |

Keep both out of `appsettings.json` and git.

- **Development (user-secrets).** Run this in `src/Stockroom.Api`. The value isn't echoed and doesn't land in shell history:
  ```bash
  read -rs V && dotnet user-secrets set CoreBridge:SubscriptionKey "$V"; unset V
  read -rs V && dotnet user-secrets set CoreBridge:Token "$V"; unset V
  ```
- **Server or Azure App Service.** Use environment variables or app settings named `CoreBridge__SubscriptionKey` and `CoreBridge__Token`.

Without these settings the page still works: every line comes in as STOCK for you to label by hand, and "Still to order" is unavailable.

## What changed

- **New in `src/Stockroom.Api/Purchasing/`:**
  - `PdfTable.cs` reads PDF tables by column position. It handles cells that wrap onto two lines and tables that continue onto the next page.
  - `InvoiceParser.cs` reads S&S invoices, SanMar order summaries and SanMar order details. It drops SanMar's BC/NL style prefixes and maps brands to the names on the sheets.
  - `CoreBridge.cs` is the GET-only client, which retries on 429. It also pulls the garments out of an order, the same walk as `tools/cb_garments.py`.
  - `Matcher.cs` applies the labeling rules above.
  - `SheetWriter.cs` writes the xlsx with ClosedXML.
  - `PurchaseData.cs` holds the new tables and the color IDs already confirmed on earlier sheets.
  - `PurchaseEndpoints.cs` serves `/api/purchase/*`.
- **Database:** schema v5 adds the `PurchaseLines`, `CbColors` and `StyleBrands` tables. They're created automatically on startup.
- **Packages:** added ClosedXML 0.105.1 and PdfPig 0.1.16. Updated Microsoft.Identity.Web to 4.18.0, which clears the System.Security.Cryptography.Pkcs vulnerability warning, and EF Core Sqlite to 10.0.15.
- **Pages:** new `wwwroot/purchase.html`, `purchase.js` and `purchase.css`. Added a "Purchase sheets" link to the nav in `index.html`; add the same link to `giftcards.html`:
  `<a href="/purchase.html">Purchase sheets</a>`
- **Tests:** `tests/T/PurchaseTests.cs`. The fixtures are real store PDFs and saved CoreBridge orders.

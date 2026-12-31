---
name: "supplier-invoice-to-orders"
description: "Turn an S&S or SanMar supplier invoice/order into Aaron's daily purchase spreadsheet (YYYY-MM-DD.xlsx) mapped to CoreBridge ORD/EST/INV numbers, including stock rows."
---

# Supplier invoice → purchase spreadsheet mapped to CoreBridge

Use when Aaron attaches one or more S&S Activewear invoice PDFs (or SanMar .xls exports / order-detail PDFs) and wants the purchase sheet built and mapped to CoreBridge (CB) orders/estimates.

## Hard rules
- CoreBridge is READ-ONLY: only GET requests. Never POST/PUT/PATCH/DELETE unless Aaron explicitly says so.
- All CB calls go through the credential proxy (`mcp__remote-devices__credential-proxy__call_with_credentials`) with inject `{"Authorization": "Bearer {evo.corebridge.net:password}", "Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}`. Never put secrets in chat or requests; never ask Aaron for a password/token.
- CB rate-limits (HTTP 429) if more than ~6 requests go out at once; batch fetches in groups of about 5.
- Don't tell Aaron what to do; tag nonstandard suggestions ("Note: nonstandard").
- Never invent mappings. If something is a guess, say so in the reply (and in a cell comment), and ask. Once Aaron confirms, drop the "?".
- When Aaron says which sheet a round of changes goes on, put everything there (even rows dated another day) and leave other sheets untouched.

## Inputs
- S&S invoice PDFs: extract with `pdftotext -layout <file> -`. One S&S order produces one invoice per warehouse (e.g. Reno, Fort Worth, drop-ship vendors like Liberty Bags) with the same Order #; check for every invoice on the order. A cancelled order keeps $0 invoices. $0 invoices can also be replacements (their PO points at the original order date). The S&S PO field is usually a date string.
- SanMar: the .xls "Order Summary" export has NO SO or invoice number. Those are on the SanMar Order Detail PDF (`Sales Order # SO-…`, `Invoice(s) INV-…`); ask Aaron for it if not attached. Put INV-… in Invoice and SO-… in Order; Supplier = `SM`; Model drops the `BC` prefix (BC3001 → 3001). 437M (SanMar) = CB 437R Jerzees Dri-Power polo.
- Template: generate a blank sheet with the project tool `claude/tools/make_purchase_sheet_template.py` (read it with the Projects tool `project_read`, write it to the working directory, run `python3 -I make_purchase_sheet_template.py out.xlsx`, or import it and call `build()` / `set_print()`). If Aaron attaches a prior daily sheet, that works as the template too.

## Spreadsheet format (match exactly)
Single sheet, Excel table named `Orders`, columns A–L:
`Date | ORD/EST | PO | Invoice | Order | Supplier | Brand | Model | Color | Size | Quantity | ORD Qty` (M, N are blank-header spacer columns — keep them). Aptos Narrow 11; Date column mm-dd-yy; table style TableStyleLight15.
- Print settings (Aaron's): landscape, Letter, margins left/right/bottom 0, top 0.75, header/footer 0.3, fit to 1 page wide (height automatic), print area `A1:L<last row>` only. The spacer columns M/N must stay outside the print area or Excel prints an extra blank page. After filling rows, call `set_print(ws, last_row)` from the template tool (or set these by hand) so the print area covers every row. Verify with LibreOffice: `soffice --headless --convert-to pdf` then `pdfinfo` should show the expected page count.
- One row per invoice line; split a line into multiple rows only when it serves multiple orders. Sheet Quantity total must equal invoice piece total(s).
- Quantity = pieces bought. ORD Qty = pieces the order actually needs (Aaron usually buys 1–2 extra per size, ~10% on big runs; reprints/replacements are usually 1 needed + 1 extra). Leave ORD Qty blank for STOCK rows.
- ORD/EST label: the CB number (`ORD-1189`, `EST-1208`, or `INV-1167` once invoiced/closed). Conventions seen: `ORD-xxxx/S` (part for order, rest to stock), `STOCK`, `RETURN`, `WRHC`.
- Build: write rows starting at row 2 copying row-2 cell styles, then set the table ref to `A1:L<last row>` and the print settings above. Add cell comments (author "Claude") on the ORD/EST cell explaining any non-obvious mapping. Output file named `YYYY-MM-DD.xlsx` (invoice/order date). Deliver with SendUserFile.

## Mapping procedure
1. List invoice lines (item, brand, model, color, size, pieces).
2. Pull CB lists: `GET https://developer-api.corebridge.net/api/v1/api/order/simplelist` and `.../estimate/simplelist`.
3. **Always check every open order, whatever its number.** Every `ORD-…` entry in the order simplelist (not `INV-…`) is a candidate: get its status with a light call (`order/{id}?companylevel=None&contactlevel=None&employeelevel=None&itemlevel=None&orderlinklevel=None`), then pull full detail for each open one (status 21/22/23) with `itemlevel=Full`. Old order numbers still get new garment needs (e.g. ORD-1195, created in October, needed 175 totes on 11/21), so never skip an order because its number looks old. Then check pending estimates (11/12/16) the same way. Large results save to tool-results files; parse them with a script, don't read raw JSON into context. Only label a line "?" or STOCK after every open order has been checked.
4. Garments live in components with `ComponentType` 12000; `VariantDataJSON` gives `Val1ID` = color, `Val2ID` = size, `Qty`. Specialty/sourced garments are in `AssemblyDataJSON` (`Garment`, `Color`, `SizeNQty`).
   - Size IDs: 1666 XS, 1477 XS?, 1478 S, 1479 M, 1480 L, 1481 XL, 1482 2XL, 1483 3XL (2356/4069/4943/4944 = OSFA/Adj/cap sizes).
   - Known color IDs: c3086 B+C 3001 White; c3001 B+C Black; c3042 B+C 3001 Navy; c3073 Team Navy; c1476 White (Gildan 3000/4850/64400/112FP/Team 365/1717); c2913 Gildan/generic Black; c2950 Gildan Navy; c2928 Forest Green; c2948 Mint Green; c3793 Black (caps); c4521 1717 Rose Quartz; c5320 437R Charcoal Grey; c1505 Tultex 331 Black. Verify new IDs against the model/color before relying on them.
   - Order/estimate status: 11 estimate pending, 16 converted, 21 In Design, 22 WIP, 23 Built, 27 Closed, 29 Voided. Item tags: 1030 need to order, 1034 in stock, 1039 ordered, 1043 paid, 1044 unpaid, 1045 approved, 1046 not approved.
   - Check EVERY garment on an order (an order can have multiple garments; e.g. ORD-1198 had both a 3001 and a 4850). Re-pull orders fresh — sizes change (ORD-1109 changed the day of purchase).
5. Direct-purchase lines: match model+color+size to open orders/estimates (especially tagged 1030 "need to order"). ORD Qty = CB quantity needed; Quantity − ORD Qty = extras.
6. Stock lines: Aaron will say which lines are STOCK. For those, find orders that DREW that garment from stock: for each recently closed/in-progress order using that model+color+size, stock draw = CB quantity − quantity bought for it on prior purchase sheets. Match draws to restock lines.
   - Exact single-order match → label with that order.
   - Ambiguous (restock smaller than draws, or could be one order + extras) → present options; Aaron has said he only cares about ORD Qty accuracy on direct-purchase rows, not stock-draw rows, so don't belabor stock-draw ORD Qty.
   - No order drew it → keep `STOCK`.
7. Ask Aaron about anything not resolvable from CB (e.g. an estimate with no garments entered yet, a reprint). Use his answer.

## Verification (always, before finishing)
- Re-extract invoice/export text and assert sheet Quantity per (model, color, size) equals invoice pieces; total matches.
- Re-pull every referenced CB order/estimate fresh and confirm model/color/size/qty; check simplelists for new records since the last pull.
- Confirm date, invoice #, order #, supplier on every row; table ref and print area cover all rows; PDF render is the expected page count.
- Report: per-row check table, plus loose ends (garments on CB orders not on any invoice, estimates missing garments, mismatches).
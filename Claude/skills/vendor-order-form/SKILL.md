---
name: "vendor-order-form"
description: "Build or update a vendor order form page for Big Frog West LA: a how-to-order guide plus a web form that writes the estimate or PO email. Use when Aaron asks for an order form, PO form or ordering guide for a vendor."
---

# Vendor order form

Produces one published page per vendor. The page has:
- a short guide to how that vendor wants orders submitted
- a form that turns what staff type into the exact email the vendor requires (estimate request or purchase order)
- for vendors that publish item data: an item-number search, box/shipping estimates, a customer quote builder and a downloadable filled-in PO form

The page writes the email; staff copy it into Outlook and send it themselves.

The Prime Line form is the reference build. Read it before making a new one and reuse its layout, styles and script, changing only what the new vendor needs:

- Prime Line Order Form (West LA): not published yet. Until it is, the reference is the Big Frog North Columbus Prime Line Order Form v1.0001 (HTML shared by that store). Its store details, Prime Line account number, Prime Line contacts and shipping rates (priced to Powell, OH 43065) belong to North Columbus and must all be replaced. Once the West LA form is published, record its URL here.

To change the Prime Line form itself, read that artifact and republish to the same URL. Omit `capabilities` on a redeploy so the stored `downloads` capability carries forward.

## 1. Get the vendor's own ordering rules

The guide and the form's required fields come from what the vendor publishes, not from general knowledge. Find the vendor's ordering information, artwork requirements and rush pages. These sites are usually rendered in the browser, so WebFetch often returns an empty page: when it does, open the page in the browser and read the text there.

Capture, quoting the vendor's wording where it sets a rule:
- Where orders, artwork and rush orders are sent (addresses), and what the subject line must contain
- Every item the vendor says a complete order must include
- The daily cutoff time and time zone
- How dates are treated (in-hands date versus must-ship date, and what happens with no date)
- Artwork formats accepted and refused, size limits, art fees, proof policy (cost, how long proofs take, whether sent only on request)
- Standard production times (and longer ones for brands like YETI)
- Pricing structure: item price, setup per color/location, run charges per piece, PMS match fee
- Rush service: who qualifies, limits on items, colors, locations, decoration methods, proofs, shipping, the fee, and the rush address
- Any discount program for the shop's own merchandise (Prime Line calls it Self Promo)
- Whether the vendor requires its own PO form attached to orders

If Aaron pastes an example of a request he has sent, or a vendor reply thread, treat its fields and order as the format to reproduce, and add anything the vendor requires that the example lacks (the North Columbus Prime Line example had no shipping instructions). Read vendor replies for rules and corrections (e.g. Prime Line told North Columbus it does not accept Pirate Ship labels and offered customer pickup instead).

If a rule can't be found on the vendor's site, do not invent it. Leave it out of the guide and tell Aaron what was missing.

## 2. Shop details to pre-fill

- Company: Big Frog Custom T-Shirts & More of West LA
- Address: 11870 Santa Monica Blvd, Suite 105, Los Angeles, CA 90025
- Phone: [ask Aaron]
- Email: [ask Aaron]
- Ship-to: same as billing by default
- Shipping estimates are to ZIP 90025

Vendor-specific values (account number, rep name and email, other contacts, last PO number) come from Aaron or from what he has shared in the conversation. For Prime Line: account [ask Aaron], rep [ask Aaron]; add other Prime Line contacts as they reply. Never reuse North Columbus's account number or rep. Prime Line warehouses: 202 Hyatt Street, Gaffney, SC 29341 and 1100 Boston Avenue, Bridgeport, CT 06610. Say where each such value came from so he can correct it; never guess one.

## 3. The page

One self-contained HTML artifact titled `<Vendor> Order Form`. Show a version tag beside the page heading (e.g. `v1.0001`, element id `pagever`). Every time the page is changed and republished, raise the last digits by one (v1.0001 -> v1.0002 ...) and say the new version in the report. Follow the `artifact-design` skill if available; keep the look of the Prime Line form so the shop's pages match.

**Guide (top, collapsible, MINIMIZED by default).** Plain steps for the order process (including filling in and attaching the vendor's PO form), the list of what every order email must include, the rules that cause delays (cutoff, date rule, art and order in the same email, setups and run charges per extra color or location, proof timing, production times), artwork requirements, and rush rules. Show email addresses as selectable text. Link the vendor pages the rules came from in the footer, with the date read.

**Form (left) and the finished email (right, sticky).** Sections in this order:

1. *What are you sending?* Estimate request or Purchase order, plus checkboxes for 24-hour rush, self promo (if the vendor has such a program), request a proof, and Revised request (shows a "What changed" box). P.O. number, vendor quote number, Send to (orders address, rep, other known contacts, rush inbox), and Cc.
2. *Company billing information.*
3. *Options* (estimate) or *Items* (purchase order): starts with ONE blank entry (no item number). The add button reads "Add 2nd option", "Add 3rd option" ... ("item" on a purchase order) and hides at six. Each entry has Remove and, after the first, "Make option 1".
4. *In-hands date*, with an optional alternate date and reason.
5. *Shipping instructions:* ship to billing address by default, ship method (UPS services, FedEx Ground, best way, and Customer pickup where the vendor allows it), optional shipping account number, then the Boxes and weight table.
6. *Artwork and notes*, then a *For the PO form* block: designer contact, setup fees total, shipping estimate, two labeled other charges (e.g. run charge, PMS match), and vendor contact/quote date.

Right column: a *Before you send* checklist, then To, Cc and Subject as selectable text, the email body in a `<pre>`, Copy email text, Copy To, Copy subject, Copy Cc and Clear the form buttons, and a *Download filled PO form (Excel)* button.

Below the form: a collapsible *Pricing reference* (net costs; closed by default; its summary tag reads "Employees only") and the *Customer quote* section.

## 4. Standing rules for these forms

Apply all of them to every vendor form unless Aaron says otherwise.

**P.O. number**
- Mandatory in both modes. Starts empty; "N/A" is not accepted.
- An information bubble (a small "i" beside the label, shown on hover and focus) reads "Copy the order number here". Use the same text as the field's placeholder.
- The P.O. number goes in the subject line on estimates as well as purchase orders.

**Mandatory fields**
- Every field in an option or item is required: item number, item color, quantity, imprint method, imprint color, imprint location, art instructions.
- Price each is required on a purchase order and hidden on an estimate (an estimate is the request for the price).
- Every billing field is required: company, street, city/state/ZIP, phone, vendor account number, your name, your email.
- Mark required fields with a red asterisk, give empty ones a red border, and name each missing field in the checklist.
- New fields added later are optional with defaults that keep the old behaviour, so updates never change how staff use the form.

**Defaults**
- Your email: the store email (section 2)
- Imprint location: "Standard location", with an information bubble saying it defaults to standard location and to update as needed
- Art instructions: "Standard"
- Number of imprint colors and locations: 1; PMS colors blank
- Cc: the vendor rep, editable; drop the rep from Cc when the rep is also the To address
- Defaults apply to new entries and survive Clear the form

**Item number search**
- Item number is a type-ahead (datalist) of the vendor's catalog: item number plus name, built from the vendor's product sitemap. Typing part of a number or name finds it; numbers not in the list are still accepted but shown in amber and noted in the checklist. Show the item name under the field. Normalize to upper case. State the catalog size and date read under the options.

**Imprint details**
- Each entry also has Number of imprint colors, Number of locations, and PMS colors. When colors or locations exceed 1, or PMS is given, add those lines to the email.
- Checklist reminders: imprint color that matches the item color (e.g. white on white won't show); more colors listed than the color count; colors x locations = expected setups and run charges.

**Estimates and revisions**
- Estimates open with "Please provide us with an estimate for total price including shipping for these items. Please confirm stock for the requested color(s)."
- Revised request: email starts with "REVISED ESTIMATE REQUEST - same P.O. number as before. What changed: ..." and the subject starts "REVISED - ". Remind staff to fill in what changed.

**In-hands date check**
- Warn (reminder, not error) when the in-hands date is earlier than order entry (1 business day) + proof (1-2 days if requested) + production (5 business days standard, 10 for YETI) + transit for the chosen service. Rush: next business day plus transit. Transit is from the vendor warehouse to ZIP 90025 (cross-country from SC/CT, so ground is several business days).

**24-hour rush**
- Ticking rush applies the vendor's rush rules rather than only warning about them.
- Rush is allowed on an estimate. A rush estimate may list several options, goes to the rep or the orders address (not the rush inbox), and asks the vendor to confirm stock, rush eligibility and the price including the rush charge.
- A rush purchase order follows the vendor's limits. For Prime Line: one item, sent to the rush address (locked), ship-to locked to billing (no drop ships), no proof, methods limited to screenprint, pad print and laser engraving, rush charge stated in the email. In both rush modes, limit imprint methods, switch the proof off, and flag any entry with more than one imprint color or location.
- When a rush purchase order narrows to one item, set the other entries aside rather than deleting them, list them under the rush item with a "Use this one for rush" button that swaps one in, and restore them all when rush is unticked or the mode returns to estimate.
- Show a notice while rush is on that states the rules in force, including the ones the form cannot check (in-stock item, account on terms, cutoff time).

**Shipping**
- Store each catalog item's box specs (quantity per box, box L x W x H, full-box weight) from the vendor's product data, and show a Boxes and weight table: boxes per item, size, weight, dimensional weight (L x W x H / 139), totals, and a note when over 10 boxes.
- Under each option, show the estimated shipping to 90025 for the chosen service: boxes x per-box rate = total, and the cost per item. Rates are the vendor's own estimator for one full box (Prime Line prices every box the same, full or partial), saved with the date, plus a link to the product page's estimator for today's rate. Do NOT add a per-box handling fee: Prime Line's quoted freight excludes it (North Columbus checked against a real quote from Gaffney, SC: 8 boxes TT032 = $286.24 both ways). Never reuse North Columbus's Ohio rates.
- Collect rates SLOWLY (a few requests at a time with pauses). Prime Line's rate service returns "Too Many Requests" when pushed; stop, and leave unrated items with the estimator link.
- "Copy box details" puts one line per box on the clipboard, and an "Open Pirate Ship" link opens ship.pirateship.com; show the vendor warehouse addresses as the ship-from. Prime Line does not accept prepaid labels: the option is "Customer pickup (Big Frog arranges the carrier)", whose email asks for the ready date, pickup address, box count and each box's dimensions and weight.

**Customer quote section**
- A box to paste the vendor's reply, prefilled with a real example, and a Read button. Parse both formats seen so far: one rep's ("Option 1:", markdown product link giving the item number, "Color-", "QTY", "Price- $x net each", "Set Up- Laser Engrave- $48.00 net", "Production Time-") and a customer-success reply's ("EQP pricing - $x NET", "2 setups - $48", "Run charges - $0.44 per piece", "PMS match is $32", "UPS ground - $x shipping estimate", "Total - $x plus shipping", signature "Name | Title" as the quoting contact). Stop reading at the first quoted earlier message ("From:"/"Sent:"). Replace North Columbus's example with a West LA reply once one exists.
- Each option is a collapsible card, MINIMIZED by default. Its one-line summary shows the option name, quantity, cost each and the price each at Aaron's margin. Cards he opens stay open while he edits (remember open state across redraws); reading a new reply minimizes them all. Remove sits inside the card, next to "Use this option in the purchase order".
- Each option card has editable item number, color, quantity, net each, setup, run charge per piece, PMS match with an Include checkbox, the vendor's total (before shipping), and a shipping override (otherwise the saved estimate).
- Cost table per option: product, setup (+PMS when included), run charges, shipping, total cost, each with total and per item.
- Margin rows sorted from highest to lowest: 60%, 50%, Aaron's typed margin (default 40%, marked "(your margin)"), 30%, 20%, 10% (no duplicate when his margin equals one of them; a margin not in the list sorts into place). Each row shows customer price total and each, and "Your profit at X%". Margin applies to product, run charges and setup; shipping is passed through at cost. Prices round up to the cent.
- Check the vendor's total against the line items and warn on a mismatch, suggesting the likely cause (e.g. setups counted as a total instead of each, PMS included). When the vendor writes "N setups - $X", count $X each and say so.
- "Use this option in the purchase order" copies item, color, quantity, price, setup, run charge (other charge 1), PMS (other charge 2), shipping and the quoting contact into the purchase order and the PO form fields.
- The customer-facing quote text (with Copy) shows shop name, each option's price each and total (setup and shipping built in, or as separate lines when ticked), production time plus shipping time, and "Prices do not include sales tax." It never shows net cost.

**Filled PO form download**
- Embed the vendor's PO template (for Prime Line: the Big Frog Franchise Group PO, extended to 4 item rows, with West LA's store details filled in in place of North Columbus's) as base64; on click, load ExcelJS 4.4.0 from cdnjs, fill it, keep the logo, formatting and formulas, set fit-to-one-page and recalculate on open, and save as "Prime Line PO <P.O. number>.xlsx" via the `downloads` capability (fall back to a normal browser download when the page is opened from the shared drive).
- Template header cells to set for West LA: F6 store name, F7 street, F8 city/state/ZIP, F9 phone, K7 store email, K8 Prime Line account number.
- Cells (Prime Line template): PO# E4, order date M3 (today), in-hands M4, designer contact M6; item rows 12-15: brand B (YETI or Prime Line), item number and name C, color D, quantity in the OS column K, price each L; setup fees N16; other charges L17/N17 and L18/N18 with their labels; shipping estimate N19; total N20 = items + setup + other charges + shipping; imprint method/color/location M22-M24 ("See each item below" when they differ); art instructions J25; notes J26 (per-item imprint details, colors/locations/PMS, art files, proof, quote # and contact, REVISED note, ship method or pickup, ship-to, rush, self promo, notes).
- Only in purchase order mode, only with a P.O. number, and at most 4 items (otherwise tell staff to split the order). The checklist reminds staff to attach the downloaded PO form and the artwork.
- The blank template lives at [ask Aaron where the store keeps it]\Prime Line PO - Big Frog West LA.xlsx; the guide says where it is for filling by hand.

**The email**
- Plain text, in the vendor's field order, in the format of Aaron's example: billing information, P.O. number, each option or item with its fields, the in-hands date under its own clear heading, shipping instructions, artwork and proof, "Purchase order form: Attached" on purchase orders, notes, sign-off.
- The checklist treats missing required items as errors and vendor rules (cutoff time, art format, timing, color checks) as reminders. When nothing required is missing it says so.

## 5. Limits of the page

- It cannot send email. `mailto:` links are unreliable inside an artifact, so show addresses as text with copy buttons and tell staff to paste into Outlook and attach the artwork and PO form there.
- It does not save what is typed. Say so in the footer.
- The vendor's estimator and site cannot be called from the page (no CORS), so catalog, box specs and rates are snapshots with dates; refresh them on request.
- The PO download needs internet (it loads ExcelJS).
- The checklist warns; it does not block copying. If Aaron asks for a hard stop, disable the copy buttons until nothing required is missing.
- Copy buttons call `navigator.clipboard.writeText` inside the click handler and fall back to selecting the text.

## 6. Check before publishing

Run the page in a headless browser (Playwright with the pre-installed Chromium; route the cdnjs ExcelJS URL to the local npm copy) and confirm, with no script errors:
- No North Columbus details remain anywhere (search for "Columbus", "Powell", "43065", "614-", "609718" and their Prime Line contacts)
- The guide and the customer quote cards start minimized, and opened cards stay open while editing
- The form opens with one blank option and the add button labels and six-option limit work
- Estimate and purchase order modes each flag the right missing fields
- Rush on an estimate keeps all options; rush on a purchase order narrows to one, locks the address, and the swap buttons work; unticking rush restores everything
- Shipping lines and the box table match the saved rates (spot-check one against the vendor's estimator)
- The customer quote reads both reply formats, totals add up, the margin rows are in order (60 to 10), and the customer text contains no net prices
- The PO download produces a file whose cells and recalculated total are right (check with openpyxl after LibreOffice recalculation) and that prints on one page
- The body does not scroll sideways at phone width

If a check fails, fix it before publishing. Do not report a behaviour as tested unless it was run.

## 7. Save and report

After publishing, also save the page to the store's shared folder as <Vendor> Order Form.html, if Aaron wants a copy there, archiving the old copy first:
1. Save the current copy, unchanged, to an `Archived` folder in that same location as `<Vendor> Order Form v<old version> <YYYY-MM-DD HHMM>.html`, and confirm it is there with the same size.
2. Save the new version over `<Vendor> Order Form.html`.
3. List the folder and confirm the size and time match before saying it is saved. Never delete archived copies.

Tell Aaron, briefly: which vendor pages the rules came from, anything added that his example lacked, every pre-filled value that came from somewhere other than him (account number, rep, last PO) so he can correct it, any rule that could not be found, and what was tested. The page is private until he shares it with staff.
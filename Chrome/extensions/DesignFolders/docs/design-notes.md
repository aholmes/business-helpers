# Handoff: CoreBridge → design-folder Chrome extension

Started 2026-11-12. Section "Session 2" records Aaron's answers and what the real folders look like. Proposal and remaining questions are at the bottom.

## Goal (Aaron's words)
"A Chrome extension to link an EST or ORD page in CoreBridge to a location on disk for the related design assets."

## Known facts
- **CoreBridge web app:** https://evo.corebridge.net. Estimates are EST-xxxx and orders are ORD-xxxx. An estimate that converts keeps its number (EST-1315 → ORD-1315), and a paid order becomes INV-xxxx with the same number. The extension needs to get the job number from the URL or the DOM.
- **Two CoreBridge APIs:**
  - **Developer API:** `https://developer-api.corebridge.net/api/v1/api/`. Needs an APIM key plus Bearer, reached only through the credential proxy MCP (`call_with_credentials`). `order/{id}` / `estimate/{id}` with `orderlinklevel=Full` return the EST↔ORD links.
  - **Internal API:** evo calls `https://api.corebridge.net/api/` with the user's bearer plus `x-cb-bid: 692`. The extension would read the DOM or use the page session, not a stored secret.
- **Computers:** Windows 11 workgroup PCs DESIGNA, DESIGNB, OFFICEA, PRINTERGTX, plus aaron-xps. DESIGNB, OFFICEA and PRINTERGTX share a duplicate SID, so SMB auth between them breaks.
- **Designers:** James Gardner. Christopher Marino is on leave.

## Technical constraints
- A web page can't open a local folder, and Chrome blocks `file://` on https pages.
- Opening a real Explorer window or creating folders needs **Native Messaging**: a host exe plus an HKCU registry key. That is the standard route. A custom URL protocol is the nonstandard alternative.
- An https link to the SharePoint/OneDrive web view needs no helper, but it opens the browser, not Explorer or Illustrator.
- Manifest V3, loaded unpacked or force-installed by policy.

## Session 2 (2026-11-12): Aaron's answers
- **Storage:** OneDrive for Business, synced locally. Example: `C:\Users\Aaron Holmes\OneDrive - Coqui Couture LLC (1)\Documents\Pending\Hoenig, Delaney 2026-10-30\Customer Artwork`
- **Naming:** `<Customer or project name> <YYYY-MM-DD>` under one of `Documents\Pending`, `Documents\Production` or `Documents\Archive`. Folders move between these stages.
- **Click when missing:** create the folder, then open it.
- **UI:** a button injected on the EST/ORD page.

## Session 2: what the real folders show (read-only listing, about 200 job folders)
- **No job numbers in folder names.** The only exception is `Pending\Silber, Jamie 2026-10-27`, which holds two orders in subfolders `ORD 1254` and `ORD 1284`. So one folder can cover several orders.
- **Date formats vary:** mostly `YYYY-MM-DD`, but also `10-16-2026`, `08-27-2026`, `2026-10-5`, `Name, 2026-10-12` (stray comma), and some names with no date (`Club De Combat`, `Store`, `Lizzy Aaron 12ft Skeleton`).
- **Same customer, several folders:** `Napoli, Caitlyn` has 2026-10-29 in Archive and 2026-10-30 in Pending. `Frederic, David` appears in Production (`- The Well Club`) and in Archive. `Oak Park 2026-10-31` and `Oak Park 2026-10-31-1` are both in Pending.
- **Name patterns:** `Last, First` for people, the org name for businesses, and mixes like `YMCA - Clifton, Nico` or `Vaysman, Greg - vinyl sign`.
- **Subfolder names vary:** `Customer Artwork`, `Artwork`, `Mockup`/`Mockups`, `Print Ready`/`Ready to Print`, sometimes `Notes` or `XCEL Files`. There is no job-folder template under `Documents\Templates` (it holds Illustrator, platen and sign templates only).
- **Consequence:** the folder can't be worked out from the ORD number. Name-plus-date matching is fuzzy and turns up more than one candidate for repeat customers. The number→folder link has to be **stored**, and it has to survive moves between Pending, Production and Archive.

## Proposed design (draft, not agreed)
1. **Content script** on evo EST/ORD pages reads the job number, customer/company name and date from the DOM, then injects a "Design folder" button.
2. **Native Messaging host** (C# single-file exe, so no Python install is needed on store PCs) is configured with the OneDrive `Documents` root for that machine. It can be auto-detected from the `HKCU\Software\Microsoft\OneDrive\Accounts\Business1\UserFolder` registry value.
3. **Lookup:** the host scans `Pending`, `Production` and `Archive` (one level, plus one level of subfolders for multi-order folders like Silber) for a link marker matching the job number. If it finds one, it opens Explorer there.
4. **No link yet:** the button shows fuzzy candidates by customer name, newest first. The user picks one, or clicks **Create new**, which makes `Pending\<Name> <YYYY-MM-DD>\` with the standard subfolders. The host then writes the link and opens Explorer.
5. **Link storage options:**
   - (a) a small hidden marker file in the job folder, e.g. `.bfjob-1315`, which moves with the folder and syncs through OneDrive
   - (b) the number in the folder name, e.g. `Hoenig, Delaney 2026-10-30 #1315`
   - (c) a shared JSON index. Fragile when folders move, so not preferred.
6. Read-only toward CoreBridge. The extension writes only to the local OneDrive folders.
7. Optional backfill script: match existing folders to recent orders by name and date (CoreBridge GET only), produce a review list, then write markers after approval.

## Remaining questions
1. Link storage: marker file, number in the folder name, or both?
2. How do DESIGNA and the other PCs reach these folders? Is each signed in to Aaron's OneDrive, or using a shared folder or "Add shortcut to My files"? This decides the root path per machine.
3. Standard subfolders for a new job: which names? Observed: Customer Artwork / Artwork / Mockups / Print Ready.
4. Date in a new folder's name: the date the folder is created, or the EST created date from CoreBridge?
5. Name source: company name when present, otherwise `Last, First` of the contact?

## Standing rules (also in project memory)
- CoreBridge is read-only: GET only unless Aaron explicitly says otherwise. The extension must not write to CoreBridge.
- No plaintext secrets in requests, code or chat. Use the credential proxy or KeePass.
- ClickUp tasks Claude creates or updates get a "Created/Updated by Claude: <why>" comment (free plan, about 100 calls a day).
- Don't tell Aaron what to do. Tag nonstandard suggestions.
- .NET: latest high-level packages only, and don't pin transitive dependencies.

## Related project docs
- `claude/handoff-2026-10-04.md`: credential proxy, CoreBridge API pattern, ClickUp sync rules.
- `claude/tools/`: proxy server, setup script, cb_fetch.py.

# Handoff: all software Claude has written for Big Frog West LA (as of 2026-12-04)

For a new chat, especially one started from the Claude app running **inside WSL2 on OfficeA**. That chat can reach `/home/aholmes/business-helpers/` directly. Chats started from the Windows app cannot: `\\wsl.localhost` is blocked, and their shell is a separate sandbox. An existing chat stays tied to the app it started in.

Replaces `claude/handoff-stockroom-repo.md`.

---

## 0. Standing rules (apply to all of it)

- **CoreBridge is read-only.** GET only; never POST/PUT/PATCH/DELETE unless Aaron explicitly says so.
- **Secrets:** no plaintext secrets in code, requests, commits, logs or chat, and never ask Aaron to paste one. Secrets live in the KeePass vault (`Documents\Tools\Database.kdbx` in the business OneDrive), reached through the credential proxy, `cb_fetch.py`, or .NET user-secrets/env vars.
- **Dependencies:** no tech debt. Current LTS runtimes, the latest high-level packages, and no pinning of transitive dependencies.
- **ClickUp:** free plan only. Every task Claude creates or updates gets a "Created/Updated by Claude: <why>" comment.
- **Store email:** may be read, but unread mail must stay unread.
- **Working with Aaron:** don't tell him what to do. Tag nonstandard or experimental suggestions. Never invent data mappings; put guesses in comments and ask.

---

## 1. Stockroom (inventory + gift cards + purchase sheets)

- **What it is:** an ASP.NET Core (.NET 10) app, `src/Stockroom.Api` with `wwwroot` pages and `tests/T`.
  - Data: SQLite via EF Core (schema v5).
  - Auth: Microsoft.Identity.Web.
  - Pages: `index.html` (inventory), `giftcards.html`, `purchase.html`.
- **Where:** OfficeA, WSL2, `/home/aholmes/business-helpers/Applications/stockroom-api/`.
- **Git:** not yet under version control (to check). GitHub isn't connected to Claude, so there's no remote yet.
- **Purchase sheets feature** (built 2026-11-14, documented in `claude/stockroom-purchase-sheets.md`):
  - `Purchasing/`: PdfTable, InvoiceParser, CoreBridge (GET-only client with 429 retry), Matcher, SheetWriter (ClosedXML), PurchaseData, PurchaseEndpoints.
  - Tables: PurchaseLines, CbColors, StyleBrands.
  - CoreBridge credentials: `CoreBridge:SubscriptionKey` / `CoreBridge:Token`, set through user-secrets in dev or env vars `CoreBridge__…`.
  - That doc says the "Purchase sheets" nav link still needed adding to `giftcards.html`; unverified.
- **Planned next:**
  1. Git baseline: `git init` if needed, plus a .NET `.gitignore` covering bin/, obj/, *.user, *.db if data shouldn't be tracked, and anything with secrets. Commit the current state. Ask Aaron whether he wants one repo for all of `business-helpers` or one per app.
  2. Add a `CLAUDE.md` holding the rules in section 0.
  3. **Production label in Stockroom.** Aaron wants it here, not only in the extension. The spec is in section 2 and the working JS version is in the source zip. It needs a CoreBridge job lookup (order/estimate + contact) like `cb_job.py`, and a printable page at 292.233×431.379 pt.

## 2. Design-folder Chrome extension + Windows helper ("designfolders")

- **Purpose:**
  - A button on CoreBridge EST/ORD pages opens the job's design folder in the business OneDrive (`Documents\Pending|Production|Archive`), or creates `Pending\<Company or "Last, First"> <EST created yyyy-MM-dd>` with Customer Artwork / Artwork / Mockups / Print Ready.
  - The folder is linked to the job by a hidden marker file `.bfjob-<number>` inside it, so the link survives moves between stages.
  - Decision history: `claude/handoff-design-folder-extension.md` and `…-session3.md`.
- **Source:** it existed only in a cloud session workspace. It's now in **`claude-software-src.zip`**, which was sent to Aaron in chat on 2026-12-04 and is meant to be copied into `business-helpers`.
  - `designfolders/host/`: C# .NET 10 single-file Native Messaging host `com.bigfrogwestla.designfolders`.
    - Commands: ping, find, open, link, unlink, create, job.
    - `job` shells out to `%USERPROFILE%\claude-tools\.venv\Scripts\python.exe -I %USERPROFILE%\claude-tools\cb_job.py <kind> <id>`. Those paths can be overridden in config.json (`python`, `cbJob`). The helper never holds CoreBridge keys.
  - `designfolders/extension/`: MV3.
    - Fixed ID `daogeafoecdhamafikgfnpilogmdomif`. The ID comes from the `key` in manifest.json; `keys/pub.der` and `keys/id.txt` are included.
    - The private `extension-key.pem` was deliberately left out. It's only needed to pack a .crx, and a new one can be made if needed, which would change the ID.
    - The button floats bottom-right until the CoreBridge page layout is mapped (`BFJob.anchor()`).
  - `designfolders/extension/label/`: the **production label**.
    - Editable preview in a new tab, printed at 4.06×5.99 in.
    - Background is the store's PRODUCTION LABEL.ai with its placeholders removed (`bg.svg`).
    - Fields:
      - `Last, First` (becomes `Last, F.` if it would print under 22 pt)
      - due date mm/dd/yyyy in store time (from CoreBridge `ProductionDue`, which is UTC)
      - project name from Description, uppercased, auto-fit to at most 3 lines, abbreviated only when needed (T-SHIRTS→TEES, LONG SLEEVE→LS, EMBROIDERED→EMB, AND→&)
      - EST/ORD number, digits only
    - Font: Swiss 721 Heavy if installed, otherwise the bundled Inter Black (OFL).
  - `designfolders/tools/cb_job.py`, also in the project at `claude/tools/cb_job.py`: GETs order|estimate/{id} plus contact/{id}. Returns number, description, company, IsAdHoc, First/Last, createdISO and dueISO.
  - `designfolders/tests/test_host.py`: 43/43 passing on 2026-11-19. Also verified end-to-end in headless Chrome against a fake CoreBridge page.
- **Not done:**
  - `Install.cmd` for the helper (HKCU `NativeMessagingHosts` key plus host manifest) and an uninstaller.
  - Add `cb_job.py` to `$ToolFiles` in `Setup-ClaudeTools.ps1`.
  - win-x64 publish and a packaged zip.
  - Map the real CoreBridge page for a button anchor.
  - Other store PCs reach the folders through a shared folder / OneDrive shortcut. The host's root path per machine is auto-detected from `HKCU\Software\Microsoft\OneDrive\Accounts\Business1\UserFolder`.

## 3. Credential proxy + store tool kit (Windows, per computer)

- **Files** (saved in the project under `claude/tools/`): `credential_proxy_server.py`, `Setup-ClaudeTools.ps1`, `Install.cmd`, `cb_fetch.py`, `cb_garments.py`, `make_purchase_sheet_template.py`, `build_purchase_sheet.py`.
- **How the proxy works:** it's a local MCP server inside the Claude desktop app. It reads the KeePass master password from Windows Credential Manager (service `BigFrogVault`, name `Claude_IntegrationKeys`), opens the vault in memory, and injects headers.
  - Tools: `list_vault_entry_titles`, `call_with_credentials`.
  - CoreBridge inject: `{"Authorization": "Bearer {evo.corebridge.net:password}", "Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}`.
- **Installed on:** OfficeA and aaron-xps (Windows apps).
  - It hasn't been checked whether the proxy works from the **WSL2 Linux app**. The script and the Credential Manager dependency are Windows-only.
  - From WSL, Stockroom uses its own user-secrets instead.
- **Runbook:** setup, the API reference, code tables and the mapping rules are in `claude/purchase-sheet-runbook.md`. The setup history is in `claude/handoff-2026-10-04.md`.

## 4. Purchase-sheet workflow (Claude-driven)

- **Skill:** `supplier-invoice-to-orders` (Aaron's account skill). It turns an S&S invoice/confirmation or a SanMar order summary into `YYYY-MM-DD.xlsx`, mapped to CoreBridge.
  - Format: table "Orders", A–L, print area A:L, one page wide.
  - Supplier field: "S&S" or "SM". For SanMar, Order = the summary reference number and Invoice is left blank until there's an invoice.
- **Helpers in the zip** (`ps/`):
  - `tpl.py`: template plus `set_print`.
  - `g.py`: prints the garments from a saved CoreBridge order JSON, as `c<colorID>/<size>x<qty>`.
  - The daily build scripts (`buildMMDD.py`) are one-offs and weren't kept.
- **Sheets built:** 11/18, 11/21, 11/23, 11/24, 11/25, 12/01, 12/02.
- **Color IDs learned since the runbook** (✓ = confirmed by a purchase):

  | ID | Color | Status |
  |---|---|---|
  | c1679 | B+C 3001 Evergreen | ✓ |
  | c3098 | 3001CVC Athletic Heather | ✓ |
  | c1756 | 3001 Oxblood Black | ✓ |
  | c4986 | Q-Tees Q125800 Natural/Navy | ✓ |
  | c3746 | Hanes 5180 Deep Forest | assumed |
  | c5113 | K200/LK200 River Blue Navy | assumed |
  | c3064 | 3001 Solid Athletic Grey | assumed |
  | c5676 | NKFB5677 Valor Blue | assumed |
  | c5798 | CP90L Athletic Orange | assumed |
  | c4183 | IND4000 Black | assumed |

  - c1711 / c1747 / c3058 / c3009 / c1625 are the five other ORD-1414 Gala colors (Soft Cream, Mustard, Sage, Chestnut, Olive). Which ID is which isn't known.
  - Unknown: c5904 (DT6065, ORD-1388).
- **Rule added 2026-11-21:** before labeling a line STOCK or unmatched, check every open order regardless of its number.

## 5. Other things

- **Vendor order form:** an account skill (`vendor-order-form`) that builds a how-to-order guide plus a web form that writes the estimate/PO email.
- **QR Studio:** an older self-contained HTML vCard/URL QR generator, published on aaronholmes.net. Not part of `business-helpers`.

## 6. Open items as of 2026-12-04

- Stockroom git baseline, `CLAUDE.md`, and the production label port (section 1).
- Designfolders packaging and install steps (section 2).
- Does the credential proxy work from the WSL2 app? Is GitHub connected for a remote?
- Orders to watch from the 12/02 check:
  - ORD-1388 needs 100 DT6065 (color c5904), due 12/15.
  - ORD-1085 recital has 3000/3000B Mint Green on two identical 65-piece lines (possible duplicate), due 12/5.
  - ORD-1211's 4 Nike caps aren't tagged as ordered.

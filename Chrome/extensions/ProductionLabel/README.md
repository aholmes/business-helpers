# Big Frog Production Label

A Chrome extension for CoreBridge (evo.corebridge.net). On an order or estimate page it adds two buttons, bottom right:

- **Print label + invoice** (on estimates: **Print label + estimate**). One press prints the 4 × 6 production label on the label printer and the CoreBridge invoice or estimate on the office printer, with no print dialogs. Shortcut: **Alt+Shift+P**.
- **Label…** opens the label page to check or edit the label first. From there, **Print label + invoice** prints both with your edits, and **Print label** uses Chrome's print dialog as before. The toolbar icon and **Alt+Shift+L** do the same.

The **×** next to them hides both buttons on every CoreBridge page; the shortcuts and the status messages still work. To bring them back, right-click the extension's toolbar icon → **Show buttons on CoreBridge pages**.

If the page is missing anything the label needs (customer, project name, or an order's due date), the one-press button opens the label page instead of printing, so you can fill it in. Estimates have no due date in CoreBridge, so their labels print with the date blank.

The one-press printing needs the **Big Frog Print helper** (in `helper\`), a small Windows program. Without it, **Label…** and **Print label** still work.

## How it works

1. The extension reads the customer, project name, due date and number from the CoreBridge page (`extract.js`). It only reads the page.
2. It opens CoreBridge's own document preview for the job in a background tab (the same page as **Documents → Invoice → BF Invoice**, or **Estimate → BF Estimate**). When CoreBridge's server sends that page the PDF, the extension keeps a copy (`docgrab-main.js`, `docgrab.js`) and closes the tab. It doesn't read or use your CoreBridge login.
3. It hands the label details and the PDF to the helper. The helper draws the label from its own copy of the label page with a headless Chrome (or Edge), then prints the label and the document with SumatraPDF.

The document templates are set in `background.js` (`DOCS`): invoice = report type 3, document 1034 ("BF Invoice"); estimate = report type 1, document 1032 ("BF Estimate").

## Install or update

On each PC, for the Windows user who prints:

1. Double-click `Install-ProductionLabel.cmd` (in `install\`). It can be copied to a PC by itself: it uses `ProductionLabel.zip` if that is in the same folder, and otherwise downloads the latest one from GitHub.
2. Pick the label printer and the invoice printer when it asks.
3. The first time, follow the steps it prints to add the extension in Chrome (**Load unpacked**; the folder path is already copied). This is once per Chrome profile, and has to be done by hand because Chrome doesn't let an installer add an extension from outside the Web Store on an unmanaged PC. Remove any older copy of the extension first.

To update, run it again, then close every Chrome window and reopen Chrome.

It keeps the extension in `%LOCALAPPDATA%\BigFrogPrint\extension`; Chrome stops loading it if that folder is moved or deleted.

### Release a new version

1. Raise `version` in `manifest.json`.
2. If the helper's C# changed, rebuild its exe.
3. Run `python install\build_package.py`, then commit and push the new `ProductionLabel.zip`.

## Install by hand (for development)

### 1. The extension

1. Chrome → `chrome://extensions` → turn on **Developer mode** (top right).
2. **Load unpacked** → choose this `ProductionLabel` folder. If an older copy is listed, remove it first.
3. Its ID should be `knfmpogfokngnbjhomhlakcmecgjgbjj` (fixed by the `key` in `manifest.json`; the helper only answers that ID).
4. Refresh any open CoreBridge tabs.

### 2. The print helper (once per PC)

1. Double-click `helper\Install-PrintHelper.cmd`.
2. If SumatraPDF isn't installed, it offers to download the portable version from sumatrapdfreader.org.
3. Pick the label printer and the invoice printer from the list. The Brother HL-L2405W is suggested for invoices.
4. Optionally print a test label.

It installs to `%LOCALAPPDATA%\BigFrogPrint` for the current Windows user (no admin needed) and registers with Chrome and Edge. Re-run it to change printers or update.

**Settings** are in `%LOCALAPPDATA%\BigFrogPrint\config.json`:

| Setting | Default | |
|---|---|---|
| `labelPrinter`, `documentPrinter` | chosen in setup | Windows printer names |
| `labelPrintSettings` | `noscale` | SumatraPDF `-print-settings` for the label. The label PDF is exactly 4 × 6 in; the label printer's default paper should be 4 × 6. |
| `documentPrintSettings` | `fit` | for the invoice/estimate, e.g. `fit,duplex` or `fit,2x` |
| `sumatraPath`, `browserPath` | found automatically | |
| `keepLast` | `true` | keeps the last job's PDFs in `last\` for a reprint or to check a problem |

The helper logs each job to `helper.log` in the same folder. From a command prompt in that folder:
`BigFrogPrintHelper --ping` shows what it found; `BigFrogPrintHelper --test-label` prints a sample label.

## Files

| | |
|---|---|
| `manifest.json`, `background.js`, `content.js`, `extract.js` | the extension |
| `docgrab-main.js`, `docgrab.js` | copy the PDF from the document preview tab the extension opens |
| `label\` | the label page (also copied to the helper, which draws labels with it) |
| `helper\` | the print helper: C# source, `Install-PrintHelper.cmd`/`.ps1`, and the built `dist\BigFrogPrintHelper.exe` (not in git; `dotnet publish -c Release -r win-x64 -o dist` rebuilds it) |
| `install\` | the one-step installer, `ProductionLabel.zip` (the extension and the built helper), and `build_package.py`, which makes the zip |
| `keys\` | the extension's public key and ID. The private key is not kept or needed for loading unpacked. |

# Session 3 (2026-11-16 to 11-19): v2 built, plus production label
**Decisions (Aaron):** Native Messaging (replaces v1 bfexplorer: protocol); link = hidden marker file `.bfjob-<number>`; other PCs reach folders via shared folder / OneDrive shortcut; new folder = `Pending\<Company, or contact "Last, First" if ad-hoc> <created date yyyy-MM-dd>` with Customer Artwork / Artwork / Mockups / Print Ready. **Data source (11-19): helper + KeePass vault**, not the page DOM.

**Code** (session workspace `/home/claude/designfolders/`, not yet packaged):
- `host/` C# .NET 10 single-file host `com.bigfrogwestla.designfolders`; commands ping, find, open, link, unlink, create, **job**. 43/43 tests (`tests/test_host.py`).
- `job` runs `%USERPROFILE%\claude-tools\.venv\Scripts\python.exe -I %USERPROFILE%\claude-tools\cb_job.py <kind> <id>` (paths overridable in config.json: `python`, `cbJob`). The helper never holds CoreBridge keys.
- `claude/tools/cb_job.py` (saved in project): GET order|estimate/{id} + contact/{id}; returns number, description, company, IsAdHoc, First/Last, createdISO, dueISO (Dates → `ProductionDue`, UTC).
- Extension: fixed ID `daogeafoecdhamafikgfnpilogmdomif`; `job.js` reads via the helper (no DOM scraping); button floats bottom-right until the CB page layout is mapped (`BFJob.anchor()`).
- **Production label** (`extension/label/`): "Label" button → new tab with editable preview, prints at the artboard size 292.233×431.379 pt (4.06×5.99 in). Background = PRODUCTION LABEL.ai with the 4 placeholders removed (bg.svg). Fills: `Last, First` (→ `Last, F.` if it would print <22pt), due date mm/dd/yyyy in store time, project name from Description (uppercased; auto-fit up to 3 lines; abbreviates T-SHIRTS→TEES, LONG SLEEVE→LS, EMBROIDERED→EMB, AND→& … only when needed), number digits only. Font: Swiss 721 Heavy if installed, else bundled Inter Black (OFL).

**Still to do:** Install.cmd for the helper (HKCU NativeMessagingHosts key + host manifest), add `cb_job.py` to `$ToolFiles` in Setup-ClaudeTools.ps1, win-x64 publish, uninstaller, package zip, map the CB page for a button anchor. Verified end-to-end in headless Chrome with a fake CB page and fake cb_job.

# Handoff – Oct 4, 2026 (moving to a laptop-linked task)

**First thing in the new task:** do "Step 0 – Credential proxy on this computer" below before any CoreBridge work.

## Standing rules
- Never write to CoreBridge unless Aaron explicitly says so (read-only API use).
- Every ClickUp task Claude creates or updates gets a comment: "Created/Updated by Claude: <why>".
- Free ClickUp plan only; connector limit ~100 calls/day.
- Store email: Claude may read unread emails but they must stay unread afterward.
- Read page text, not screenshots, when verifying text in a browser.
- Never put plaintext tokens, keys or passwords into requests or chat. All secrets go through the credential proxy, which reads them from KeePass locally. Never ask Aaron to paste a password or token into the chat; he types the KeePass master password only into the setup script's hidden prompt.

## Step 0 – Credential proxy on this computer
The proxy is a small local MCP server that runs inside the Claude desktop app on each computer. It reads the KeePass master password from Windows Credential Manager, opens the vault in OneDrive, and adds secrets to outbound HTTP requests, returning only the response. Each computer needs its own install. The laptop is aaron-xps; officea is the store computer and already has it.

1. **Check whether it's already there.**
   - Look for credential-proxy tools in this session: `call_with_credentials` and `list_vault_entry_titles`. They may be named `mcp__remote-devices__credential-proxy__*` or `mcp__claude-device__lcl-credential-proxy-*`. Load deferred tools with ToolSearch.
   - If they exist, call `list_vault_entry_titles`. Seeing "evo.corebridge.net" in the result means you're done; skip to the test in step 5.
   - `get_device_info` also lists `localMcpServers` and their state. "credential-proxy: announced" means it's installed and running. Also confirm `deviceName` is aaron-xps. If it says officea, the session is linked to the wrong computer: tell Aaron and stop.
2. **Get the two files.** They're saved in this project as `claude/tools/Setup-ClaudeTools.ps1` and `claude/tools/credential_proxy_server.py`. Read them with project_read, write them unchanged to the working directory, and send both to Aaron with SendUserFile. If a laptop folder is connected, write them into the same folder there instead. They must sit in the same folder.
3. **Aaron runs the script himself** on the laptop, in PowerShell from that folder:
   `powershell -ExecutionPolicy Bypass -File .\Setup-ClaudeTools.ps1`
   What it does:
   - finds or installs Python 3 for his user
   - creates a private venv at `%USERPROFILE%\claude-tools\.venv`, so the global Python is untouched. Don't change this: an earlier version upgraded global `mcp` and broke pdf-mcp.
   - finds `Documents\Tools\Database.kdbx` under his OneDrive folder. OneDrive must be signed in and synced; use `-KdbxPath "<full path>"` if it picks the wrong one.
   - prompts, hidden, for the KeePass master password and stores it in Credential Manager (service "BigFrogVault", name "Claude_IntegrationKeys")
   - copies the proxy into `%USERPROFILE%\claude-tools`
   - adds a `credential-proxy` entry to every Claude Desktop config it finds, including the Microsoft Store location `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\claude_desktop_config.json` as well as `%APPDATA%\Claude`. It backs each one up first and leaves other servers alone.
   - checks that the vault opens and that "evo.corebridge.net" is present, printing no secrets
4. **Restart Claude Desktop fully:** tray icon → Quit, then reopen. It only reads the config at startup. The script offers to stop it.
5. **Verify.** Back in the task:
   - Call `list_vault_entry_titles`; it should include "evo.corebridge.net".
   - Then test CoreBridge with `call_with_credentials`:
     - url `https://developer-api.corebridge.net/api/v1/api/order/simplelist`
     - inject `{"Authorization": "Bearer {evo.corebridge.net:password}", "Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}`
   - Expect HTTP 200.
   - Troubleshooting:
     - A 401 "API Token Not Present" means the "Bearer " prefix is missing from the inject template.
     - If the tools never appear, look at `mcp-server-credential-proxy.log` in the Claude logs folder (Store version: `%LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude\logs`).
     - A "master password was rejected" error means Aaron should rerun the script and choose Replace.
6. ClickUp and Microsoft 365 are Claude account connectors, so they need no setup on the laptop.

## CoreBridge → ClickUp sync (how it's done)
- CoreBridge Developer API: https://developer-api.corebridge.net/api/v1/api/..., called through the credential proxy. KeePass entry "evo.corebridge.net": username = APIM subscription key, password = bearer token.
- Endpoints:
  - `order/simplelist` and `estimate/simplelist`, most-recently-modified first
  - `order/{id}` and `estimate/{id}` with `companylevel=None&contactlevel=None&employeelevel=None&itemlevel=None`; add `&orderlinklevel=Full` for conversions
  - `company/{id}` for names
  - The rate limit is a few calls per second; on a 429, wait and retry.
- ClickUp list: BFWLA Projects → "List" (list_id 901715912339). The board guide and status map are in claude/clickup-board-guide.md and the list description.
- Status rules:
  - Built → ready for pickup
  - Invoiced/Closed → picked up (unless it was delivered)
  - unpaid In Design → pending payment
  - paid In Design → to do
  - new estimate → contacted / have details (emailed → contacted / waiting)
  - Lost → cancelled
  - Ready to Print → Aaron picks waiting on shirts or in production
  - If Aaron changed a status after the CoreBridge change, his status stands.
- Copy CoreBridge ProductionDue to ClickUp due dates, converting to PDT: 22:00Z = 3pm, 02:02Z = 7:02pm the previous day.

## Open items (as of Oct 4 morning)
- Overdue in CoreBridge: ORD-1120 Dave Bhang re-order (paid), ORD-1122/1123 Kansas City BBQ (unpaid), ORD-1099 SMPL ($1,922.82 unpaid).
- ORD-1096 SMPD: Built, "In Invoicing", $1,549.25 unpaid; ClickUp = ready for pickup.
- ORD-1073 Reina tote: In Design in CoreBridge, picked up in ClickUp.
- EST-1126 Bobak Morshed repriced to $1,049.97 (still titled "Single Shirt").
- EST-1108 St. Monica facility tees linked to "St. Monica - Felipe / Maintenance" as a best guess.
- About 40 older ClickUp tasks still lack the CoreBridge number in their names.
- Remembered for later, no details yet: review-request follow-up reminders; order details in ClickUp tasks.

## Next task: store email
- Goal: go through every email in the store's Outlook.com inbox. For each, find whether it has a CoreBridge order/estimate and whether it has a ClickUp task.
- Approach: Outlook.com in Claude's built-in browser on the laptop (aaron-xps), signed in by Aaron. "Don't automatically mark items as read" is set. Record the unread emails first; at the end, verify they're still unread and re-mark any that changed.
- Confirm the signed-in account is the store's inbox before reading anything. Aaron's Chrome on officea is signed in to his personal aaron.k.holmes.0@outlook.com, which is not the store inbox unless he says so.

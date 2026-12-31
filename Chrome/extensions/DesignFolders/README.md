# Design Folders (Chrome extension + Windows helper)

Adds a button to CoreBridge estimate and order pages that opens the job's design folder in the
business OneDrive (`Documents\Pending`, `Production` or `Archive`), or creates it:

    Pending\<Company, or contact "Last, First" if personal> <estimate created yyyy-MM-dd>\
        Customer Artwork\  Artwork\  Mockups\  Print Ready\

The folder is tied to the job by a hidden marker file `.bfjob-<number>` inside it, so the link
survives moving the folder between Pending, Production and Archive.

**Status: built and tested (43/43 host tests, end-to-end in headless Chrome), not yet installed.**
Still to do: an installer for the helper (HKCU `NativeMessagingHosts` key + host manifest), a
`win-x64` publish, an uninstaller, and anchoring the button in the CoreBridge page layout (it
floats bottom-right for now). The production label inside this extension (`extension/label/`)
is superseded by the standalone [Production Label](../ProductionLabel/) extension, which needs
no helper; if both are installed, their buttons sit in the same corner.

## Pieces

| Path | What it is |
|---|---|
| `extension/` | MV3 extension. Fixed ID `daogeafoecdhamafikgfnpilogmdomif` from the `key` in `manifest.json` (`keys/pub.der`, `keys/id.txt`). The private `extension-key.pem` is deliberately not in the repo; it's only needed to pack a .crx. |
| `host/` | C# .NET 10 single-file Native Messaging host `com.bigfrogwestla.designfolders`. Commands: `ping`, `find`, `open`, `link`, `unlink`, `create`, `job`. |
| `tests/test_host.py` | Host tests. |
| `docs/` | Design decisions and history. |

## How it gets CoreBridge data

`job` runs `%USERPROFILE%\claude-tools\.venv\Scripts\python.exe -I %USERPROFILE%\claude-tools\cb_job.py <kind> <id>`
(paths can be overridden in the host's `config.json` as `python` and `cbJob`). `cb_job.py` is
installed by [`Windows/ClaudeTools`](../../../Windows/ClaudeTools/) and reads the CoreBridge keys
from the KeePass vault, so the helper and the extension never hold any keys. Read-only (GET).

## Build the host

    cd host
    dotnet publish -c Release -r win-x64 --self-contained -p:PublishSingleFile=true

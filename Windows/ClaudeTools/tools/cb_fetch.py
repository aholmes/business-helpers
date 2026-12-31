"""Read-only CoreBridge fetcher for people (no Claude needed).

Uses the SAME secret storage as the credential proxy: the KeePass master
password in Windows Credential Manager (service "BigFrogVault", name
"Claude_IntegrationKeys") and the KeePass entry "evo.corebridge.net"
(username = APIM subscription key, password = bearer token). Secrets are
never printed or written to disk. Only GET requests are made.

Setup (Windows, once): double-click Install.cmd. That installs this tool as the
command  cb-fetch  (venv, packages, master password, PATH all handled).

Usage:
    cb-fetch orders            -> order/simplelist  (most recently modified first)
    cb-fetch estimates         -> estimate/simplelist
    cb-fetch order 1717        -> saves order_1717.json (itemlevel=Full)
    cb-fetch estimate 1715     -> saves estimate_1715.json
    cb-fetch order 1717 1719 1722   (several; paced to avoid HTTP 429)
"""
import json
import os
import sys
import time

import keyring
import requests
from pykeepass import PyKeePass

BASE = "https://developer-api.corebridge.net/api/v1/api/"
DETAIL = "?companylevel=Full&contactlevel=None&employeelevel=None&itemlevel=Full&orderlinklevel=Full"
ENTRY = "evo.corebridge.net"


def _kdbx_path():
    p = os.environ.get("BIGFROG_KDBX_PATH")
    if p:
        return p
    base = os.environ.get("OneDriveCommercial") or os.environ.get("OneDrive") or os.path.expanduser("~")
    return os.path.join(base, "Documents", "Tools", "Database.kdbx")


def _headers():
    pw = keyring.get_password("BigFrogVault", "Claude_IntegrationKeys")
    if not pw:
        sys.exit("Master password not found in Windows Credential Manager (BigFrogVault / Claude_IntegrationKeys).")
    e = PyKeePass(_kdbx_path(), password=pw).find_entries(title=ENTRY, first=True)
    if e is None:
        sys.exit(f"KeePass entry '{ENTRY}' not found.")
    return {"Authorization": "Bearer " + e.password.strip(),
            "Ocp-Apim-Subscription-Key": e.username.strip()}


def get(path, h):
    for _ in range(5):
        r = requests.get(BASE + path, headers=h, timeout=30)
        if r.status_code == 429:               # rate limit: a few requests per second
            time.sleep(int(r.headers.get("Retry-After", "2")) + 1)
            continue
        r.raise_for_status()
        return r.json()
    sys.exit("Still rate-limited after 5 tries.")


def main(argv):
    h = _headers()
    kind = argv[0]
    if kind in ("orders", "estimates"):
        rows = get(("order" if kind == "orders" else "estimate") + "/simplelist", h)
        for x in rows[:60]:
            print(x["ID"], x["DisplayName"])
        return
    for i in argv[1:]:
        body = get(f"{kind}/{i}{DETAIL}", h)
        fn = f"{kind}_{i}.json"
        json.dump(body, open(fn, "w", encoding="utf-8"))
        print("saved", fn, body.get("FormattedNumber"))
        time.sleep(0.5)


if __name__ == "__main__":
    main(sys.argv[1:])

"""Read-only CoreBridge job summary for the Design Folders helper (and the label).

    cb_job.py order 2021        (CoreBridge internal ID from the page URL)
    cb_job.py estimate 2044
    cb_job.py ORD-1382          (or EST-1391 / INV-1385: looked up by number)

Prints one JSON object on stdout, e.g.
  {"ok": true, "kind": "order", "id": 2021, "number": "ORD-1382",
   "description": "Writers", "company": "Jacky Tomlinson", "companyIsAdHoc": true,
   "first": "Jacky", "last": "Tomlinson", "contactName": "Jacky Tomlinson",
   "createdISO": "...", "dueISO": "2026-11-20T02:02:00Z"}
or {"ok": false, "error": "..."}. Exit code is 0 either way so the caller always gets JSON.

Secrets come from the same place as cb-fetch and the credential proxy (KeePass master
password in Windows Credential Manager, entry "evo.corebridge.net"). They are never printed.
Only GET requests are made.
"""
import json
import os
import re
import sys
import time

BASE = "https://developer-api.corebridge.net/api/v1/api/"
ENTRY = "evo.corebridge.net"
DETAIL = "?companylevel=Simple&contactlevel=Full&employeelevel=None&itemlevel=None&orderlinklevel=None"


def _kdbx_path():
    p = os.environ.get("BIGFROG_KDBX_PATH")
    if p:
        return p
    base = os.environ.get("OneDriveCommercial") or os.environ.get("OneDrive") or os.path.expanduser("~")
    return os.path.join(base, "Documents", "Tools", "Database.kdbx")


def _headers():
    import keyring
    from pykeepass import PyKeePass
    pw = keyring.get_password("BigFrogVault", "Claude_IntegrationKeys")
    if not pw:
        raise RuntimeError("The KeePass master password isn't stored on this PC. Run Install.cmd from the Claude tools folder.")
    e = PyKeePass(_kdbx_path(), password=pw).find_entries(title=ENTRY, first=True)
    if e is None:
        raise RuntimeError(f"KeePass entry '{ENTRY}' not found.")
    return {"Authorization": "Bearer " + e.password.strip(), "Ocp-Apim-Subscription-Key": e.username.strip()}


def _get(path, h):
    import requests
    for _ in range(5):
        r = requests.get(BASE + path, headers=h, timeout=30)
        if r.status_code == 429:
            time.sleep(int(r.headers.get("Retry-After", "2")) + 1)
            continue
        if r.status_code == 404:
            raise LookupError("CoreBridge has no record " + path.split("?")[0])
        r.raise_for_status()
        return r.json()
    raise RuntimeError("CoreBridge kept rate-limiting (HTTP 429). Try again in a moment.")


def due_iso(dates):
    """ProductionDue if present, otherwise any key date whose type mentions Due."""
    dates = dates or []
    for want in ("ProductionDue",):
        for d in dates:
            if d.get("KeyDateType") == want and d.get("KeyDT"):
                return d["KeyDT"]
    for d in dates:
        if "due" in str(d.get("KeyDateType", "")).lower() and d.get("KeyDT"):
            return d["KeyDT"]
    return None


def primary_contact_id(rec):
    roles = rec.get("ContactRoles") or []
    for r in roles:
        if r.get("RoleType") == "Primary" and r.get("ContactID"):
            return r["ContactID"], r.get("ContactName")
    for r in roles:
        if r.get("ContactID"):
            return r["ContactID"], r.get("ContactName")
    return None, None


def summarize(kind, rec, contact):
    company = rec.get("Company") or {}
    _, cname = primary_contact_id(rec)
    return {
        "ok": True,
        "kind": kind,
        "id": rec.get("ID"),
        "number": rec.get("FormattedNumber") or "",
        "description": (rec.get("Description") or "").strip(),
        "company": (company.get("Name") or "").strip(),
        "companyIsAdHoc": bool(company.get("IsAdHoc")),
        "first": ((contact or {}).get("First") or "").strip(),
        "last": ((contact or {}).get("Last") or "").strip(),
        "contactName": ((contact or {}).get("ShortName") or cname or "").strip(),
        "createdISO": rec.get("CreatedDT"),
        "dueISO": due_iso(rec.get("Dates")),
    }


def resolve_number(text, h):
    """ORD-1382 / EST-1391 / INV-1385 -> (kind, internal id) via the simplelists."""
    m = re.fullmatch(r"\s*(ORD|EST|INV)-?(\d+)\s*", text, re.I)
    if not m:
        raise ValueError(f"Not a job number: {text}")
    prefix, digits = m.group(1).upper(), m.group(2)
    kind = "estimate" if prefix == "EST" else "order"
    for x in _get(kind + "/simplelist", h):
        name = str(x.get("DisplayName", "")).upper()
        # An order keeps its number when it becomes an invoice (ORD-1385 -> INV-1385).
        if re.fullmatch(rf"(ORD|EST|INV)-{digits}", name):
            return kind, x["ID"]
    raise LookupError(f"{prefix}-{digits} not found in CoreBridge.")


def fetch(argv):
    h = _headers()
    if len(argv) == 1:
        kind, rid = resolve_number(argv[0], h)
    elif len(argv) == 2 and argv[0] in ("order", "estimate", "invoice") and argv[1].isdigit():
        kind, rid = ("order" if argv[0] == "invoice" else argv[0]), int(argv[1])
    else:
        raise ValueError("usage: cb_job.py (order|estimate|invoice) <id>  |  cb_job.py ORD-1234")
    rec = _get(f"{kind}/{rid}{DETAIL}", h)
    cid, _ = primary_contact_id(rec)
    contact = _get(f"contact/{cid}", h) if cid else None
    return summarize(kind, rec, contact)


def main(argv):
    try:
        out = fetch(argv)
    except Exception as exc:  # message only; never includes secrets
        out = {"ok": False, "error": str(exc) or exc.__class__.__name__}
    sys.stdout.write(json.dumps(out))


if __name__ == "__main__":
    main(sys.argv[1:])

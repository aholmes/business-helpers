"""End-to-end tests for DesignFoldersHost over the real Native Messaging framing.

Builds a fake OneDrive tree using real folder names from the store (as listed 2026-11-12),
then talks to the host exactly like Chrome does: 4-byte little-endian length + UTF-8 JSON.

    python3 -I tests/test_host.py path/to/DesignFoldersHost
"""
import json, os, struct, subprocess, sys, tempfile

HOST = sys.argv[1]
TMP = tempfile.mkdtemp(prefix="dfh-")
DOCS = os.path.join(TMP, "home", "OneDrive - Coqui Couture LLC (1)", "Documents")

TREE = {
    "Pending": ["Hoenig, Delaney 2026-10-30/Customer Artwork", "Napoli, Caitlyn 2026-10-30/Artwork",
                "Silber, Jamie 2026-10-27/Customer Artwork/ORD 1254", "Oak Park 2026-10-31",
                "Oak Park 2026-10-31-1", "YMCA - Clifton, Nico 2026-09-14", "Vance, Ron 2026-11-11"],
    "Production": ["Frederic, David - The Well Club 2026-11-07", "Store", "Keats, Robin 2026-11-09"],
    "Archive": ["Napoli, Caitlyn 2026-10-29", "Frank, Erika 10-16-2026", "Kissling, Alexander 2026-10-5",
                "Day of the Dog, 2026-10-12", "Club De Combat", "Frederic, David 2026-11-07"],
}
for stage, dirs in TREE.items():
    for d in dirs:
        os.makedirs(os.path.join(DOCS, stage, d), exist_ok=True)
os.makedirs(os.path.join(DOCS, "Templates", "Adobe Illustrator Templates"), exist_ok=True)

ENV = dict(os.environ, HOME=os.path.join(TMP, "home"), DESIGNFOLDERS_NOOPEN="1",
           DESIGNFOLDERS_CONFIG=os.path.join(TMP, "no-config.json"))


def call(req, env=ENV):
    data = json.dumps(req).encode()
    p = subprocess.run([HOST, "chrome-extension://test/"], input=struct.pack("<I", len(data)) + data,
                       capture_output=True, env=env, timeout=60)
    assert p.returncode == 0, p.stderr.decode()
    n = struct.unpack("<I", p.stdout[:4])[0]
    assert len(p.stdout) == 4 + n, "reply framing is wrong"
    return json.loads(p.stdout[4:4 + n])


fails = 0
def check(name, cond, detail=""):
    global fails
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else f"  -> {detail}"))
    fails += 0 if cond else 1


# ping: auto-detects the three stages inside the OneDrive folder in $HOME
r = call({"cmd": "ping"})
check("ping finds all three stages", r["ok"] and set(r["stages"]) == {"Pending", "Production", "Archive"}, r)
check("ping stage path is under Documents", r["stages"].get("Pending", "").endswith(os.path.join("Documents", "Pending")), r)

# find: no link yet → candidates by name, nearest date first
r = call({"cmd": "find", "number": "ORD-1315", "names": ["Caitlyn Napoli"], "date": "2026-10-30"})
c = [x["folder"] for x in r["candidates"]]
check("find: number parsed from ORD-1315", r["number"] == "1315", r)
check("find: unlinked", r["linked"] == [], r)
check("find: both Napoli folders, 10-30 first", c[:2] == ["Napoli, Caitlyn 2026-10-30", "Napoli, Caitlyn 2026-10-29"], c)
check("find: suggested new name", r["newFolderName"] == "Caitlyn Napoli 2026-10-30", r["newFolderName"])
check("find: recent list excludes Archive", all(x["stage"] != "Archive" for x in r["recent"]), r["recent"])

r = call({"cmd": "find", "number": "1400", "names": ["The Well Club", "David Frederic"], "date": "2026-11-07"})
c = [x["folder"] for x in r["candidates"]]
check("find: company or contact both match Frederic folders", set(c[:2]) == {"Frederic, David - The Well Club 2026-11-07", "Frederic, David 2026-11-07"}, c)

r = call({"cmd": "find", "number": "1401", "names": ["Erika Frank"]})
check("find: US-style date parsed", r["candidates"] and r["candidates"][0]["date"] == "2026-10-16", r["candidates"])

r = call({"cmd": "find", "number": "1402", "names": ["Nobody Matches"]})
check("find: no candidates, recent still offered", r["candidates"] == [] and len(r["recent"]) > 0, r)

# link: marker written, then find returns it from any stage
napoli = os.path.join(DOCS, "Pending", "Napoli, Caitlyn 2026-10-30")
r = call({"cmd": "link", "number": "1315", "path": napoli, "label": "ORD-1315"})
check("link ok", r["ok"] and r["linkedJobs"] == ["1315"], r)
check("marker file exists", os.path.exists(os.path.join(napoli, ".bfjob-1315")))
r = call({"cmd": "find", "number": "EST-1315", "names": ["anything"]})
check("find by EST number returns linked folder", [x["path"] for x in r["linked"]] == [napoli], r)

# link survives moving the folder Pending → Production
moved = os.path.join(DOCS, "Production", "Napoli, Caitlyn 2026-10-30")
os.rename(napoli, moved)
r = call({"cmd": "find", "number": "INV-1315"})
check("link follows folder to Production", [x["path"] for x in r["linked"]] == [moved] and r["linked"][0]["stage"] == "Production", r)

# two orders in one folder (Silber), plus a link on a subfolder
silber = os.path.join(DOCS, "Pending", "Silber, Jamie 2026-10-27")
call({"cmd": "link", "number": "1254", "path": silber})
r = call({"cmd": "link", "number": "1284", "path": silber})
check("one folder, two jobs", r["linkedJobs"] == ["1254", "1284"], r)
sub = os.path.join(silber, "Customer Artwork")
r = call({"cmd": "link", "number": "1290", "path": sub})
check("link to a job subfolder allowed", r["ok"] and r["sub"] == "Customer Artwork", r)
r = call({"cmd": "find", "number": "1290"})
check("find returns the subfolder", r["linked"][0]["path"] == sub, r)

# safety: paths outside the stage folders are refused
for bad in [os.path.join(DOCS, "Templates"), os.path.join(DOCS, "Pending"), DOCS, "/etc",
            os.path.join(DOCS, "Pending", "..", "Templates", "Adobe Illustrator Templates"),
            os.path.join(sub, "ORD 1254")]:
    r = call({"cmd": "link", "number": "1", "path": bad})
    check(f"refuses {os.path.relpath(bad, TMP) if bad.startswith(TMP) else bad}", not r["ok"] and "isn't a job folder" in r["error"], r)
r = call({"cmd": "open", "path": "/etc"})
check("open refuses /etc", not r["ok"], r)
r = call({"cmd": "link", "number": "../../x", "path": silber})
check("refuses bad number", not r["ok"], r)

# unlink
r = call({"cmd": "unlink", "number": "1290", "path": sub})
check("unlink removes marker", r["removed"] and not os.path.exists(os.path.join(sub, ".bfjob-1290")), r)

# create: name, date, subfolders, marker; duplicate names get -1
r = call({"cmd": "create", "number": "1500", "name": "Hoenig, Delaney", "date": "2026-10-30", "label": "EST-1500"})
check("create gets -1 suffix when the name exists", r["ok"] and r["folder"] == "Hoenig, Delaney 2026-10-30-1", r)
p = r["path"]
check("create in Pending", os.path.dirname(p) == os.path.join(DOCS, "Pending"), p)
check("create makes default subfolders", sorted(os.listdir(p)) == sorted([".bfjob-1500", "Customer Artwork", "Artwork", "Mockups", "Print Ready"]), os.listdir(p))
r = call({"cmd": "create", "number": "1500", "name": "Again"})
check("create refuses an already-linked job", not r["ok"] and "already linked" in r["error"], r)
r = call({"cmd": "create", "number": "1501", "name": 'Acme: "Shirts"/Hats?', "date": "2026-11-16"})
check("create sanitizes Windows-illegal characters", r["ok"] and r["folder"] == "Acme Shirts Hats 2026-11-16", r)

# config file overrides auto-detect, and custom subfolders apply
cfg = os.path.join(TMP, "config.json")
alt = os.path.join(TMP, "alt", "Pending"); os.makedirs(alt)
json.dump({"stages": {"Pending": alt}, "subfolders": ["Art"]}, open(cfg, "w"))
env2 = dict(ENV, DESIGNFOLDERS_CONFIG=cfg)
r = call({"cmd": "ping"}, env2)
check("config overrides Pending, others still auto-detected", r["stages"]["Pending"] == alt and "Archive" in r["stages"], r)
r = call({"cmd": "create", "number": "1600", "name": "Config Test", "date": "2026-11-16"}, env2)
check("config subfolders used", sorted(os.listdir(r["path"])) == [".bfjob-1600", "Art"], r)

# no stages at all → readable error
empty = dict(ENV, HOME=os.path.join(TMP, "nobody")); os.makedirs(env2["HOME"] if False else empty["HOME"])
r = call({"cmd": "find", "number": "1", "names": ["x"]}, empty)
check("no stages: helpful error", not r["ok"] and "No Pending" in r["error"], r)

# malformed input
r = call({"cmd": "nope"})
check("unknown command error", not r["ok"], r)

# job: runs cb_job.py (here a fake) with validated arguments, passes its JSON through
fake = os.path.join(TMP, "fake_cb_job.py")
open(fake, "w").write("import json,sys\nif sys.argv[1:]==['crash']: raise SystemExit('boom: vault locked')\n"
                      "print(json.dumps({'ok': True, 'args': sys.argv[1:]}))\n")
cfgj = os.path.join(TMP, "config-job.json")
json.dump({"python": sys.executable, "cbJob": fake}, open(cfgj, "w"))
envj = dict(ENV, DESIGNFOLDERS_CONFIG=cfgj)
r = call({"cmd": "job", "kind": "order", "id": 2021}, envj)
check("job kind+id passed through", r.get("ok") and r.get("args") == ["order", "2021"], r)
r = call({"cmd": "job", "kind": "estimate", "id": "2044"}, envj)
check("job id as string", r.get("args") == ["estimate", "2044"], r)
r = call({"cmd": "job", "number": "ORD-1382"}, envj)
check("job by number", r.get("args") == ["ORD-1382"], r)
r = call({"cmd": "job", "kind": "order", "id": "2021; rm -rf /"}, envj)
check("job rejects bad id", not r["ok"] and "invalid" in r["error"], r)
r = call({"cmd": "job", "kind": "contact", "id": 1}, envj)
check("job rejects unknown kind", not r["ok"], r)
r = call({"cmd": "job", "number": "--help"}, envj)
check("job rejects non-job number", not r["ok"], r)
open(fake, "a").write("")
json.dump({"python": sys.executable, "cbJob": os.path.join(TMP, "missing.py")}, open(cfgj, "w"))
r = call({"cmd": "job", "kind": "order", "id": 1}, envj)
check("job: missing script is explained", not r["ok"] and "Install.cmd" in r["error"], r)
crash = os.path.join(TMP, "crash.py")
open(crash, "w").write("raise SystemExit('boom: vault locked')\n")
json.dump({"python": sys.executable, "cbJob": crash}, open(cfgj, "w"))
r = call({"cmd": "job", "kind": "order", "id": 1}, envj)
check("job: non-JSON output becomes an error", not r["ok"] and "boom" in r["error"], r)


print(f"\n{fails} failure(s)")
sys.exit(1 if fails else 0)

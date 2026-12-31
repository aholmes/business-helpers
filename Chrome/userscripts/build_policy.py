#!/usr/bin/env python3
"""Build the Tampermonkey import files and the Google Admin console policy.

For each <Folder>/<name>.user.js here, this writes <name>.tm.json next to it (the
file Tampermonkey imports on a new profile), then writes tampermonkey-policy.json,
which is what goes in the Admin console.

Run it after adding a script:

    python build_policy.py

An existing .tm.json is never changed. It only has to get a script onto a new profile;
after that the script updates itself from its @updateURL. Do not delete and rebuild one:
that changes its hash, and Tampermonkey 5.5.1 then installs a second copy of the script
in every profile that already has it.
"""
import argparse, base64, hashlib, json, re, sys, time, uuid
from pathlib import Path
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
BASE = "https://raw.githubusercontent.com/aholmes/business-helpers/main/Chrome/userscripts/"


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def tm_hash(value):
    """Tampermonkey's version 1 hash, taken over the parsed JSON (not the file's bytes)."""
    if isinstance(value, dict):
        return sha("".join(tm_hash(value[k]) for k in sorted(value)))
    if isinstance(value, list):
        return sha("".join(tm_hash(v) for v in value))
    if isinstance(value, bool):
        return sha("boolean:" + str(value).lower())
    if isinstance(value, int):
        return sha(f"number:{value}")
    if isinstance(value, str):
        return sha("string:" + value)
    raise TypeError(f"unsupported value in import file: {value!r}")


def header(source, key):
    match = re.search(rf"^// @{key}[ \t]+(\S.*?)\s*$", source, re.M)
    return match.group(1) if match else None


def import_file(source, url):
    name, namespace = header(source, "name"), header(source, "namespace")
    return {
        "version": "1",
        "scripts": [{
            "name": name,
            "uuid": str(uuid.uuid5(uuid.NAMESPACE_URL, f"{namespace}|{name}")),
            "enabled": True,
            "position": 1,
            "file_url": url,
            "source": base64.b64encode(source.encode("utf-8")).decode(),
            "options": {"check_for_updates": True},
            "storage": {"ts": int(time.time() * 1000), "data": {}},
        }],
        # Applies to all of Tampermonkey in that profile: check every 12 hours, install silently
        "settings": {"scriptUpdateCheckPeriod": 43200000, "scriptUpdateAutomaticInstall": True},
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default=BASE, help=argparse.SUPPRESS)
    args = ap.parse_args()

    entries, problems = [], []
    for script in sorted(HERE.glob("*/*.user.js")):
        rel = script.relative_to(HERE).as_posix()
        url = args.base + quote(rel)
        source = script.read_text(encoding="utf-8")
        for key in ("name", "namespace", "version"):
            if not header(source, key):
                problems.append(f"{rel}: missing @{key}")
        for key in ("updateURL", "downloadURL"):
            if header(source, key) != url:
                problems.append(f"{rel}: @{key} should be {url}")

        target = script.with_name(script.name.replace(".user.js", ".tm.json"))
        if problems:
            continue
        if not target.exists():
            target.write_text(json.dumps(import_file(source, url), indent=2) + "\n", encoding="utf-8")
            print("built", target.relative_to(HERE).as_posix())
        entries.append({
            "hash": "1:" + tm_hash(json.loads(target.read_text(encoding="utf-8"))),
            "url": args.base + quote(target.relative_to(HERE).as_posix()),
            "haltOnError": False,
            "installAsSystemScripts": False,
        })

    if problems:
        sys.exit("Nothing written to the policy:\n  " + "\n  ".join(problems))
    policy = HERE / "tampermonkey-policy.json"
    policy.write_text(json.dumps({"jsonImport": {"Value": entries}}, indent=2) + "\n", encoding="utf-8")
    print(f"policy covers {len(entries)} script(s): {policy.name}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Build ProductionLabel.zip, which Install-ProductionLabel.cmd installs.

Run it after changing the extension or the print helper, then commit the new zip:

    python build_package.py

Raise "version" in manifest.json first. If the helper's C# changed, rebuild its exe before
this: dotnet publish -c Release -r win-x64 -o dist   (in the helper folder)
"""
import json, sys, zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
EXT = HERE.parent
EXTENSION = ["manifest.json", "background.js", "content.js", "extract.js", "docgrab-main.js",
             "docgrab.js", "icon16.png", "icon48.png", "icon128.png"]
HELPER = ["helper/Install-PrintHelper.ps1", "helper/dist/BigFrogPrintHelper.exe"]


def referenced(manifest):
    yield manifest["background"]["service_worker"]
    yield from manifest["icons"].values()
    for script in manifest["content_scripts"]:
        yield from script["js"]


def main():
    manifest = json.loads((EXT / "manifest.json").read_text(encoding="utf-8"))
    label = sorted(p.relative_to(EXT).as_posix() for p in (EXT / "label").rglob("*") if p.is_file())
    files = EXTENSION + label + HELPER
    missing = [f for f in files if not (EXT / f).is_file()]
    missing += [f"{f} (in manifest.json, not in build_package.py)" for f in referenced(manifest) if f not in files]
    if missing:
        sys.exit("Not built. Missing:\n  " + "\n  ".join(missing))

    exe, sources = EXT / HELPER[1], list((EXT / "helper").glob("*.cs"))
    if max(s.stat().st_mtime for s in sources) > exe.stat().st_mtime + 60:
        print("Warning: the helper's source is newer than its exe. Rebuild it if the C# changed.")

    target = HERE / "ProductionLabel.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        z.write(HERE / "Install-ProductionLabel.ps1", "Install-ProductionLabel.ps1")
        for f in files:
            z.write(EXT / f, "ProductionLabel/" + f)
    print(f"{target.name}: version {manifest['version']}, {len(files) + 1} files, {target.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()

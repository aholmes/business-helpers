# Userscripts

Tampermonkey scripts, installed on the store's Chrome profiles from the Google Admin console.

## How it works

1. The Admin console force-installs Tampermonkey for accounts in the **Designers** organizational unit.
2. A policy on Tampermonkey (`tampermonkey-policy.json`) points it at the `.tm.json` import files in this folder, served by GitHub from the `main` branch.
3. Tampermonkey imports each file once per profile. From then on, each script checks its `@updateURL` here every 12 hours and updates itself.

This repository is public, so scripts must not contain passwords, keys, or customer data.

## Set up the policy

1. Push this folder to `main` first. The files have to be online before the policy points at them.
2. In the Admin console, go to **Chrome browser > Apps & extensions > Users & browsers**, select **Designers**, and click **Tampermonkey**.
3. Paste the contents of `tampermonkey-policy.json` into **Policy for extensions** and save.

On each Chrome profile, once: open `chrome://extensions`, open Tampermonkey's **Details**, and turn on **Allow User Scripts**. There is no policy for this.

The scripts may not appear the first time Chrome starts, because Tampermonkey only waits about a second for its policy. It tries again each time its background process restarts.

## Change a script

Edit the `.user.js`, raise its `@version`, and push. Nothing changes in the Admin console. Without a higher version number, profiles will not pick up the change.

## Add a script

1. Put it in its own folder: `<Folder>/<name>.user.js`, with `@updateURL` and `@downloadURL` set to its address on GitHub (copy the pattern from an existing script).
2. Run `python build_policy.py`. It creates the `.tm.json` and updates `tampermonkey-policy.json`.
3. Push, then paste the new `tampermonkey-policy.json` into the Admin console.

## Remove a script

Taking it out of the policy only stops new installs. To disable it where it is already installed, publish a higher version with the code removed, or delete it by hand in each profile.

## Do not rebuild or edit a `.tm.json`

Its hash is in the policy, so any change stops new imports. If the policy is updated to match, Tampermonkey 5.5.1 installs a second copy of the script everywhere.

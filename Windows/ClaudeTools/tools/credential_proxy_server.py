"""
credential_proxy_server.py - Local MCP server for Claude Desktop.

Design: only ONE secret sits in Windows Credential Manager - the KeePass
master password. Every API credential lives inside the encrypted .kdbx
vault. On each call this server reads the master password, opens the
vault in memory, injects the requested values into an outbound HTTP
request, and returns only the HTTP response - never any secret value.

inject values support two forms:
  1. Plain reference (value sent verbatim):
       {"Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}
  2. Template with {Title:field} placeholders (for prefixes like Bearer):
       {"Authorization": "Bearer {evo.corebridge.net:password}"}
Field is "username" or "password" (default "password" if omitted).
All injected values are stripped of leading/trailing whitespace.
"""
from __future__ import annotations

import os
import re

import keyring
import requests
from mcp.server.mcpserver import MCPServer
from pykeepass import PyKeePass
from pykeepass.exceptions import CredentialsError

mcp = MCPServer("credential-proxy")

SERVICE = "BigFrogVault"
MASTER_PW_ENTRY = "Claude_IntegrationKeys"
def _default_kdbx_path() -> str:
    """BIGFROG_KDBX_PATH (set by the setup script) wins; otherwise look under the
    business OneDrive folder, whatever it is named on this machine."""
    explicit = os.environ.get("BIGFROG_KDBX_PATH")
    if explicit:
        return explicit
    base = os.environ.get("OneDriveCommercial") or os.environ.get("OneDrive") or os.path.expanduser("~")
    return os.path.join(base, "Documents", "Tools", "Database.kdbx")


KDBX_PATH = _default_kdbx_path()

_PLACEHOLDER = re.compile(r"\{([^{}]+)\}")
_FIELDS = ("username", "password")


def _open_vault() -> PyKeePass:
    master_pw = keyring.get_password(SERVICE, MASTER_PW_ENTRY)
    if master_pw is None:
        raise RuntimeError(
            f"No master password found in Windows Credential Manager "
            f"under service='{SERVICE}', name='{MASTER_PW_ENTRY}'."
        )
    try:
        return PyKeePass(KDBX_PATH, password=master_pw)
    except CredentialsError as exc:
        raise RuntimeError("KeePass master password was rejected by the database.") from exc
    finally:
        master_pw = None


def _lookup(kp: PyKeePass, ref: str) -> str:
    """Resolve 'Title' or 'Title:field' to a stripped value. Errors never include values."""
    title, sep, field = ref.rpartition(":")
    if not sep or field not in _FIELDS:
        title, field = ref, "password"
    entry = kp.find_entries(title=title, first=True)
    if entry is None:
        raise LookupError(f"no entry titled '{title}'")
    value = getattr(entry, field)
    if not value or not value.strip():
        raise LookupError(f"entry '{title}' has an empty {field} field")
    return value.strip()


@mcp.tool()
def list_vault_entry_titles() -> list[str]:
    """List entry TITLES in the KeePass vault only - never usernames or passwords."""
    kp = _open_vault()
    return sorted(e.title for e in kp.entries if e.title)


@mcp.tool()
def call_with_credentials(
    url: str,
    inject: dict,
    method: str = "GET",
    headers: dict | None = None,
    json_body: dict | None = None,
) -> dict:
    """
    Make an HTTP request, injecting values pulled from KeePass entries.

    Args:
        url: Full request URL.
        inject: Maps HEADER NAME -> either a plain reference ("Title" or
            "Title:username" / "Title:password", sent verbatim) or a
            template containing {Title:field} placeholders, e.g.
            {"Authorization": "Bearer {evo.corebridge.net:password}",
             "Ocp-Apim-Subscription-Key": "evo.corebridge.net:username"}
        method: HTTP method (default GET).
        headers: Additional non-secret headers.
        json_body: Optional JSON request body.

    Returns:
        status_code, headers, body of the HTTP response. Secret values
        are never included in the return value or in error messages.
    """
    kp = _open_vault()
    final_headers = dict(headers or {})
    problems = []

    for header_name, spec in inject.items():
        try:
            if _PLACEHOLDER.search(spec):
                final_headers[header_name] = _PLACEHOLDER.sub(
                    lambda m: _lookup(kp, m.group(1)), spec
                )
            else:
                final_headers[header_name] = _lookup(kp, spec)
        except LookupError as exc:
            problems.append(f"{header_name}: {exc}")

    if problems:
        return {"error": "Could not build request", "details": problems}

    resp = requests.request(method, url, headers=final_headers, json=json_body, timeout=30)
    try:
        body = resp.json()
    except ValueError:
        body = resp.text
    return {"status_code": resp.status_code, "headers": dict(resp.headers), "body": body}


if __name__ == "__main__":
    mcp.run()

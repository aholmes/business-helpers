"""Build a Big Frog West LA daily purchase sheet (YYYY-MM-DD.xlsx) from a JSON row spec.

Usage:
    python3 build_purchase_sheet.py examples/2026-10-26.json out/2026-10-26.xlsx

JSON spec:
{
  "date": "2026-10-26",          # sheet Date column (invoice/order date)
  "supplier": "S&S",             # "S&S" or "SM" (SanMar)
  "po": null,                    # PO column (S&S usually blank or a date string)
  "order": 77357611,             # supplier order number (SanMar: "SO-...")
  "rows": [
    {"label": "ORD-1247", "invoice": 104324106, "brand": "B+C", "model": "3001CVC",
     "color": "Heather Natural", "size": "L", "qty": 3, "ord_qty": 2,
     "comment": "why this row maps to that order"}
  ]
}
Any row may override "order", "po", "supplier" or "date" for itself (e.g. a
replacement invoice from an earlier order).

Uses make_purchase_sheet_template.py (same folder) for the layout and Aaron's
print settings, then checks the Quantity total and prints it.
"""
import datetime
import json
import os
import sys
import copy

import openpyxl
from openpyxl.comments import Comment

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_purchase_sheet_template import build, set_print  # noqa: E402


def _date(s):
    return datetime.datetime.strptime(s, "%Y-%m-%d")


def main(spec_path, out_path):
    spec = json.load(open(spec_path, encoding="utf-8"))
    build(out_path)
    wb = openpyxl.load_workbook(out_path)
    ws = wb.active
    style = [copy.copy(c._style) for c in ws[2]]
    rows = spec["rows"]
    for i, r in enumerate(rows):
        rn = 2 + i
        vals = [
            _date(r.get("date", spec["date"])),
            r["label"],
            r.get("po", spec.get("po")),
            r["invoice"],
            r.get("order", spec.get("order")),
            r.get("supplier", spec["supplier"]),
            r["brand"], r["model"], r["color"], r["size"],
            r["qty"], r.get("ord_qty"),
        ]
        for j, v in enumerate(vals):
            c = ws.cell(rn, j + 1)
            c.value = v          # assign explicitly so None really clears the cell
            c._style = copy.copy(style[j])
        for j in (12, 13):       # blank spacer columns M, N
            ws.cell(rn, j + 1)._style = copy.copy(style[j])
        if r.get("comment"):
            ws.cell(rn, 2).comment = Comment(r["comment"], "Claude")
    last = 1 + len(rows)
    ws.tables["Orders"].ref = f"A1:L{last}"
    set_print(ws, last)
    wb.save(out_path)
    total = sum(r["qty"] for r in rows)
    print(f"{out_path}: {len(rows)} rows, {total} pieces")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

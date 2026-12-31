"""Summarize the garments on CoreBridge orders/estimates.

Input: one or more files holding a CoreBridge order/estimate detail response,
either the raw API body, or the credential proxy's wrapper
({"status_code":..., "body": {...}}). Fetch them with
order/{id} or estimate/{id} and itemlevel=Full (see cb_fetch.py).

Usage:
    python3 -I cb_garments.py order_1717.json estimate_1715.json

Output per record:
    ORD-1248 [1717] Chloe Street '4 shirts - We Support Crazy' st=21 paid=149.9/149.9 ...
      item '4 Bella+Canvas' q=4.0 st=21 tags=[1034, 1043, 1046]
       GV3 3001 - Bella + Canvas - Unisex Jersey T-Shirt tot=2.0 [c1711/Mx2] actual=None
GV3 lines are catalog garments: c<color id>/<size>x<qty>. "actual" set = pulled/used.
SPEC lines are specialty/sourced garments typed in by hand (name, color text, sizes).
"""
import json
import sys

SIZES = {1666: "XS", 1477: "XS", 1478: "S", 1479: "M", 1480: "L", 1481: "XL",
         1482: "2XL", 1483: "3XL", 2356: "OS", 4069: "Adj", 4943: "OS", 4944: "OS",
         5480: "6/12", 2420: "4T"}


def load(path):
    text = open(path, encoding="utf-8").read()
    try:
        d = json.loads(text)
        if isinstance(d, list):          # Claude tool-result wrapper
            d = json.loads(d[0]["text"])
    except ValueError:
        d = json.loads(text[text.index("{"):])
    return d["body"] if "body" in d else d


def walk(c, out):
    if c.get("ComponentType") == 12000 and c.get("Name") != "Sourced Garments":
        vs = json.loads(c.get("VariantDataJSON") or "[]")
        v = ", ".join(f"c{x.get('Val1ID')}/{SIZES.get(x.get('Val2ID'), x.get('Val2ID'))}x{x.get('Qty')}" for x in vs)
        out.append(f"   GV3 {c.get('Name')[:45]} tot={c.get('TotalQuantity')} [{v}] actual={c.get('ActualQuantityTotal')}")
    a = c.get("AssemblyDataJSON")
    if a and '"Garment"' in a and "Size1" in a:
        a = json.loads(a)
        g = a.get("Garment", {}).get("Value")
        col = a.get("Color", {}).get("Value")
        sizes = [f"{a.get(f'Size{i}', {}).get('Value')}:{a.get(f'Size{i}Qty', {}).get('Value')}"
                 for i in range(1, 9) if a.get(f"Size{i}Qty", {}).get("Value")]
        out.append(f"   SPEC {g} color={col} {sizes}")
    for k in c.get("ChildComponents") or []:
        walk(k, out)


def main(paths):
    for p in paths:
        b = load(p)
        co = (b.get("Company") or {}).get("Name")
        links = [l.get("LinkedFormattedNumber") for l in b.get("Links") or []]
        print(f"{b['FormattedNumber']} [{b['ID']}] {co} '{b.get('Description')}' st={b.get('OrderStatusID')} "
              f"paid={b.get('PaymentPaid')}/{b.get('PriceTotal')} mod={b.get('ModifiedDT', '')[:16]} links={links}")
        for it in b.get("Items", []):
            out = []
            for c in it.get("Components") or []:
                walk(c, out)
            tags = [t["TagID"] for t in it.get("TagLinks") or []]
            print(f"  item '{it['Name'][:40]}' q={it['Quantity']} st={it['ItemStatusID']} tags={tags}")
            if out:
                print("\n".join(out))


if __name__ == "__main__":
    main(sys.argv[1:])

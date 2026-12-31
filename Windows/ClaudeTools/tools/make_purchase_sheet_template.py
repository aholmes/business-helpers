"""Generate a blank Big Frog West LA daily purchase sheet (YYYY-MM-DD.xlsx).

Recreates the layout of Aaron's daily purchase sheets: one sheet, Excel table
"Orders" (A1:L2, TableStyleLight15, striped rows), Aptos Narrow 11, Date column
formatted mm-dd-yy, PO column yyyy-mm-dd, two blank spacer columns M and N.

Usage: python3 make_purchase_sheet_template.py [output.xlsx]
Fill rows starting at row 2, extend the table ref to A1:L<last row>, and call
set_print(ws, last_row) so the print area covers all rows.
"""
import sys
from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.worksheet.table import Table, TableStyleInfo

HEADERS = ["Date", "ORD/EST", "PO", "Invoice", "Order", "Supplier", "Brand",
           "Model", "Color", "Size", "Quantity", "ORD Qty", "       ", "        "]
WIDTHS = {"A": 10.29, "B": 11.14, "C": 10.71, "D": 13.57, "E": 12.57, "F": 4.71,
          "G": 14.71, "H": 10.57, "I": 12.14, "J": 11.0, "L": 10.57, "M": 11.0}


def build(path):
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    font = Font(name="Aptos Narrow", size=11)
    for col, h in enumerate(HEADERS, start=1):
        ws.cell(1, col, h).font = font
        ws.cell(2, col).font = font
    ws["C1"].number_format = "yyyy\\-mm\\-dd;@"
    ws["A2"].number_format = "mm-dd-yy"
    ws["C2"].number_format = "yyyy\\-mm\\-dd;@"
    for k, w in WIDTHS.items():
        ws.column_dimensions[k].width = w
    t = Table(displayName="Orders", ref="A1:L2")
    t.tableStyleInfo = TableStyleInfo(name="TableStyleLight15", showRowStripes=True)
    ws.add_table(t)
    set_print(ws, 2)
    wb.save(path)


def set_print(ws, last_row):
    """Aaron's print settings: landscape Letter, margins L/R/B 0, top 0.75,
    header/footer 0.3, fit to 1 page wide, print area A:L only (the blank
    spacer columns M/N otherwise spill onto an extra blank page).
    Call again with the final row count after filling data rows."""
    from openpyxl.worksheet.properties import PageSetupProperties
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_LETTER
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    m = ws.page_margins
    m.left, m.right, m.top, m.bottom, m.header, m.footer = 0, 0, 0.75, 0, 0.3, 0.3
    ws.print_area = f"A1:L{last_row}"


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "purchase-sheet-template.xlsx")

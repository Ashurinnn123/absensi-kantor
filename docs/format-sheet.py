"""Hias tabel spreadsheet Absensi: header hijau, border, banding, lebar kolom.

Pakai: python docs/format-sheet.py <spreadsheet-id>
Butuh akses Sheets API (scope spreadsheets) lewat token Google milikmu sendiri.
""" 
import json, sys, urllib.request, urllib.error

SID = sys.argv[1] if len(sys.argv) > 1 else "1KIdDMJYWuYAK885aOAP-qrs7v3gUJykfbnnCUELKae4"
TOK = json.load(open(r"C:/Users/Lenovo/AppData/Local/hermes/google_token.json", encoding="utf-8"))["token"]
API = f"https://sheets.googleapis.com/v4/spreadsheets/{SID}"

HIJAU = {"red": 0x13 / 255, "green": 0x5E / 255, "blue": 0x54 / 255}
KERTAS = {"red": 0xF6 / 255, "green": 0xF5 / 255, "blue": 0xF1 / 255}
PUTIH = {"red": 1, "green": 1, "blue": 1}
GARIS = {"red": 0xD8 / 255, "green": 0xD5 / 255, "blue": 0xCD / 255}
GARIS_TEBAL = {"red": 0xB8 / 255, "green": 0xB4 / 255, "blue": 0xAA / 255}


def call(method, url, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method,
                                 headers={"Authorization": f"Bearer {TOK}",
                                          "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode()[:900]); raise


meta = call("GET", API + "?fields=sheets(properties(sheetId,title,gridProperties))")
sheets = {s["properties"]["title"]: s["properties"] for s in meta["sheets"]}
print({k: (v["sheetId"], v["gridProperties"].get("rowCount"), v["gridProperties"].get("columnCount")) for k, v in sheets.items()})

# kolom angka yang rata kanan
rata_kanan = {"Absensi": [7, 8], "Shift": [4], "Karyawan": [], "Izin": []}
lebar = {
    "Karyawan": [70, 170, 150, 80, 70],
    "Shift": [60, 120, 110, 110, 130],
    "Absensi": [100, 100, 160, 90, 90, 90, 80, 95, 95, 190],
    "Izin": [70, 100, 150, 80, 110, 110, 200, 100, 110, 140],
}
baris_data = {"Karyawan": 4, "Shift": 3, "Absensi": 34, "Izin": 3}

req = []
for judul, p in sheets.items():
    sid = p["sheetId"]
    kol = len(lebar.get(judul, [])) 
    for i, w in enumerate(lebar.get(judul, [])):
        req.append({"updateDimensionProperties": {
            "range": {"sheetId": sid, "dimension": "COLUMNS", "startIndex": i, "endIndex": i + 1},
            "properties": {"pixelSize": w}, "fields": "pixelSize"}})
    # header
    req.append({"repeatCell": {
        "range": {"sheetId": sid, "startRowIndex": 0, "endRowIndex": 1, "startColumnIndex": 0, "endColumnIndex": kol},
        "cell": {"userEnteredFormat": {
            "backgroundColor": HIJAU,
            "textFormat": {"foregroundColor": PUTIH, "fontSize": 10, "bold": True},
            "horizontalAlignment": "CENTER",
            "verticalAlignment": "MIDDLE"}},
        "fields": "userEnteredFormat(backgroundColor,textFormat,horizontalAlignment,verticalAlignment)"}})
    req.append({"updateDimensionProperties": {
        "range": {"sheetId": sid, "dimension": "ROWS", "startIndex": 0, "endIndex": 1},
        "properties": {"pixelSize": 34}, "fields": "pixelSize"}})
    # border seluruh tabel
    n = baris_data.get(judul, 1)
    req.append({"updateBorders": {
        "range": {"sheetId": sid, "startRowIndex": 0, "endRowIndex": n, "startColumnIndex": 0, "endColumnIndex": kol},
        "top": {"style": "SOLID", "color": GARIS_TEBAL},
        "bottom": {"style": "SOLID", "color": GARIS_TEBAL},
        "left": {"style": "SOLID", "color": GARIS_TEBAL},
        "right": {"style": "SOLID", "color": GARIS_TEBAL},
        "innerHorizontal": {"style": "SOLID", "color": GARIS},
        "innerVertical": {"style": "SOLID", "color": GARIS}}})
    # banding baris data
    if n > 1:
        req.append({"addBanding": {"bandedRange": {
            "range": {"sheetId": sid, "startRowIndex": 1, "endRowIndex": n, "startColumnIndex": 0, "endColumnIndex": kol},
            "rowProperties": {
                "firstBandColorStyle": {"rgbColor": PUTIH},
                "secondBandColorStyle": {"rgbColor": KERTAS}}}}})
    # angka rata kanan
    for c in rata_kanan.get(judul, []):
        req.append({"repeatCell": {
            "range": {"sheetId": sid, "startRowIndex": 1, "endRowIndex": n, "startColumnIndex": c - 1, "endColumnIndex": c},
            "cell": {"userEnteredFormat": {"horizontalAlignment": "RIGHT"}},
            "fields": "userEnteredFormat.horizontalAlignment"}})
    # bekukan header
    req.append({"updateSheetProperties": {
        "properties": {"sheetId": sid, "gridProperties": {"frozenRowCount": 1}},
        "fields": "gridProperties.frozenRowCount"}})

res = call("POST", API + ":batchUpdate", {"requests": req})
print("replies:", len(res["replies"]))

#!/usr/bin/env python3
"""FoodStock Manager local CSV API and static web server."""
from __future__ import annotations
import csv, io, json, mimetypes, os, re, tempfile, threading
from datetime import date
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, unquote

ROOT = Path(__file__).resolve().parent
DATA_FILE = ROOT / "data" / "food_inventory_200_products.csv"
HOST, PORT = "127.0.0.1", 8000
LOCK = threading.RLock()
FIELDS = [
    "SKU", "GTIN_EAN13", "Product_Name", "Category", "Brand", "Supplier_ID",
    "Supplier_Name", "Supplier_SKU", "Batch_Lot_Number", "Manufacture_Date",
    "Received_Date", "Expiry_Date", "Shelf_Life_Days", "Warehouse_Location",
    "Quantity_Received", "Quantity_On_Hand", "Unit", "Purchase_Cost_UAH",
    "Selling_Price_UAH", "Reorder_Point", "Reorder_Quantity", "Country_of_Origin",
    "Allergen_Information", "Storage_Conditions", "Record_Status", "Days_To_Expiry",
    "Expiry_Status_As_Of_2026_12_04", "Stock_Status"
]
DATE_FIELDS = {"Manufacture_Date", "Received_Date", "Expiry_Date"}
NUMERIC_FIELDS = {"Shelf_Life_Days", "Quantity_Received", "Quantity_On_Hand", "Purchase_Cost_UAH", "Selling_Price_UAH", "Reorder_Point", "Reorder_Quantity"}

def read_rows():
    if not DATA_FILE.exists():
        DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
        with DATA_FILE.open("w", newline="", encoding="utf-8-sig") as f:
            csv.DictWriter(f, fieldnames=FIELDS).writeheader()
    with DATA_FILE.open("r", newline="", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        if reader.fieldnames != FIELDS:
            raise ValueError("CSV header does not match the required 28-column inventory schema.")
        return [{k: (row.get(k) or "").strip() for k in FIELDS} for row in reader]

def write_rows(rows):
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(prefix="inventory_", suffix=".csv", dir=DATA_FILE.parent)
    try:
        with os.fdopen(fd, "w", newline="", encoding="utf-8-sig") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS, extrasaction="ignore")
            writer.writeheader()
            for row in rows:
                writer.writerow({field: row.get(field, "") for field in FIELDS})
        os.replace(temp_name, DATA_FILE)
    except Exception:
        try: os.unlink(temp_name)
        except OSError: pass
        raise

def validate_record(payload, existing_sku=None):
    if not isinstance(payload, dict):
        raise ValueError("Product data must be a JSON object.")
    row = {field: str(payload.get(field, "") if payload.get(field) is not None else "").strip() for field in FIELDS}
    if not row["SKU"] or not row["Product_Name"]:
        raise ValueError("SKU and Product Name are required.")
    if len(row["SKU"]) > 64:
        raise ValueError("SKU must be 64 characters or fewer.")
    for field in DATE_FIELDS:
        value = row[field]
        if value:
            try:
                parsed = date.fromisoformat(value)
                if parsed.isoformat() != value: raise ValueError()
            except ValueError:
                raise ValueError(f"{field} must use YYYY-MM-DD format.")
    for field in NUMERIC_FIELDS:
        value = row[field]
        if value:
            try:
                number = float(value)
                if number < 0: raise ValueError()
            except ValueError:
                raise ValueError(f"{field} must be a non-negative number.")
    return row

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)
    def log_message(self, fmt, *args):
        print("[FoodStock] " + fmt % args)
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status); self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body))); self.send_header("Cache-Control", "no-store")
        self.end_headers(); self.wfile.write(body)
    def read_json(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length > 2_000_000: raise ValueError("Request is too large.")
        return json.loads(self.rfile.read(length).decode("utf-8"))
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/products":
            try:
                with LOCK: rows = read_rows()
                return self.send_json(200, {"products": rows, "count": len(rows), "fields": FIELDS})
            except Exception as e: return self.send_json(500, {"error": str(e)})
        if path == "/api/export":
            try:
                with LOCK: read_rows()
                data = DATA_FILE.read_bytes()
                self.send_response(200); self.send_header("Content-Type", "text/csv; charset=utf-8")
                self.send_header("Content-Disposition", 'attachment; filename="food_inventory_200_products.csv"')
                self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data)
            except Exception as e: self.send_json(500, {"error": str(e)})
            return
        return super().do_GET()
    def do_POST(self):
        path = urlparse(self.path).path
        try:
            if path == "/api/products":
                payload = self.read_json()
                with LOCK:
                    rows = read_rows(); row = validate_record(payload)
                    if any(p["SKU"].casefold() == row["SKU"].casefold() for p in rows):
                        return self.send_json(409, {"error": f"SKU {row['SKU']} already exists."})
                    rows.append(row); write_rows(rows)
                return self.send_json(201, {"product": row, "count": len(rows)})
            if path == "/api/import":
                length = int(self.headers.get("Content-Length", "0"))
                if length > 10_000_000: return self.send_json(413, {"error": "CSV file is too large (10 MB maximum)."})
                raw = self.rfile.read(length)
                try: decoded = raw.decode("utf-8-sig")
                except UnicodeDecodeError: return self.send_json(400, {"error": "CSV must be UTF-8 encoded."})
                reader = csv.DictReader(io.StringIO(decoded))
                if reader.fieldnames != FIELDS: return self.send_json(400, {"error": "CSV columns do not match the required 28-column schema and order."})
                imported, seen = [], set()
                for line_no, item in enumerate(reader, start=2):
                    if not any((v or "").strip() for v in item.values()): continue
                    row = validate_record(item)
                    key = row["SKU"].casefold()
                    if key in seen: return self.send_json(400, {"error": f"Duplicate SKU {row['SKU']} in CSV (line {line_no})."})
                    seen.add(key); imported.append(row)
                if not imported: return self.send_json(400, {"error": "The CSV contains no product records."})
                with LOCK: write_rows(imported)
                return self.send_json(200, {"message": "CSV imported successfully.", "count": len(imported)})
            return self.send_json(404, {"error": "Endpoint not found."})
        except json.JSONDecodeError: return self.send_json(400, {"error": "Invalid JSON request."})
        except ValueError as e: return self.send_json(400, {"error": str(e)})
        except Exception as e: return self.send_json(500, {"error": str(e)})
    def do_PUT(self):
        match = re.fullmatch(r"/api/products/(.+)", urlparse(self.path).path)
        if not match: return self.send_json(404, {"error": "Endpoint not found."})
        old_sku = unquote(match.group(1))
        try:
            payload = self.read_json()
            with LOCK:
                rows = read_rows(); index = next((i for i,p in enumerate(rows) if p["SKU"] == old_sku), None)
                if index is None: return self.send_json(404, {"error": "Product not found."})
                row = validate_record(payload, old_sku)
                if row["SKU"] != old_sku: return self.send_json(400, {"error": "SKU cannot be changed during editing."})
                rows[index] = row; write_rows(rows)
            return self.send_json(200, {"product": row, "count": len(rows)})
        except json.JSONDecodeError: return self.send_json(400, {"error": "Invalid JSON request."})
        except ValueError as e: return self.send_json(400, {"error": str(e)})
        except Exception as e: return self.send_json(500, {"error": str(e)})
    def do_DELETE(self):
        match = re.fullmatch(r"/api/products/(.+)", urlparse(self.path).path)
        if not match: return self.send_json(404, {"error": "Endpoint not found."})
        sku = unquote(match.group(1))
        try:
            with LOCK:
                rows = read_rows(); updated = [p for p in rows if p["SKU"] != sku]
                if len(updated) == len(rows): return self.send_json(404, {"error": "Product not found."})
                write_rows(updated)
            return self.send_json(200, {"message": "Product deleted.", "count": len(updated)})
        except Exception as e: return self.send_json(500, {"error": str(e)})

if __name__ == "__main__":
    print(f"FoodStock Manager running at http://{HOST}:{PORT}")
    print(f"Master CSV: {DATA_FILE}")
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()

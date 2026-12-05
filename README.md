# FoodStock Manager — Module 3: CSV-backed Inventory Management

This package extends Module 2 with browser-based Add, Edit, Delete, CSV Import and CSV Export. The Python standard-library server writes changes directly to `data/food_inventory_200_products.csv`.

## Package contents
- `server.py` — local Python HTTP server and JSON/CSV API
- `index.html` — inventory dashboard and product form
- `css/style.css` — responsive interface
- `js/app.js` — dashboard, validation, CRUD and import workflow
- `data/food_inventory_200_products.csv` — master inventory CSV (200 initial records)

## Install into your existing project
Extract the ZIP and copy its contents into your existing `~/projects/foodstock-manager` folder, replacing `index.html`, `css/style.css`, `js/app.js`, `README.md`, and the CSV in `data/`. Add `server.py` to the project root.

**Keep your existing `.git/` directory and `.gitignore` file. Do not delete the Git repository.** Make a backup of your current CSV before replacing it if you have already entered real inventory data.

Expected layout:

```text
foodstock-manager/
├── .git/
├── server.py
├── index.html
├── README.md
├── css/
│   └── style.css
├── js/
│   └── app.js
└── data/
    └── food_inventory_200_products.csv
```

## Run on Ubuntu / WSL
Open the VS Code terminal in the project root:

```bash
cd ~/projects/foodstock-manager
python3 server.py
```

Open **http://127.0.0.1:8000** in your browser. Keep the terminal/server process running while using the application. Stop it with `Ctrl+C`.

Do not use `python3 -m http.server` for this version: `server.py` serves the website and handles CSV writes.

## How saving works
- **Add product:** validates the required SKU and Product name, then appends a row to the master CSV.
- **Edit:** updates the selected row in the master CSV. SKU is fixed during editing.
- **Delete:** removes the selected SKU after browser confirmation.
- **Export CSV:** downloads the current master CSV.
- **Import CSV:** validates the exact 28-column header and replaces the master CSV. Duplicate SKUs and invalid dates/numbers are rejected. Export a backup before importing because import replaces the complete dataset.

All 28 columns from the supplied dataset are retained. Fields not entered for a new product remain blank. Dates must use `YYYY-MM-DD`; numeric fields must be non-negative. The dashboard calculates expiry status dynamically from `Expiry_Date` using today's date.

## Important limitations and deployment notes
- This is a local single-computer development server bound to `127.0.0.1`; it is not configured for access by other employees or the public internet.
- The CSV is the shared data file for this running server. Do not edit it externally while the application is running or run multiple server instances against it.
- There is no user login or audit history yet. Add authentication, backups and a production-grade deployment plan before exposing inventory editing to a network.
- The server uses only Python's standard library; no `pip install` is required.

## Git after testing

```bash
git status
git add server.py index.html css/style.css js/app.js data/food_inventory_200_products.csv README.md
git commit -m "feat: add CSV-backed inventory management"
git push
```

git status# Smart Inventory & Sales Management System

A browser-based inventory and sales app for a small shop. Built with HTML, CSS and vanilla JavaScript only.

## How to Run

1. Keep `index.html`, `style.css`, `app.js` in the same folder.
2. Double-click `index.html` (opens in any modern browser). No server or install needed.

## Features

- **Dashboard**: product count, revenue, completed orders, low-stock count, top-selling product, inventory cost value, low-stock list.
- **Products**: add/edit/delete (with confirmation), search, category filter, sort by name/price/quantity, validation (required fields, positive prices with max 2 decimals, whole-number quantities), duplicate-ID prevention. Saving a selling price below the purchase price asks for confirmation.
- **New Sale**: cart with +/−/remove, stock limit enforcement, 10% discount at subtotal >= PKR 10,000, 5% tax on discounted subtotal, atomic checkout. The cart is automatically reduced if stock changes (e.g. after a product edit or a sale in another tab).
- **Sales History**: search by Sale ID, filter by date.
- **Storage**: products and sales are saved together under one `localStorage` key (`sims_data`), so every save is all-or-nothing. Checkout builds the new stock and sale first and only applies them after the save succeeds. If any save fails, nothing changes and an error is shown. Invalid or duplicate stored records are ignored safely; older two-key data is migrated automatically.
- **Multiple tabs**: open tabs reload automatically when another tab saves (`storage` event), so stock values stay current.
- **Accessibility**: labelled controls, screen-reader labels on cart buttons, visible keyboard focus, status messages announced.

## Suggested Test Flow

1. Add `PRD-001 / Wireless Mouse / Electronics / 1200 / 1800 / 25 / 5`, plus a few more products.
2. Go to New Sale, add several items, check discount/tax/total.
3. Checkout, then see stock reduced in Products.
4. Check Sales History, then refresh the page: data stays.

## Automated Tests

Open `index.html?test` (add `?test` to the address bar). The self-tests at the bottom of `app.js` run against a fake storage, so real data is never touched. Results appear in the browser console (F12) and as a toast (e.g. "18/18 tests passed"). They cover validation rules, discount/tax boundaries, stock limits, checkout (including failure cases and that inputs are never mutated), cart reconciliation, product-ID edits, storage failure, corrupt/duplicate data and migration.

## Assumptions & Limitations

- Currency is PKR; discount and tax values are rounded to 2 decimals.
- Product ID comparison is case-insensitive.
- Editing a product's price does not change past sales (sales store a snapshot of name and price).
- Deleting a product keeps its past sales in history.
- Data is per-browser: clearing site data or using another browser/device loses it. No backend, login or export.
- Date filter uses the browser's local date.
- If another tab or a sale changes stock while a product edit form is open, the edit form is cancelled so old numbers can't overwrite newer stock.
- Tests live inside `app.js` (no separate test runner) to keep the project to the original four files.

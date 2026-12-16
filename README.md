# Smart Inventory & Sales Management System

A browser-based inventory and sales app for a small shop. Built with HTML, CSS and vanilla JavaScript only.

## How to Run
1. Keep `index.html`, `style.css`, `app.js` in the same folder.
2. Double-click `index.html` (opens in any modern browser). No server or install needed.

## Features
- **Dashboard**: product count, revenue, completed orders, low-stock count, top-selling product, inventory cost value, low-stock list.
- **Products**: add/edit/delete (with confirmation), search, category filter, sort by name/price/quantity, validation, duplicate-ID prevention.
- **New Sale**: cart with +/−/remove, stock limit enforcement, 10% discount at subtotal >= PKR 10,000, 5% tax on discounted subtotal, atomic checkout (rolls back on failure).
- **Sales History**: search by Sale ID, filter by date.
- **Storage**: products and sales saved in `localStorage`; invalid stored data is ignored safely.

## Suggested Test Flow
1. Add `PRD-001 / Wireless Mouse / Electronics / 1200 / 1800 / 25 / 5`, plus a few more products.
2. Go to New Sale, add several items, check discount/tax/total.
3. Checkout, then see stock reduced in Products.
4. Check Sales History, then refresh the page: data stays.

## Assumptions & Limitations
- Currency is PKR; discount and tax values are rounded to 2 decimals.
- Product ID comparison is case-insensitive.
- Editing a product's price does not change past sales (sales store a snapshot of name and price).
- Deleting a product keeps its past sales in history.
- Data is per-browser: clearing site data or using another browser/device loses it. No backend, login or export.
- Date filter uses the browser's local date.

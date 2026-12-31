'use strict';
// ---------- Logic (pure functions, no DOM; the self-tests at the bottom use them too) ----------
const Logic = (() => {
  const KEY = 'sims_data', OLD_P = 'sims_products', OLD_S = 'sims_sales';
  const r2 = n => Math.round(n * 100) / 100;
  const isNum = v => typeof v === 'number' && isFinite(v);
  const str = v => typeof v === 'string' && v.trim() !== '';
  const validProduct = p => !!(p && str(p.id) && str(p.name) && str(p.category) && isNum(p.purchase) && p.purchase > 0 &&
    isNum(p.selling) && p.selling > 0 && Number.isSafeInteger(p.qty) && p.qty >= 0 && Number.isSafeInteger(p.min) && p.min >= 0);
  const validItem = i => !!(i && str(i.id) && str(i.name) && Number.isInteger(i.qty) && i.qty > 0 && isNum(i.price) && i.price >= 0);
  const validSale = s => !!(s && str(s.id) && typeof s.ts === 'string' && !isNaN(new Date(s.ts)) && Array.isArray(s.items) &&
    s.items.length > 0 && s.items.every(validItem) && ['subtotal', 'discount', 'tax', 'total'].every(k => isNum(s[k])));
  const readJSON = (st, k) => { try { return JSON.parse(st.getItem(k)); } catch (e) { return null; } };
  const arr = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
  const unique = list => { const seen = new Set(); return list.filter(x => { const k = x.id.toLowerCase(); return seen.has(k) ? false : seen.add(k); }); };

  // Products + sales live under ONE key, so a save is all-or-nothing. Old two-key data is migrated.
  function loadState(st) {
    const s = readJSON(st, KEY) || { products: readJSON(st, OLD_P), sales: readJSON(st, OLD_S) };
    return { products: unique(arr(s.products, validProduct)), sales: unique(arr(s.sales, validSale)) };
  }
  function persist(st, products, sales) {
    try { st.setItem(KEY, JSON.stringify({ products, sales })); return true; } catch (e) { return false; }
  }
  // f = raw form strings. Returns { errors, item }.
  function validateProduct(f, products, editId) {
    const id = String(f.id).trim(), name = String(f.name).trim(), category = String(f.category).trim(), errors = [];
    const price = (v, label) => {
      const s = String(v).trim(), n = Number(s);
      if (s === '' || !isFinite(n) || n <= 0) errors.push(`${label} price must be a positive number.`);
      else if (r2(n) !== n) errors.push(`${label} price can have at most 2 decimal places.`);
      return n;
    };
    const whole = (v, label) => {
      const s = String(v).trim();
      if (!/^\d+$/.test(s) || !Number.isSafeInteger(Number(s))) { errors.push(`${label} must be a non-negative whole number.`); return NaN; }
      return Number(s);
    };
    if (!id) errors.push('Product ID is required.'); else if (id.length > 30) errors.push('Product ID must be at most 30 characters.');
    if (!name) errors.push('Name is required.'); else if (name.length > 100) errors.push('Name must be at most 100 characters.');
    if (!category) errors.push('Category is required.'); else if (category.length > 50) errors.push('Category must be at most 50 characters.');
    const purchase = price(f.purchase, 'Purchase'), selling = price(f.selling, 'Selling');
    const qty = whole(f.qty, 'Quantity'), min = whole(f.min, 'Minimum stock');
    if (id && products.some(p => p.id.toLowerCase() === id.toLowerCase() && p.id !== editId)) errors.push('Product ID already exists.');
    return { errors, item: { id, name, category, purchase, selling, qty, min } };
  }
  // lines: [{qty, price}] -> 10% discount at subtotal >= 10000, then 5% tax on the discounted amount
  function calcTotals(lines) {
    const subtotal = r2(lines.reduce((a, l) => a + l.qty * l.price, 0));
    const discount = subtotal >= 10000 ? r2(subtotal * 0.1) : 0;
    const tax = r2((subtotal - discount) * 0.05);
    return { subtotal, discount, tax, total: r2(subtotal - discount + tax) };
  }
  // Pure checkout: returns the new sale + new products and never changes its inputs.
  // Nothing is applied until the caller has saved successfully, so a failure can't leave half a sale.
  function buildSale(products, cart, id, ts) {
    if (!cart.length) throw new Error('Cannot checkout an empty cart');
    const items = cart.map(c => {
      const p = products.find(x => x.id === c.id);
      if (!p || !Number.isInteger(c.qty) || c.qty < 1 || c.qty > p.qty) throw new Error(`Insufficient stock for ${p ? p.name : c.id}`);
      return { id: p.id, name: p.name, qty: c.qty, price: p.selling };
    });
    const next = products.map(p => { const i = items.find(x => x.id === p.id); return i ? { ...p, qty: p.qty - i.qty } : p; });
    if (next.some(p => p.qty < 0)) throw new Error('Insufficient stock');
    return { sale: { id, ts, items, ...calcTotals(items) }, products: next };
  }
  const sameState = (a, b) => JSON.stringify([a.products, a.sales]) === JSON.stringify([b.products, b.sales]);
  // Cross-tab safe checkout. Re-reads storage right before writing; if another tab saved in the meantime
  // it returns { stale: true, state: <latest data> } and writes NOTHING (so no lost sale and no oversell).
  function checkout(st, state, cart, id, ts) {
    const fresh = loadState(st);
    if (!sameState(fresh, state)) return { stale: true, state: fresh };
    const r = buildSale(state.products, cart, id, ts);          // re-validates stock against the data we just read
    const sales = [...state.sales, r.sale];
    if (!persist(st, r.products, sales)) throw new Error('Could not save to browser storage. Nothing was changed.');
    return { stale: false, sale: r.sale, state: { products: r.products, sales } };
  }
  // One-time move of old two-key data (sims_products / sims_sales) into the single key, then delete the old keys.
  // Old keys are only removed after the new key was saved successfully.
  function migrate(st) {
    try {
      if (readJSON(st, KEY) || (st.getItem(OLD_P) === null && st.getItem(OLD_S) === null)) return false;
      const s = loadState(st);
      if (!s.products.length && !s.sales.length) return false;
      if (!persist(st, s.products, s.sales)) return false;
      st.removeItem(OLD_P); st.removeItem(OLD_S);
      return true;
    } catch (e) { return false; }
  }
  // "low" follows the spec (quantity at or below the minimum), so it includes out-of-stock items; "out" is quantity 0 only
  const stockCounts = products => ({ low: products.filter(p => p.qty <= p.min).length, out: products.filter(p => p.qty === 0).length });
  // new cart quantity, or null if it would exceed stock
  const nextQty = (current, delta, stock) => (current + delta > stock ? null : Math.max(current + delta, 0));
  // drop missing products, cap quantities at available stock
  function reconcileCart(cart, products) {
    let changed = false;
    const out = [];
    cart.forEach(c => {
      const p = products.find(x => x.id === c.id), q = p ? Math.min(c.qty, p.qty) : 0;
      if (q !== c.qty) changed = true;
      if (q > 0) out.push({ id: c.id, qty: q });
    });
    return { cart: out, changed };
  }
  const renameInCart = (cart, oldId, newId) => cart.map(c => (c.id === oldId ? { ...c, id: newId } : c));
  const stockStatus = p => (p.qty === 0 ? 'out' : p.qty <= p.min ? 'low' : 'ok');
  function topProduct(sales) {
    const u = {};
    sales.forEach(s => s.items.forEach(i => { const e = u[i.id] || (u[i.id] = { name: i.name, units: 0 }); e.units += i.qty; }));
    return Object.values(u).sort((a, b) => b.units - a.units)[0] || null;
  }
  return { KEY, loadState, persist, validateProduct, calcTotals, buildSale, nextQty, reconcileCart, renameInCart, stockStatus, topProduct, sameState, checkout, migrate, stockCounts };
})();

// ---------- App ----------
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => 'PKR ' + Number(n).toLocaleString('en-PK', { maximumFractionDigits: 2 });
const r2 = n => Math.round(n * 100) / 100;

const store = (() => {            // falls back safely if localStorage is blocked
  try { localStorage.getItem('x'); return localStorage; }
  catch (e) { return { getItem: () => null, removeItem: () => {}, setItem: () => { throw new Error('storage unavailable'); } }; }
})();
Logic.migrate(store);
let { products, sales } = Logic.loadState(store);
let cart = [];

function adopt(state) {            // take over data that another tab saved
  products = state.products; sales = state.sales;
  if ($('#editId').value) resetForm();
  renderAll();
}
// true (screen refreshed) if another tab saved since this tab last loaded: we must never overwrite its data
function syncIfStale() {
  const fresh = Logic.loadState(store);
  if (Logic.sameState(fresh, { products, sales })) return false;
  adopt(fresh); toast('Data was changed in another tab and has been refreshed. Please try again.', 'err');
  return true;
}
// Run a product change. If saving fails, undo it and tell the user (no fake success messages).
function commit(fn) {
  if (syncIfStale()) return false;
  const sp = JSON.stringify(products), sc = JSON.stringify(cart);
  fn();
  if (Logic.persist(store, products, sales)) return true;
  products = JSON.parse(sp); cart = JSON.parse(sc);
  renderAll(); toast('Could not save to browser storage. Nothing was changed.', 'err');
  return false;
}
function toast(msg, type = 'ok') {
  const t = $('#toast'); t.textContent = msg; t.className = type;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 2800);
}
const BADGES = {
  out: '<span class="badge out">Out of stock</span>',
  low: '<span class="badge low">Low stock</span>',
  ok: '<span class="badge ok">In stock</span>',
};
const badge = p => BADGES[Logic.stockStatus(p)];

// ---------- Navigation ----------
document.querySelectorAll('nav button').forEach(b => (b.onclick = () => {
  document.querySelectorAll('nav button, .view').forEach(e => e.classList.remove('active'));
  b.classList.add('active'); $('#' + b.dataset.view).classList.add('active'); renderAll();
}));

// ---------- Dashboard ----------
function renderDashboard() {
  const revenue = sales.reduce((a, s) => a + s.total, 0);
  const low = products.filter(p => p.qty <= p.min);
  const top = Logic.topProduct(sales), n = Logic.stockCounts(products);
  const cost = products.reduce((a, p) => a + p.purchase * p.qty, 0);
  const c = (l, v) => `<div class="card"><small>${l}</small><b>${v}</b></div>`;
  $('#cards').innerHTML = c('Total Products', products.length) + c('Total Revenue', money(r2(revenue))) +
    c('Completed Orders', sales.length) + c('Low-Stock Products (at or below minimum)', n.low) + c('Out of Stock', n.out) +
    c('Inventory Cost Value', money(r2(cost))) +
    c('Top-Selling Product', top ? `${esc(top.name)} (${top.units} units)` : '—');
  $('#lowList').innerHTML = low.length
    ? `<div class="tablewrap"><table><tr><th>Product</th><th>Qty</th><th>Min</th><th>Status</th></tr>${low.map(p =>
      `<tr><td>${esc(p.name)}</td><td>${p.qty}</td><td>${p.min}</td><td>${badge(p)}</td></tr>`).join('')}</table></div>`
    : '<p class="empty">All products are sufficiently stocked 🎉</p>';
}

// ---------- Products ----------
function renderProducts() {
  const cats = [...new Set(products.map(p => p.category))].sort();
  const sel = $('#pcatf'), cur = sel.value;
  sel.innerHTML = '<option value="">All categories</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
  sel.value = cats.includes(cur) ? cur : '';
  const q = $('#psearch').value.trim().toLowerCase(), sort = $('#psort').value;
  const list = products
    .filter(p => (!sel.value || p.category === sel.value) && (p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : a[sort] - b[sort]));
  $('#ptable').innerHTML = list.map(p => `<tr>
    <td>${esc(p.id)}</td><td>${esc(p.name)}</td><td>${esc(p.category)}</td><td>${money(p.purchase)}</td>
    <td>${money(p.selling)}</td><td>${p.qty}</td><td>${p.min}</td><td>${badge(p)}</td>
    <td><button data-edit="${esc(p.id)}">Edit</button> <button class="danger" data-del="${esc(p.id)}">Delete</button></td></tr>`).join('');
  $('#pempty').hidden = list.length > 0;
  $('#invValue').textContent = 'Total inventory cost value: ' + money(r2(products.reduce((a, p) => a + p.purchase * p.qty, 0)));
}
['psearch', 'pcatf', 'psort'].forEach(id => $('#' + id).addEventListener('input', renderProducts));

$('#pform').addEventListener('submit', e => {
  e.preventDefault();
  const editId = $('#editId').value;
  const { errors, item } = Logic.validateProduct({
    id: $('#pid').value, name: $('#pname').value, category: $('#pcat').value,
    purchase: $('#ppur').value, selling: $('#psel').value, qty: $('#pqty').value, min: $('#pmin').value,
  }, products, editId);
  $('#perr').textContent = errors.join('\n');
  if (errors.length) return;
  if (item.selling < item.purchase && !confirm('Selling price is lower than the purchase price. Save anyway?')) return;
  const ok = commit(() => {
    if (editId) { products = products.map(p => (p.id === editId ? item : p)); cart = Logic.renameInCart(cart, editId, item.id); }
    else products.push(item);
  });
  if (!ok) return;
  resetForm(); renderAll(); toast(editId ? 'Product updated' : 'Product added');
});
function resetForm() {
  $('#pform').reset(); $('#editId').value = ''; $('#perr').textContent = '';
  $('#psubmit').textContent = 'Add Product'; $('#pcancel').hidden = true;
}
$('#pcancel').onclick = resetForm;
$('#ptable').addEventListener('click', e => {
  const ed = e.target.dataset.edit, del = e.target.dataset.del;
  if (ed) {
    const p = products.find(x => x.id === ed); if (!p) return;
    $('#editId').value = p.id; $('#pid').value = p.id; $('#pname').value = p.name; $('#pcat').value = p.category;
    $('#ppur').value = p.purchase; $('#psel').value = p.selling; $('#pqty').value = p.qty; $('#pmin').value = p.min;
    $('#perr').textContent = ''; $('#psubmit').textContent = 'Save Changes'; $('#pcancel').hidden = false;
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (del && confirm(`Delete product ${del}? This cannot be undone.`)) {
    const ok = commit(() => { products = products.filter(p => p.id !== del); cart = cart.filter(c => c.id !== del); });
    if (ok) { renderAll(); toast('Product deleted'); }
  }
});

// ---------- Sale & Cart ----------
function renderSaleList() {
  const q = $('#ssearch').value.trim().toLowerCase();
  const list = products.filter(p => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  $('#slist').innerHTML = list.length ? list.map(p => `<div class="pitem">
    <div><b>${esc(p.name)}</b><br><small>${money(p.selling)} · Stock: ${p.qty} ${badge(p)}</small></div>
    <button class="primary" data-add="${esc(p.id)}" ${p.qty === 0 ? 'disabled' : ''}>Add</button></div>`).join('')
    : '<p class="empty">No products available. Add products first.</p>';
}
$('#ssearch').addEventListener('input', renderSaleList);
$('#slist').addEventListener('click', e => { if (e.target.dataset.add) changeQty(e.target.dataset.add, 1); });

function changeQty(id, d) {
  const p = products.find(x => x.id === id); if (!p) return;
  const c = cart.find(x => x.id === id);
  const n = Logic.nextQty(c ? c.qty : 0, d, p.qty);
  if (n === null) return toast(`Only ${p.qty} in stock for ${p.name}`, 'err');
  if (n === 0) cart = cart.filter(x => x.id !== id);
  else if (c) c.qty = n;
  else cart.push({ id, qty: n });
  renderCart();
}
function renderCart() {
  const rc = Logic.reconcileCart(cart, products);   // stock may have changed since items were added
  cart = rc.cart;
  if (rc.changed) toast('Cart adjusted to match available stock', 'err');
  $('#cart').innerHTML = cart.length ? cart.map(c => {
    const p = products.find(x => x.id === c.id), n = esc(p.name);
    return `<div class="crow"><div><b>${n}</b><br><small>${money(p.selling)} each</small></div>
      <div class="qty"><button aria-label="Decrease quantity of ${n}" data-d="-1" data-id="${esc(c.id)}">−</button>${c.qty}<button aria-label="Increase quantity of ${n}" data-d="1" data-id="${esc(c.id)}">+</button></div>
      <div>${money(r2(c.qty * p.selling))}</div><button class="danger" aria-label="Remove ${n} from cart" data-rm="${esc(c.id)}">✕</button></div>`;
  }).join('') : '<p class="empty">Cart is empty. Add products from the list.</p>';
  const t = Logic.calcTotals(cart.map(c => ({ qty: c.qty, price: products.find(p => p.id === c.id).selling })));
  const r = (l, v, cls = '') => `<div class="trow ${cls}"><span>${l}</span><span>${money(v)}</span></div>`;
  $('#totals').innerHTML = r('Subtotal', t.subtotal) + r('Discount (10% if ≥ PKR 10,000)', -t.discount) +
    r('Tax (5%)', t.tax) + r('Grand Total', t.total, 'grand');
}
$('#cart').addEventListener('click', e => {
  const d = e.target.dataset;
  if (d.d) changeQty(d.id, +d.d);
  if (d.rm) { cart = cart.filter(c => c.id !== d.rm); renderCart(); }
});
$('#clearCart').onclick = () => { if (cart.length && confirm('Clear the cart?')) { cart = []; renderCart(); } };

function newSaleId() {
  let id;
  do { id = 'SAL-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(); }
  while (sales.some(s => s.id === id));
  return id;
}
$('#checkout').onclick = () => {
  if (!cart.length) return toast('Cannot checkout an empty cart', 'err');
  if (!confirm('Complete this sale?')) return;
  try {
    // Re-reads storage first and refuses to save if another tab changed the data (no lost sale, no oversell).
    const r = Logic.checkout(store, { products, sales }, cart, newSaleId(), new Date().toISOString());
    if (r.stale) {
      adopt(r.state);
      return toast('Data was changed in another tab. Your cart was checked against the latest stock. Please review it and checkout again.', 'err');
    }
    products = r.state.products; sales = r.state.sales; cart = [];
    const ed = $('#editId').value;
    if (ed && r.sale.items.some(i => i.id === ed)) resetForm();   // its stock changed, so the open edit form would be stale
    renderAll(); toast(`Sale ${r.sale.id} completed`);
  } catch (err) { renderAll(); toast(err.message, 'err'); }
};

// ---------- History ----------
function renderHistory() {
  const q = $('#hsearch').value.trim().toLowerCase(), d = $('#hdate').value;
  const list = sales.filter(s => s.id.toLowerCase().includes(q) && (!d || new Date(s.ts).toLocaleDateString('en-CA') === d)).slice().reverse();
  $('#hlist').innerHTML = list.length ? list.map(s => `<div class="sale">
    <header><span>${esc(s.id)}</span><span>${new Date(s.ts).toLocaleString()}</span></header>
    <ul>${s.items.map(i => `<li>${esc(i.name)} × ${i.qty} — ${money(r2(i.qty * i.price))}</li>`).join('')}</ul>
    <small>Subtotal ${money(s.subtotal)} · Discount ${money(s.discount)} · Tax ${money(s.tax)}</small><br>
    <b>Final Amount: ${money(s.total)}</b></div>`).join('') : '<p class="empty">No sales found.</p>';
}
['hsearch', 'hdate'].forEach(id => $('#' + id).addEventListener('input', renderHistory));
$('#hclear').onclick = () => { $('#hsearch').value = ''; $('#hdate').value = ''; renderHistory(); };

function renderAll() {
  const ed = $('#editId').value;
  if (ed && !products.some(p => p.id === ed)) resetForm();   // the product being edited no longer exists
  renderDashboard(); renderProducts(); renderSaleList(); renderCart(); renderHistory();
}

// another tab saved something: reload so stock values are never stale
window.addEventListener('storage', e => {
  if (e.key !== Logic.KEY) return;
  ({ products, sales } = Logic.loadState(store));
  if ($('#editId').value) resetForm();    // an open edit form could overwrite newer stock numbers
  renderAll(); toast('Data updated from another tab');
});
renderAll();

// ---------- Self-tests: open index.html?test (results appear in the console and as a toast) ----------
function runTests() {
  const mem = (init = {}, failOn) => {      // fake localStorage; failOn() makes setItem throw
    const d = { ...init };
    return { d, removeItem: k => { delete d[k]; }, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { if (failOn && failOn(k)) throw new Error('quota'); d[k] = String(v); } };
  };
  const P = { id: 'PRD-001', name: 'Mouse', category: 'Electronics', purchase: 1200, selling: 1800, qty: 25, min: 5 };
  const P2 = { id: 'PRD-002', name: 'Keyboard', category: 'Electronics', purchase: 2000, selling: 3500, qty: 3, min: 2 };
  const form = o => ({ id: 'PRD-009', name: 'Cable', category: 'Accessories', purchase: '100', selling: '150', qty: '10', min: '2', ...o });
  const errs = (o, list = [P], editId = '') => Logic.validateProduct(form(o), list, editId).errors;
  const eq = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
  const throws = (fn, msg) => { try { fn(); } catch (e) { if (e.message.includes(msg)) return; throw new Error(`wrong error: ${e.message}`); } throw new Error('did not throw'); };
  const cases = {
    'no discount just below PKR 10,000': () => { const t = Logic.calcTotals([{ qty: 1, price: 9999.99 }]); eq([t.subtotal, t.discount], [9999.99, 0]); },
    '10% discount at exactly PKR 10,000, then 5% tax': () => eq(Logic.calcTotals([{ qty: 2, price: 5000 }]), { subtotal: 10000, discount: 1000, tax: 450, total: 9450 }),
    'cart quantity cannot exceed stock or go below zero': () => eq([Logic.nextQty(2, 1, 3), Logic.nextQty(3, 1, 3), Logic.nextQty(1, -1, 3), Logic.nextQty(0, -1, 3)], [3, null, 0, 0]),
    'editing a product ID keeps its cart line': () => eq(Logic.renameInCart([{ id: 'A', qty: 2 }, { id: 'B', qty: 1 }], 'A', 'A2'), [{ id: 'A2', qty: 2 }, { id: 'B', qty: 1 }]),
    'cart shrinks to available stock after a product edit or sale': () => eq(Logic.reconcileCart([{ id: 'PRD-001', qty: 10 }, { id: 'GONE', qty: 1 }, { id: 'PRD-002', qty: 2 }], [{ ...P, qty: 4 }, { ...P2, qty: 0 }]), { cart: [{ id: 'PRD-001', qty: 4 }], changed: true }),
    'stock status: out / low / ok': () => eq([Logic.stockStatus({ ...P, qty: 0 }), Logic.stockStatus({ ...P, qty: 5 }), Logic.stockStatus({ ...P, qty: 6 })], ['out', 'low', 'ok']),
    'valid product passes and values are converted to numbers': () => { const r = Logic.validateProduct(form({}), [P], ''); eq(r.errors, []); eq([r.item.purchase, r.item.qty], [100, 10]); },
    'required fields are enforced': () => eq(errs({ id: ' ', name: '', category: '' }), ['Product ID is required.', 'Name is required.', 'Category is required.']),
    'prices must be positive numbers with at most 2 decimals': () => { eq(errs({ purchase: '0' }), ['Purchase price must be a positive number.']); eq(errs({ selling: '-5' }), ['Selling price must be a positive number.']); eq(errs({ selling: '12abc' }), ['Selling price must be a positive number.']); eq(errs({ selling: '1.005' }), ['Selling price can have at most 2 decimal places.']); },
    'quantity and min stock must be non-negative whole numbers': () => { eq(errs({ qty: '2.5' }), ['Quantity must be a non-negative whole number.']); eq(errs({ qty: '-1' }), ['Quantity must be a non-negative whole number.']); eq(errs({ min: '' }), ['Minimum stock must be a non-negative whole number.']); eq(errs({ qty: '0', min: '0' }), []); },
    'duplicate IDs are rejected (case-insensitive) but editing the same product is fine': () => { eq(errs({ id: 'prd-001' }), ['Product ID already exists.']); eq(errs({ id: 'prd-001' }, [P], 'PRD-001'), []); },
    'checkout deducts stock, totals correctly and does not touch its inputs': () => {
      const before = JSON.stringify([P, P2]), r = Logic.buildSale([P, P2], [{ id: 'PRD-001', qty: 2 }, { id: 'PRD-002', qty: 3 }], 'S1', '2026-01-01T00:00:00.000Z');
      eq(r.products.map(p => p.qty), [23, 0]); eq([r.sale.subtotal, r.sale.discount, r.sale.tax, r.sale.total], [14100, 1410, 634.5, 13324.5]);
      eq(JSON.stringify([P, P2]), before);
    },
    'checkout rejects empty carts and insufficient stock': () => { throws(() => Logic.buildSale([P], [], 'S', 't'), 'empty cart'); throws(() => Logic.buildSale([P], [{ id: 'PRD-001', qty: 26 }], 'S', 't'), 'Insufficient stock'); },
    'top-selling product is by total units sold': () => eq(Logic.topProduct([{ items: [{ id: 'A', name: 'A', qty: 1 }, { id: 'B', name: 'B', qty: 2 }] }, { items: [{ id: 'A', name: 'A', qty: 2 }] }]), { name: 'A', units: 3 }),
    'failed save returns false and leaves stored data untouched': () => { const st = mem({ sims_data: 'OLD' }, () => true); eq([Logic.persist(st, [P], []), st.d.sims_data], [false, 'OLD']); },
    'products and sales are saved together in one key and round-trip': () => {
      const st = mem(), sale = Logic.buildSale([P], [{ id: 'PRD-001', qty: 1 }], 'S1', new Date().toISOString());
      eq(Logic.persist(st, sale.products, [sale.sale]), true); eq(Object.keys(st.d), ['sims_data']); eq(Logic.loadState(st), { products: sale.products, sales: [sale.sale] });
    },
    'corrupt, invalid or duplicate stored data does not crash': () => {
      eq(Logic.loadState(mem({ sims_data: '{not json' })), { products: [], sales: [] });
      eq(Logic.loadState(mem({ sims_data: JSON.stringify({ products: [P, { ...P, id: 'X', qty: -1 }, null, { ...P, id: 'prd-001' }], sales: [{ id: 'S', ts: 'x', items: [null], total: 1 }] }) })), { products: [P], sales: [] });
    },
    'dashboard counts: "low" is at-or-below minimum (includes out of stock), "out" is zero stock only': () => eq(Logic.stockCounts([{ ...P, qty: 0 }, { ...P, qty: 5 }, { ...P, qty: 6 }]), { low: 2, out: 1 }),
    'checkout saves stock and sale together when stored data is unchanged': () => {
      const st = mem(); Logic.persist(st, [P], []);
      const r = Logic.checkout(st, Logic.loadState(st), [{ id: 'PRD-001', qty: 2 }], 'S1', '2026-01-01T00:00:00.000Z');
      eq(r.stale, false); eq(Logic.loadState(st), { products: [{ ...P, qty: 23 }], sales: [r.sale] });
    },
    'checkout in a stale tab is refused: the other tab\'s sale is not lost and stock is not oversold': () => {
      const st = mem(); Logic.persist(st, [P2], []);
      const tabA = Logic.loadState(st), tabB = Logic.loadState(st);                       // two tabs loaded the same data
      Logic.checkout(st, tabB, [{ id: 'PRD-002', qty: 3 }], 'B1', '2026-01-01T00:00:00.000Z');   // tab B sells all 3 keyboards
      const r = Logic.checkout(st, tabA, [{ id: 'PRD-002', qty: 3 }], 'A1', '2026-01-01T00:00:00.000Z');   // tab A is now stale
      const now = Logic.loadState(st);
      eq(r.stale, true); eq([now.sales.map(s => s.id), now.products[0].qty], [['B1'], 0]); eq(r.state, now);
    },
    'checkout with a failing save throws and leaves storage untouched': () => {
      const st = mem({}, k => k === 'sims_data' && st.d.__fail); Logic.persist(st, [P], []); st.d.__fail = 1;
      const before = st.d.sims_data; throws(() => Logic.checkout(st, Logic.loadState(st), [{ id: 'PRD-001', qty: 1 }], 'S', 't'), 'Nothing was changed'); eq(st.d.sims_data, before);
    },
    'migration moves old keys into the new key and then removes them': () => {
      const st = mem({ sims_products: JSON.stringify([P]) });
      eq(Logic.migrate(st), true); eq(Object.keys(st.d), ['sims_data']); eq(Logic.loadState(st).products, [P]); eq(Logic.migrate(st), false);
    },
    'migration keeps the old keys if the new save fails': () => {
      const st = mem({ sims_products: JSON.stringify([P]) }, k => k === 'sims_data');
      eq(Logic.migrate(st), false); eq(Object.keys(st.d), ['sims_products']);
    },
    'old two-key data is migrated': () => eq(Logic.loadState(mem({ sims_products: JSON.stringify([P]) })).products, [P]),
  };
  let pass = 0;
  for (const [name, fn] of Object.entries(cases)) {
    try { fn(); pass++; console.log('✅', name); } catch (e) { console.error('❌', name, '-', e.message); }
  }
  const total = Object.keys(cases).length;
  toast(`${pass}/${total} tests passed`, pass === total ? 'ok' : 'err');
}
if (location.search.includes('test')) runTests();

'use strict';
const KEY_P = 'sims_products', KEY_S = 'sims_sales';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => 'PKR ' + Number(n).toLocaleString('en-PK', {maximumFractionDigits: 2});
const r2 = n => Math.round(n * 100) / 100;
const isNum = v => typeof v === 'number' && isFinite(v);

// ---------- Storage (safe against missing/invalid data) ----------
function load(key, valid) {
  try {
    const d = JSON.parse(localStorage.getItem(key));
    return Array.isArray(d) ? d.filter(valid) : [];
  } catch (e) { return []; }
}
let products = load(KEY_P, p => p && typeof p.id === 'string' && p.name && isNum(p.purchase) && isNum(p.selling) &&
  Number.isInteger(p.qty) && p.qty >= 0 && Number.isInteger(p.min) && p.min >= 0);
let sales = load(KEY_S, s => s && s.id && Array.isArray(s.items) && isNum(s.total) && !isNaN(new Date(s.ts)));
let cart = [];

function save() {
  try {
    localStorage.setItem(KEY_P, JSON.stringify(products));
    localStorage.setItem(KEY_S, JSON.stringify(sales));
    return true;
  } catch (e) { return false; }
}
function toast(msg, type = 'ok') {
  const t = $('#toast'); t.textContent = msg; t.className = type;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = '', 2800);
}
const status = p => p.qty === 0 ? 'out' : p.qty <= p.min ? 'low' : 'ok';
const badge = p => ({out: '<span class="badge out">Out of stock</span>', low: '<span class="badge low">Low stock</span>', ok: '<span class="badge ok">In stock</span>'}[status(p)]);

// ---------- Navigation ----------
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button, .view').forEach(e => e.classList.remove('active'));
  b.classList.add('active'); $('#' + b.dataset.view).classList.add('active');
  renderAll();
});

// ---------- Dashboard ----------
function renderDashboard() {
  const revenue = sales.reduce((a, s) => a + s.total, 0);
  const low = products.filter(p => p.qty <= p.min);
  const units = {};
  sales.forEach(s => s.items.forEach(i => units[i.name] = (units[i.name] || 0) + i.qty));
  const top = Object.entries(units).sort((a, b) => b[1] - a[1])[0];
  const cost = products.reduce((a, p) => a + p.purchase * p.qty, 0);
  const c = (l, v) => `<div class="card"><small>${l}</small><b>${v}</b></div>`;
  $('#cards').innerHTML = c('Total Products', products.length) + c('Total Revenue', money(r2(revenue))) +
    c('Completed Orders', sales.length) + c('Low-Stock Products', low.length) +
    c('Inventory Cost Value', money(r2(cost))) +
    c('Top-Selling Product', top ? `${esc(top[0])} (${top[1]} units)` : '—');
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
  const list = products.filter(p => (!sel.value || p.category === sel.value) &&
    (p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)))
    .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : a[sort] - b[sort]);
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
  const id = $('#pid').value.trim(), name = $('#pname').value.trim(), category = $('#pcat').value.trim();
  const purchase = parseFloat($('#ppur').value), selling = parseFloat($('#psel').value);
  const qtyRaw = $('#pqty').value.trim(), minRaw = $('#pmin').value.trim();
  const qty = Number(qtyRaw), min = Number(minRaw);
  const errs = [];
  if (!id) errs.push('Product ID is required.');
  if (!name) errs.push('Name is required.');
  if (!category) errs.push('Category is required.');
  if (!(purchase > 0)) errs.push('Purchase price must be a positive number.');
  if (!(selling > 0)) errs.push('Selling price must be a positive number.');
  if (qtyRaw === '' || !Number.isInteger(qty) || qty < 0) errs.push('Quantity must be a non-negative whole number.');
  if (minRaw === '' || !Number.isInteger(min) || min < 0) errs.push('Minimum stock must be a non-negative whole number.');
  if (id && products.some(p => p.id.toLowerCase() === id.toLowerCase() && p.id !== editId)) errs.push('Product ID already exists.');
  $('#perr').textContent = errs.join('\n');
  if (errs.length) return;
  const item = {id, name, category, purchase, selling, qty, min};
  if (editId) {
    products = products.map(p => p.id === editId ? item : p);
    cart.forEach(c => { if (c.id === editId) c.id = id; });
  } else products.push(item);
  save(); resetForm(); renderAll();
  toast(editId ? 'Product updated' : 'Product added');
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
    $('#psubmit').textContent = 'Save Changes'; $('#pcancel').hidden = false; scrollTo({top: 0, behavior: 'smooth'});
  }
  if (del && confirm(`Delete product ${del}? This cannot be undone.`)) {
    products = products.filter(p => p.id !== del); cart = cart.filter(c => c.id !== del);
    save(); renderAll(); toast('Product deleted');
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
  let c = cart.find(x => x.id === id);
  if (!c) { if (d > 0) cart.push(c = {id, qty: 0}); else return; }
  if (c.qty + d > p.qty) return toast(`Only ${p.qty} in stock for ${p.name}`, 'err');
  c.qty += d;
  if (c.qty <= 0) cart = cart.filter(x => x !== c);
  renderCart();
}
function calc() {
  const subtotal = r2(cart.reduce((a, c) => a + c.qty * products.find(p => p.id === c.id).selling, 0));
  const discount = subtotal >= 10000 ? r2(subtotal * 0.10) : 0;
  const tax = r2((subtotal - discount) * 0.05);
  return {subtotal, discount, tax, total: r2(subtotal - discount + tax)};
}
function renderCart() {
  cart = cart.filter(c => products.some(p => p.id === c.id));
  $('#cart').innerHTML = cart.length ? cart.map(c => {
    const p = products.find(x => x.id === c.id);
    return `<div class="crow"><div><b>${esc(p.name)}</b><br><small>${money(p.selling)} each</small></div>
      <div class="qty"><button data-d="-1" data-id="${esc(c.id)}">−</button>${c.qty}<button data-d="1" data-id="${esc(c.id)}">+</button></div>
      <div>${money(r2(c.qty * p.selling))}</div><button class="danger" data-rm="${esc(c.id)}">✕</button></div>`;
  }).join('') : '<p class="empty">Cart is empty. Add products from the list.</p>';
  const t = calc(), r = (l, v, cls = '') => `<div class="trow ${cls}"><span>${l}</span><span>${money(v)}</span></div>`;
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
  const snapP = JSON.stringify(products), snapS = JSON.stringify(sales);
  try {
    const items = cart.map(c => {
      const p = products.find(x => x.id === c.id);
      if (!p || c.qty < 1 || c.qty > p.qty) throw new Error(`Insufficient stock for ${p ? p.name : c.id}`);
      return {id: p.id, name: p.name, qty: c.qty, price: p.selling};
    });
    const sale = {id: newSaleId(), ts: new Date().toISOString(), items, ...calc()};
    items.forEach(i => products.find(p => p.id === i.id).qty -= i.qty);
    sales.push(sale);
    if (!save()) throw new Error('Could not save to browser storage');
    cart = []; renderAll(); toast(`Sale ${sale.id} completed`);
  } catch (err) {
    products = JSON.parse(snapP); sales = JSON.parse(snapS);   // rollback: no partial changes
    save(); renderAll(); toast(err.message, 'err');
  }
};

// ---------- History ----------
function renderHistory() {
  const q = $('#hsearch').value.trim().toLowerCase(), d = $('#hdate').value;
  const list = sales.filter(s => s.id.toLowerCase().includes(q) &&
    (!d || new Date(s.ts).toLocaleDateString('en-CA') === d)).slice().reverse();
  $('#hlist').innerHTML = list.length ? list.map(s => `<div class="sale">
    <header><span>${esc(s.id)}</span><span>${new Date(s.ts).toLocaleString()}</span></header>
    <ul>${s.items.map(i => `<li>${esc(i.name)} × ${i.qty} — ${money(r2(i.qty * i.price))}</li>`).join('')}</ul>
    <small>Subtotal ${money(s.subtotal)} · Discount ${money(s.discount)} · Tax ${money(s.tax)}</small><br>
    <b>Final Amount: ${money(s.total)}</b></div>`).join('')
    : '<p class="empty">No sales found.</p>';
}
['hsearch', 'hdate'].forEach(id => $('#' + id).addEventListener('input', renderHistory));
$('#hclear').onclick = () => { $('#hsearch').value = ''; $('#hdate').value = ''; renderHistory(); };

function renderAll() { renderDashboard(); renderProducts(); renderSaleList(); renderCart(); renderHistory(); }
renderAll();

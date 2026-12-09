/* InsectSpecimen cart — Shopify-style flow, no payment. localStorage based. */
(function () {
  var KEY = 'is_cart_v1';
  var ORDER_KEY = 'is_orders_v1';

  function read() { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function write(c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} updateBadge(); render(); }
  function count() { return read().reduce(function (s, i) { return s + i.qty; }, 0); }

  function add(id, name, img) {
    var c = read(), found = c.filter(function (i) { return i.id === id; })[0];
    if (found) { found.qty++; } else { c.push({ id: id, name: name, img: img, qty: 1 }); }
    write(c); openCart();
  }
  function setQty(id, q) {
    var c = read(), f = c.filter(function (i) { return i.id === id; })[0];
    if (f) { f.qty = Math.max(1, parseInt(q, 10) || 1); }
    write(c);
  }
  function removeItem(id) { write(read().filter(function (i) { return i.id !== id; })); }
  function clear() { write([]); }

  function updateBadge() {
    var n = count();
    document.querySelectorAll('.cart-badge').forEach(function (b) {
      b.textContent = n;
      b.style.display = n ? 'flex' : 'none';
    });
  }

  /* ---------- drawer markup ---------- */
  function ensureDrawer() {
    if (document.getElementById('cart-drawer')) return;
    var wrap = document.createElement('div');
    wrap.innerHTML =
      '<div id="cart-overlay" class="cart-overlay"></div>' +
      '<aside id="cart-drawer" class="cart-drawer" aria-label="Shopping cart">' +
      '  <div class="cart-head"><h3>Your Cart</h3><button id="cart-close" class="cart-close" aria-label="Close">&times;</button></div>' +
      '  <div id="cart-items" class="cart-items"></div>' +
      '  <div class="cart-foot">' +
      '    <div class="cart-sub"><span id="cart-count-label">0 items</span></div>' +
      '    <a href="/checkout" id="cart-checkout" class="btn btn-primary cart-checkout-btn">Proceed to Checkout</a>' +
      '    <p class="cart-note">Wholesale inquiry — pricing confirmed by our team after checkout. No payment taken online.</p>' +
      '  </div>' +
      '</aside>';
    document.body.appendChild(wrap);
    document.getElementById('cart-close').addEventListener('click', closeCart);
    document.getElementById('cart-overlay').addEventListener('click', closeCart);
  }

  function render() {
    ensureDrawer();
    var items = read(), box = document.getElementById('cart-items');
    if (!box) return;
    if (!items.length) {
      box.innerHTML = '<p class="cart-empty">Your cart is empty.</p>';
    } else {
      box.innerHTML = items.map(function (i) {
        return '<div class="cart-line">' +
          '<img src="' + i.img + '" alt="" class="cart-thumb">' +
          '<div class="cart-info"><h4>' + i.name + '</h4>' +
          '<div class="cart-qty"><button data-dq="' + i.id + '">&minus;</button>' +
          '<span>' + i.qty + '</span>' +
          '<button data-iq="' + i.id + '">+</button>' +
          '<button class="cart-rm" data-rm="' + i.id + '">Remove</button></div></div></div>';
      }).join('');
    }
    var cl = document.getElementById('cart-count-label');
    if (cl) cl.textContent = count() + (count() === 1 ? ' item' : ' items');
    var co = document.getElementById('cart-checkout');
    if (co) co.style.pointerEvents = count() ? 'auto' : 'none', co.style.opacity = count() ? '1' : '.45';
  }

  function openCart() { ensureDrawer(); document.body.classList.add('cart-open'); render(); }
  function closeCart() { document.body.classList.remove('cart-open'); }

  /* ---------- global click handling ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-add-cart]');
    if (t) {
      e.preventDefault();
      add(t.getAttribute('data-id'), t.getAttribute('data-name'), t.getAttribute('data-img'));
      return;
    }
    if (e.target.closest('#cart-btn')) { e.preventDefault(); openCart(); return; }
    var dq = e.target.closest('[data-dq]'); if (dq) { var it = read().filter(function (i) { return i.id === dq.getAttribute('data-dq'); })[0]; if (it) setQty(it.id, it.qty - 1); return; }
    var iq = e.target.closest('[data-iq]'); if (iq) { var it2 = read().filter(function (i) { return i.id === iq.getAttribute('data-iq'); })[0]; if (it2) setQty(it2.id, it2.qty + 1); return; }
    var rm = e.target.closest('[data-rm]'); if (rm) { removeItem(rm.getAttribute('data-rm')); return; }
  });

  /* ---------- checkout page ---------- */
  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'checkout-form') {
      e.preventDefault();
      var items = read();
      if (!items.length) { alert('Your cart is empty.'); return; }
      var orderNo = 'IS' + Date.now().toString().slice(-8);
      var orders = [];
      try { orders = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]'); } catch (err) {}
      orders.push({ order: orderNo, date: new Date().toISOString(), items: items, fields: Object.fromEntries(new FormData(e.target).entries()) });
      try { localStorage.setItem(ORDER_KEY, JSON.stringify(orders)); } catch (err) {}
      clear();
      document.getElementById('checkout-main').innerHTML =
        '<div class="order-done"><div class="order-check">&#10003;</div>' +
        '<h1>Request received</h1>' +
        '<p>Thank you — your order <strong>#' + orderNo + '</strong> has been received.</p>' +
        '<p class="note">Our team will confirm availability and pricing within 1 business day. No payment has been taken.</p>' +
        '<a class="btn btn-primary" href="/">Continue shopping</a></div>';
      window.scrollTo(0, 0);
    }
  });

  document.addEventListener('DOMContentLoaded', function () { updateBadge(); ensureDrawer(); render(); });
  if (document.readyState !== 'loading') { updateBadge(); ensureDrawer(); render(); }

  window.ISCart = { add: add, remove: removeItem, setQty: setQty, clear: clear, count: count };
})();

/* Digital Restaurant Menu - website
 *
 * Two ways to run (the page picks automatically):
 *   LIVE mode : opened through the Java server (http://localhost:8080). Data is stored on the server.
 *   DEMO mode : index.html double-clicked. Data lives in this browser (localStorage), so you can
 *               preview everything. Open a Table page and the Kitchen page in two tabs to see
 *               orders arrive.
 */
(function () {
  'use strict';

  /* ===================== settings you can change ===================== */
  const CURRENCY = '$';
  const TABLE_COUNT = 12;
  /* ==================================================================== */

  const FLOW = ['NEW', 'COOKING', 'READY', 'SERVED'];
  const STATUS_LABEL = { NEW: 'Received', COOKING: 'Cooking', READY: 'Ready to serve', SERVED: 'Served', CANCELLED: 'Cancelled' };
  const DEMO_USERS = { manager: { pass: 'manager123', role: 'manager' }, cook: { pass: 'cook123', role: 'cook' } };
  const SEED = [
    ['m1', 'Crispy Calamari', 'Starters', 8.5, '🦑', 'Lightly fried squid rings with lemon aioli.'],
    ['m2', 'Tomato Bruschetta', 'Starters', 6, '🍅', 'Grilled bread, ripe tomato, basil and olive oil.'],
    ['m3', 'Spicy Chicken Wings', 'Starters', 9, '🍗', 'Six wings tossed in hot honey glaze.'],
    ['m4', 'Grilled Chicken Steak', 'Mains', 15.5, '🍖', 'Herb-marinated chicken, mash and pepper sauce.'],
    ['m5', 'Classic Beef Burger', 'Mains', 13, '🍔', 'Beef patty, cheddar, pickles and fries.'],
    ['m6', 'Margherita Pizza', 'Mains', 12, '🍕', 'Tomato, mozzarella and fresh basil.'],
    ['m7', 'Creamy Chicken Pasta', 'Mains', 13.5, '🍝', 'Penne in garlic cream sauce with grilled chicken.'],
    ['m8', 'Grilled Salmon', 'Mains', 18, '🐟', 'Salmon fillet with lemon butter and vegetables.'],
    ['m9', 'Chocolate Lava Cake', 'Desserts', 7, '🍫', 'Warm chocolate cake with a molten centre.'],
    ['m10', 'New York Cheesecake', 'Desserts', 6.5, '🍰', 'Creamy cheesecake with berry sauce.'],
    ['m11', 'Fresh Lemonade', 'Drinks', 3.5, '🍋', 'Squeezed to order, with mint.'],
    ['m12', 'Iced Coffee', 'Drinks', 4, '☕', 'Cold-brewed coffee over ice.'],
    ['m13', 'Mango Smoothie', 'Drinks', 5, '🥭', 'Ripe mango blended with yoghurt.']
  ].map(a => ({ id: a[0], name: a[1], category: a[2], price: a[3], icon: a[4], description: a[5], available: true }));

  /* ---------------------------- small helpers ---------------------------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => CURRENCY + Number(n).toFixed(2);
  const ago = ts => {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    return Math.floor(m / 60) + ' h ' + (m % 60) + ' min ago';
  };
  function toast(msg, kind, big) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind === 'bad' ? ' bad' : '') + (big ? ' big' : '');
    t.textContent = msg;
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), big ? 7000 : 3800);
  }
  /* Shrinks a chosen picture to max 640 px and converts it to JPEG (small, fast, safe to store). */
  function fileToJpeg(file, maxSide) {
    maxSide = maxSide || 640;
    return new Promise(function (resolve, reject) {
      if (!file || file.type.indexOf('image/') !== 0) return reject(new Error('Please choose an image file (JPG, PNG or WebP).'));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale)), h = Math.max(1, Math.round(img.height * scale));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);   // PNG transparency becomes white
        ctx.drawImage(img, 0, 0, w, h);
        let q = 0.85, out = c.toDataURL('image/jpeg', q);
        while (out.length > 300000 && q > 0.45) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
        if (out.length > 380000) return reject(new Error('This photo is still too big after shrinking. Please choose a smaller picture.'));
        resolve(out);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('That file could not be read as a picture.')); };
      img.src = url;
    });
  }
  let audioCtx = null;
  function beep() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      [880, 1175].forEach((f, i) => {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.frequency.value = f; o.connect(g); g.connect(audioCtx.destination);
        const t0 = audioCtx.currentTime + i * 0.18;
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        o.start(t0); o.stop(t0 + 0.17);
      });
    } catch (e) { /* sound is optional */ }
  }

  /* ===================================================================== */
  /*  DATA LAYER  - same functions for LIVE (Java server) and DEMO mode     */
  /* ===================================================================== */
  const Data = (function () {
    let live = false;
    let session = null;
    let stream = null;
    const listeners = new Set();
    const LS = {
      get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
      set(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)); }
        catch (e) { throw new Error('Browser storage is full. Remove some photos or use smaller pictures (the Java server has no such limit).'); }
      }
    };
    const fire = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });

    async function request(method, url, body) {
      const headers = { 'Content-Type': 'application/json' };
      if (session && session.token) headers.Authorization = 'Bearer ' + session.token;
      const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
      let data = {};
      try { data = await res.json(); } catch (e) { /* empty */ }
      if (!res.ok) {
        if (res.status === 401 && session) { session = null; sessionStorage.removeItem('rm_session'); }
        throw new Error(data.error || 'Request failed (' + res.status + ')');
      }
      return data;
    }

    function openStream() {
      if (!live || !session || stream) return;
      stream = new EventSource('/api/events?token=' + encodeURIComponent(session.token));
      ['order', 'status', 'menu'].forEach(n => stream.addEventListener(n, fire));
    }
    function closeStream() { if (stream) { stream.close(); stream = null; } }

    /* ---- DEMO storage helpers ---- */
    const demoMenu = () => { let m = LS.get('rm_menu', null); if (!m) { m = SEED; LS.set('rm_menu', m); } return m; };
    const demoOrders = () => LS.get('rm_orders', []);

    return {
      get live() { return live; },
      get session() { return session; },
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },

      async init() {
        if (location.protocol.indexOf('http') === 0) {
          try {
            const r = await fetch('/api/ping', { cache: 'no-store' });
            const j = await r.json();
            live = r.ok && j.ok === true;
          } catch (e) { live = false; }
        }
        try { session = JSON.parse(sessionStorage.getItem('rm_session') || 'null'); } catch (e) { session = null; }
        if (live && session) {
          try { await request('GET', '/api/me'); } catch (e) { session = null; sessionStorage.removeItem('rm_session'); }
        }
        openStream();
        // other tabs of the same browser (demo mode) change localStorage -> refresh this tab
        window.addEventListener('storage', e => { if (!live && e.key && e.key.indexOf('rm_') === 0) fire(); });
      },

      async login(username, password) {
        username = (username || '').trim().toLowerCase();
        if (live) {
          const r = await request('POST', '/api/login', { username, password });
          session = { token: r.token, username: r.username, role: r.role };
        } else {
          const u = DEMO_USERS[username];
          if (!u || u.pass !== password) throw new Error('Wrong username or password');
          session = { token: 'demo', username, role: u.role };
        }
        sessionStorage.setItem('rm_session', JSON.stringify(session));
        openStream();
        return session;
      },
      async logout() {
        if (live && session) { try { await request('POST', '/api/logout'); } catch (e) { /* ignore */ } }
        session = null; sessionStorage.removeItem('rm_session'); closeStream();
      },

      async menu() { return live ? request('GET', '/api/menu') : demoMenu(); },

      async saveItem(item) {
        if (live) {
          const r = item.id ? await request('PUT', '/api/menu/' + encodeURIComponent(item.id), item) : await request('POST', '/api/menu', item);
          fire(); return r;
        }
        const m = demoMenu();
        delete item.imageData; delete item.removeImage;   // live-mode helpers, not part of the stored dish
        if (item.id) {
          const i = m.findIndex(x => x.id === item.id);
          if (i < 0) throw new Error('Item not found');
          m[i] = item;
        } else {
          item.id = 'm' + Date.now();
          m.push(item);
        }
        LS.set('rm_menu', m); fire(); return item;
      },
      async deleteItem(id) {
        if (live) { await request('DELETE', '/api/menu/' + encodeURIComponent(id)); fire(); return; }
        LS.set('rm_menu', demoMenu().filter(x => x.id !== id)); fire();
      },

      async placeOrder(table, cart, note) {
        const items = Object.keys(cart).map(id => ({ id, qty: cart[id] }));
        if (live) { const r = await request('POST', '/api/orders', { table, items, note }); fire(); return r; }
        const menu = demoMenu();
        const lines = items.map(x => {
          const it = menu.find(m => m.id === x.id);
          if (!it) throw new Error('An item is no longer on the menu');
          if (!it.available) throw new Error(it.name + ' is sold out');
          return { menuId: it.id, name: it.name, price: it.price, qty: x.qty };
        });
        if (!lines.length) throw new Error('Choose at least one item');
        const id = LS.get('rm_next', 1);
        LS.set('rm_next', id + 1);
        const order = {
          id, table, items: lines, note: (note || '').slice(0, 200), status: 'NEW', createdAt: Date.now(),
          total: Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100
        };
        const all = demoOrders(); all.push(order); LS.set('rm_orders', all); fire();
        return order;
      },
      async orders() { return live ? request('GET', '/api/orders') : demoOrders(); },
      async tableOrders(table) {
        if (live) return request('GET', '/api/orders/table/' + table);
        return demoOrders().filter(o => o.table === table && Date.now() - o.createdAt < 12 * 3600e3);
      },
      async setStatus(id, status) {
        if (live) { await request('PUT', '/api/orders/' + id + '/status', { status }); fire(); return; }
        const all = demoOrders(); const o = all.find(x => x.id === id);
        if (o) { o.status = status; LS.set('rm_orders', all); fire(); }
      },
      resetDemo() { ['rm_menu', 'rm_orders', 'rm_next'].forEach(k => localStorage.removeItem(k)); fire(); }
    };
  })();

  /* ===================================================================== */
  /*  ROUTER + NAV                                                          */
  /* ===================================================================== */
  const app = $('#app');
  let cleanup = null;

  function renderNav(page) {
    const s = Data.session;
    const link = (href, label, key) => '<a href="' + href + '"' + (page === key ? ' class="active"' : '') + '>' + label + '</a>';
    $('#topbar').innerHTML =
      '<a class="brand" href="#/">Table<b>Menu</b></a>' +
      '<nav class="nav" aria-label="Main">' +
      link('#/', 'Home', '') +
      (s ? link('#/kitchen', 'Kitchen', 'kitchen') + link('#/admin', 'Edit menu', 'admin') +
        '<span class="who">' + esc(s.username) + ' (' + esc(s.role) + ')</span><button class="link" id="logout">Log out</button>'
        : link('#/login', 'Staff login', 'login')) +
      '</nav>' +
      '<span class="mode ' + (Data.live ? 'live' : 'demo') + '" title="' +
      (Data.live ? 'Connected to the Java server' : 'Preview mode: data is saved in this browser only') + '">' +
      (Data.live ? 'Live server' : 'Preview mode') + '</span>';
    const lo = $('#logout');
    if (lo) lo.onclick = async () => { await Data.logout(); location.hash = '#/'; route(); };
  }

  function route() {
    if (cleanup) { cleanup(); cleanup = null; }
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    const page = parts[0] || '';
    renderNav(page);
    window.scrollTo(0, 0);
    if (page === 'table') return viewCustomer(parseInt(parts[1], 10));
    if (page === 'login') return viewLogin();
    if (page === 'kitchen') return needStaff() && viewKitchen();
    if (page === 'admin') return needStaff() && viewAdmin();
    return viewHome();
  }
  function needStaff() {
    if (Data.session) return true;
    toast('Please log in as Manager or Cook first.', 'bad');
    location.hash = '#/login';
    return false;
  }

  /* ===================================================================== */
  /*  HOME                                                                  */
  /* ===================================================================== */
  function viewHome() {
    let tables = '';
    for (let i = 1; i <= TABLE_COUNT; i++) {
      tables += '<a class="table-btn" href="#/table/' + i + '"><span class="num">' + i + '</span><span class="lbl">Table ' + i + '</span></a>';
    }
    app.innerHTML =
      '<section class="hero"><div class="menu-doodle" aria-hidden="true">🍝<br>🍋</div>' +
      '<h1>Pick a table, order from your seat.</h1>' +
      '<p>Every table has its own digital menu. Choose your dishes, send the order, and the kitchen sees your table number straight away.</p>' +
      '<div class="cta"><a class="btn primary" href="#/table/5">Try Table 5</a><a class="btn" href="#/login">Staff login</a></div></section>' +

      (Data.live ? '' :
        '<div class="notice"><b>Live demo.</b> Everything you do here is saved only in your own browser. ' +
        'To try the kitchen alert: open <b>Table 5</b> in this tab and send an order, then open this page again in a second tab and log in as <code>cook</code> / <code>cook123</code> → Kitchen. ' +
        'The Java server (see the README) gives the real multi-device version.</div>') +

      '<h2 class="section-title">Choose your table</h2><p class="section-sub">In the restaurant, each table’s tablet or QR code opens its own page.</p>' +
      '<div class="tables">' + tables + '</div>' +

      '<h2 class="section-title">How it works</h2>' +
      '<div class="howto">' +
      '<div><h3>Customer</h3><p>Browse the menu by category, add dishes, leave a note (for example “no onions”) and send the order.</p></div>' +
      '<div><h3>Cook</h3><p>A new order pops up on the kitchen screen with a sound and the table number. Move it from Received to Cooking to Ready.</p></div>' +
      '<div><h3>Manager or Cook</h3><p>After logging in, add, edit, hide or remove dishes and prices. Customers never see these controls.</p></div>' +
      '</div>';
  }

  /* ===================================================================== */
  /*  LOGIN                                                                 */
  /* ===================================================================== */
  function viewLogin() {
    if (Data.session) { location.hash = Data.session.role === 'cook' ? '#/kitchen' : '#/admin'; return; }
    app.innerHTML =
      '<div class="login-wrap"><div class="panel"><h1>Staff login</h1>' +
      '<p class="section-sub">Managers and cooks can change the menu. Cooks also run the kitchen screen.</p>' +
      '<div id="err"></div>' +
      '<form id="f"><label class="field">Username<input name="u" autocomplete="username" required autofocus></label>' +
      '<label class="field">Password<input name="p" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn primary block" type="submit">Log in</button></form>' +
      '<div class="notice">Demo accounts: <code>manager</code> / <code>manager123</code> &nbsp; <code>cook</code> / <code>cook123</code><br>Change these before using the system in a real restaurant.</div>' +
      '</div></div>';
    $('#f').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      try {
        const s = await Data.login(f.u.value, f.p.value);
        location.hash = s.role === 'cook' ? '#/kitchen' : '#/admin';
      } catch (err) {
        $('#err').innerHTML = '<div class="error">' + esc(err.message) + '</div>';
      }
    };
  }

  /* ===================================================================== */
  /*  CUSTOMER MENU (one per table)                                         */
  /* ===================================================================== */
  async function viewCustomer(table) {
    if (!(table >= 1 && table <= TABLE_COUNT)) { location.hash = '#/'; return; }
    let menu = [];
    const cart = {};
    let cat = 'All', q = '';
    let alive = true;

    app.innerHTML =
      '<div class="table-head"><div><div class="tnum">Table ' + table + '</div><p>Choose what you’d like. We’ll start cooking as soon as you send the order.</p></div>' +
      '<a class="btn ghost" style="color:#eef2ea;border-color:rgba(255,255,255,.3)" href="#/">Change table</a></div>' +
      '<div class="toolbar"><div class="chips" id="chips" role="tablist"></div>' +
      '<input class="search" id="q" type="search" placeholder="Search the menu" aria-label="Search the menu"></div>' +
      '<div class="shop"><div class="grid" id="grid"></div>' +
      '<aside class="cart" id="cartbox"><h2>Your order</h2><div id="lines"></div>' +
      '<label class="field" style="margin-top:12px">Note for the kitchen (optional)<textarea id="note" maxlength="200" placeholder="e.g. no onions, extra spicy"></textarea></label>' +
      '<div class="cart-total"><span>Total</span><span id="total"></span></div>' +
      '<button class="btn primary block" id="send" disabled>Send order to kitchen</button></aside></div>' +
      '<section class="tracker"><h2 class="section-title" style="margin-top:8px">Your orders at this table</h2><div id="track"><p class="empty">No orders yet.</p></div></section>' +
      '<button class="cartbar" id="cartbar"></button>';

    async function loadMenu() {
      menu = await Data.menu();
      Object.keys(cart).forEach(id => { const it = menu.find(m => m.id === id); if (!it || !it.available) delete cart[id]; });
      renderChips(); renderGrid(); renderCart();
    }
    function renderChips() {
      const cats = ['All'].concat(menu.map(m => m.category).filter((c, i, a) => a.indexOf(c) === i));
      if (cats.indexOf(cat) < 0) cat = 'All';
      $('#chips').innerHTML = cats.map(c => '<button class="chip' + (c === cat ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>').join('');
    }
    function renderGrid() {
      const list = menu.filter(m => (cat === 'All' || m.category === cat) &&
        (!q || (m.name + ' ' + m.description).toLowerCase().indexOf(q) >= 0));
      $('#grid').innerHTML = list.length ? list.map(m => {
        const n = cart[m.id] || 0;
        const ctl = !m.available ? '<span class="badge">Sold out</span>' :
          n ? '<div class="qty"><button data-act="dec" data-id="' + esc(m.id) + '" aria-label="Remove one">−</button><span>' + n + '</span><button data-act="inc" data-id="' + esc(m.id) + '" aria-label="Add one">+</button></div>'
            : '<button class="btn small" data-act="inc" data-id="' + esc(m.id) + '">Add</button>';
        const photo = m.image ? '<div class="photo"><img src="' + esc(m.image) + '" alt="' + esc(m.name) + '" loading="lazy"></div>' : '';
        const head = m.image ? '<div class="top"><div><h3>' + esc(m.name) + '</h3></div></div>'
          : '<div class="top"><div class="icon" aria-hidden="true">' + esc(m.icon) + '</div><div><h3>' + esc(m.name) + '</h3></div></div>';
        return '<article class="dish' + (m.available ? '' : ' sold') + '">' + photo + head + '<p class="desc">' + esc(m.description) + '</p>' +
          '<div class="foot"><span class="price">' + money(m.price) + '</span>' + ctl + '</div></article>';
      }).join('') : '<p class="empty">Nothing matches your search.</p>';
    }
    function renderCart() {
      const ids = Object.keys(cart);
      let total = 0, count = 0;
      $('#lines').innerHTML = ids.length ? ids.map(id => {
        const it = menu.find(m => m.id === id); const n = cart[id];
        total += it.price * n; count += n;
        return '<div class="cart-line"><div>' + esc(it.name) + '<small>' + n + ' × ' + money(it.price) + '</small></div><b>' + money(it.price * n) + '</b></div>';
      }).join('') : '<p class="empty">Your order is empty. Add dishes from the menu.</p>';
      $('#total').textContent = money(total);
      $('#send').disabled = !ids.length;
      const bar = $('#cartbar');
      bar.className = 'cartbar' + (ids.length ? ' show' : '');
      bar.innerHTML = '<span>' + count + ' item' + (count === 1 ? '' : 's') + '</span><span>View order · ' + money(total) + '</span>';
    }
    function renderTrack(orders) {
      const list = orders.slice().sort((a, b) => b.id - a.id);
      if (!list.length) { $('#track').innerHTML = '<p class="empty">No orders yet.</p>'; return; }
      $('#track').innerHTML = list.map(o => {
        const idx = FLOW.indexOf(o.status);
        const steps = o.status === 'CANCELLED' ? '<p class="empty">This order was cancelled. Please ask your server.</p>' :
          '<div class="steps">' + FLOW.map((s, i) => '<div class="' + (i < idx ? 'done' : i === idx ? 'now' : '') + '">' + STATUS_LABEL[s] + '</div>').join('') + '</div>';
        return '<div class="track-card"><header><b>Order #' + o.id + '</b><span class="when">' + ago(o.createdAt) + ' · ' + money(o.total) + '</span></header>' +
          '<div>' + o.items.map(l => l.qty + '× ' + esc(l.name)).join(', ') + '</div>' + steps + '</div>';
      }).join('');
    }
    async function refreshTrack() { try { renderTrack(await Data.tableOrders(table)); } catch (e) { /* offline */ } }

    $('#chips').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { cat = b.dataset.cat; renderChips(); renderGrid(); } };
    $('#q').oninput = e => { q = e.target.value.trim().toLowerCase(); renderGrid(); };
    $('#grid').onclick = e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const id = b.dataset.id;
      if (b.dataset.act === 'inc') cart[id] = Math.min(20, (cart[id] || 0) + 1);
      else { cart[id] = (cart[id] || 1) - 1; if (cart[id] <= 0) delete cart[id]; }
      renderGrid(); renderCart();
    };
    $('#cartbar').onclick = () => $('#cartbox').scrollIntoView({ behavior: 'smooth' });
    $('#send').onclick = async () => {
      const btn = $('#send'); btn.disabled = true; btn.textContent = 'Sending…';
      try {
        const o = await Data.placeOrder(table, cart, $('#note').value);
        Object.keys(cart).forEach(k => delete cart[k]);
        $('#note').value = '';
        toast('Order #' + o.id + ' sent to the kitchen for Table ' + table + '.');
        renderGrid(); renderCart(); refreshTrack();
        $('#track').scrollIntoView({ behavior: 'smooth' });
      } catch (err) { toast(err.message, 'bad'); }
      btn.textContent = 'Send order to kitchen'; renderCart();
    };

    const off = Data.onChange(() => { if (alive) { loadMenu(); refreshTrack(); } });
    const timer = setInterval(refreshTrack, 3000);
    cleanup = () => { alive = false; off(); clearInterval(timer); };
    try { await loadMenu(); await refreshTrack(); } catch (e) { toast('Could not load the menu: ' + e.message, 'bad'); }
  }

  /* ===================================================================== */
  /*  KITCHEN SCREEN (cook)                                                 */
  /* ===================================================================== */
  async function viewKitchen() {
    let known = null;          // ids of orders we have already seen
    let fresh = new Set();     // ids that arrived while this page was open
    let sound = true;
    let alive = true;
    const baseTitle = document.title;

    app.innerHTML =
      '<div class="page-head"><div><h1>Kitchen</h1><p class="section-sub" style="margin:0"><span class="live-dot"></span>Live — new orders appear here with the table number.</p></div>' +
      '<div style="display:flex;gap:8px"><button class="btn ghost" id="snd">🔔 Sound on</button></div></div>' +
      '<div class="board"><section class="col"><h2>New <span class="count" id="c1">0</span></h2><div id="b1"></div></section>' +
      '<section class="col"><h2>Cooking <span class="count" id="c2">0</span></h2><div id="b2"></div></section>' +
      '<section class="col"><h2>Ready to serve <span class="count" id="c3">0</span></h2><div id="b3"></div></section></div>';

    function ticket(o) {
      const next = { NEW: 'Start cooking', COOKING: 'Mark ready', READY: 'Served' }[o.status];
      return '<div class="ticket ' + o.status.toLowerCase() + (fresh.has(o.id) ? ' fresh' : '') + '">' +
        '<header><span class="tno">Table ' + o.table + '</span><span class="when">#' + o.id + ' · ' + ago(o.createdAt) + '</span></header>' +
        '<ul>' + o.items.map(l => '<li><b>' + l.qty + '×</b> ' + esc(l.name) + '</li>').join('') + '</ul>' +
        (o.note ? '<div class="note">📝 ' + esc(o.note) + '</div>' : '') +
        '<div class="actions"><button class="btn small primary" data-act="next" data-id="' + o.id + '">' + next + '</button>' +
        (o.status === 'NEW' ? '<button class="btn small ghost" data-act="cancel" data-id="' + o.id + '">Cancel</button>' : '') + '</div></div>';
    }
    async function load() {
      let all;
      try { all = await Data.orders(); } catch (e) { toast(e.message, 'bad'); return; }
      if (!alive) return;
      if (known) {
        all.filter(o => !known.has(o.id) && o.status === 'NEW').forEach(o => {
          fresh.add(o.id);
          toast('🔔 New order — Table ' + o.table, null, true);
          if (sound) beep();
        });
      }
      known = new Set(all.map(o => o.id));
      const by = s => all.filter(o => o.status === s).sort((a, b) => a.createdAt - b.createdAt);
      ['NEW', 'COOKING', 'READY'].forEach((s, i) => {
        const list = by(s);
        $('#b' + (i + 1)).innerHTML = list.length ? list.map(ticket).join('') : '<p class="empty">Nothing here.</p>';
        $('#c' + (i + 1)).textContent = list.length;
      });
      const n = by('NEW').length;
      document.title = (n ? '(' + n + ') ' : '') + baseTitle;
    }
    app.onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b || !$('.board')) return;
      const id = parseInt(b.dataset.id, 10);
      const all = await Data.orders(); const o = all.find(x => x.id === id); if (!o) return;
      const to = b.dataset.act === 'cancel' ? 'CANCELLED' : FLOW[FLOW.indexOf(o.status) + 1];
      try { await Data.setStatus(id, to); fresh.delete(id); } catch (err) { toast(err.message, 'bad'); }
    };
    $('#snd').onclick = () => {
      sound = !sound; $('#snd').textContent = sound ? '🔔 Sound on' : '🔕 Sound off';
      if (sound) beep(); // also lets the browser allow sound
    };

    const off = Data.onChange(load);
    const timer = setInterval(load, 5000);
    cleanup = () => { alive = false; off(); clearInterval(timer); app.onclick = null; document.title = baseTitle; };
    await load();
  }

  /* ===================================================================== */
  /*  MENU EDITOR (manager + cook)                                          */
  /* ===================================================================== */
  async function viewAdmin() {
    let alive = true;
    const isManager = Data.session.role === 'manager';
    app.innerHTML =
      '<div class="page-head"><h1>Edit menu</h1><div style="display:flex;gap:8px;flex-wrap:wrap">' +
      (isManager && !Data.live ? '<button class="btn ghost" id="reset">Reset demo data</button>' : '') +
      '<button class="btn primary" id="add">+ Add dish</button></div></div>' +
      (isManager ? '<div class="stats" id="stats"></div>' : '') +
      '<div class="table-wrap"><table class="items"><thead><tr><th>Dish</th><th>Category</th><th>Price</th><th>On menu</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>';

    let menu = [];
    async function load() {
      menu = await Data.menu();
      $('#rows').innerHTML = menu.length ? menu.map(m =>
        '<tr><td><div class="dishcell">' +
        (m.image ? '<img class="thumb" src="' + esc(m.image) + '" alt="">' : '<span class="thumb ph" aria-hidden="true">' + esc(m.icon) + '</span>') +
        '<div><span class="name">' + esc(m.name) + '</span><br><small style="color:var(--muted)">' + esc(m.description) + '</small></div></div></td>' +
        '<td>' + esc(m.category) + '</td><td>' + money(m.price) + '</td>' +
        '<td><button class="switch' + (m.available ? ' on' : '') + '" data-act="toggle" data-id="' + esc(m.id) + '" role="switch" aria-checked="' + m.available + '"><i></i>' + (m.available ? 'Available' : 'Sold out') + '</button></td>' +
        '<td><div class="actions"><button class="btn small ghost" data-act="edit" data-id="' + esc(m.id) + '">Edit</button>' +
        '<button class="btn small danger" data-act="del" data-id="' + esc(m.id) + '">Delete</button></div></td></tr>'
      ).join('') : '<tr><td colspan="5" class="empty" style="padding:20px">The menu is empty. Add your first dish.</td></tr>';
      if (isManager) {
        const orders = await Data.orders();
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const t = orders.filter(o => o.createdAt >= today.getTime() && o.status !== 'CANCELLED');
        $('#stats').innerHTML =
          '<div class="stat"><b>' + t.length + '</b><span>Orders today</span></div>' +
          '<div class="stat"><b>' + money(t.reduce((s, o) => s + o.total, 0)) + '</b><span>Sales today</span></div>' +
          '<div class="stat"><b>' + orders.filter(o => o.status === 'NEW' || o.status === 'COOKING').length + '</b><span>Waiting in kitchen</span></div>' +
          '<div class="stat"><b>' + menu.filter(m => m.available).length + ' / ' + menu.length + '</b><span>Dishes available</span></div>';
      }
    }

    function openForm(item) {
      const it = item || { name: '', category: '', price: '', icon: '🍽️', description: '', available: true };
      const cats = menu.map(m => m.category).filter((c, i, a) => a.indexOf(c) === i);
      const o = document.createElement('div');
      o.className = 'overlay';
      o.innerHTML = '<form class="modal" role="dialog" aria-modal="true" aria-label="Dish details"><h2>' + (item ? 'Edit dish' : 'Add dish') + '</h2>' +
        '<div id="ferr"></div>' +
        '<label class="field">Name<input name="name" maxlength="60" required value="' + esc(it.name) + '"></label>' +
        '<div class="row2"><label class="field">Category<input name="category" list="cats" maxlength="30" required value="' + esc(it.category) + '"></label>' +
        '<label class="field">Price (' + esc(CURRENCY) + ')<input name="price" type="number" min="0" step="0.01" required value="' + esc(it.price) + '"></label></div>' +
        '<datalist id="cats">' + cats.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist>' +
        '<div class="field-block"><span class="field-label">Photo</span><div class="photo-box"><div class="photo-preview" id="pprev"></div>' +
        '<div class="photo-btns"><label class="btn small ghost" for="pfile">Choose photo</label>' +
        '<input id="pfile" class="sr-only" type="file" accept="image/*">' +
        '<button type="button" class="btn small ghost" id="prem">Remove photo</button></div></div>' +
        '<small class="hint">JPG, PNG or WebP. The picture is resized automatically.</small></div>' +
        '<label class="field">Icon (emoji, shown when there is no photo)<input name="icon" maxlength="8" value="' + esc(it.icon) + '"></label>' +
        '<label class="field">Description<textarea name="description" maxlength="200">' + esc(it.description) + '</textarea></label>' +
        '<label class="check"><input type="checkbox" name="available"' + (it.available ? ' checked' : '') + '> Available to order</label>' +
        '<div class="actions"><button type="button" class="btn ghost" id="cancel">Cancel</button><button class="btn primary" type="submit">Save dish</button></div></form>';
      document.body.appendChild(o);
      const close = () => o.remove();
      $('#cancel', o).onclick = close;
      o.onclick = e => { if (e.target === o) close(); };
      $('input[name=name]', o).focus();

      // ---- photo picker ----
      const oldImage = it.image || '';
      let newImage = '';      // JPEG data URL of a freshly chosen photo
      let removeImage = false;
      const showPreview = () => {
        const src = newImage || (removeImage ? '' : oldImage);
        $('#pprev', o).innerHTML = src ? '<img src="' + esc(src) + '" alt="Photo preview">' : '<span>No photo yet. The emoji icon is shown instead.</span>';
        $('#prem', o).hidden = !src;
      };
      $('#pfile', o).onchange = async e => {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
          newImage = await fileToJpeg(file);
          removeImage = false;
          $('#ferr', o).innerHTML = '';
          showPreview();
        } catch (err) { $('#ferr', o).innerHTML = '<div class="error">' + esc(err.message) + '</div>'; }
      };
      $('#prem', o).onclick = () => { newImage = ''; removeImage = !!oldImage; showPreview(); };
      showPreview();

      $('form', o).onsubmit = async e => {
        e.preventDefault();
        const f = e.target;
        const data = {
          id: item ? item.id : undefined, name: f.name.value.trim(), category: f.category.value.trim(),
          price: parseFloat(f.price.value), icon: f.icon.value.trim() || '🍽️',
          description: f.description.value.trim(), available: f.available.checked,
          image: newImage || (removeImage ? '' : oldImage),            // used in Preview mode
          imageData: newImage || undefined,                           // used by the Java server
          removeImage: removeImage && !newImage
        };
        try { await Data.saveItem(data); close(); toast('Saved “' + data.name + '”.'); }
        catch (err) { $('#ferr', o).innerHTML = '<div class="error">' + esc(err.message) + '</div>'; }
      };
    }

    $('#add').onclick = () => openForm(null);
    const reset = $('#reset');
    if (reset) reset.onclick = () => { if (confirm('Reset the menu and delete all demo orders?')) { Data.resetDemo(); toast('Demo data reset.'); } };
    $('#rows').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const m = menu.find(x => x.id === b.dataset.id); if (!m) return;
      try {
        if (b.dataset.act === 'edit') openForm(m);
        else if (b.dataset.act === 'toggle') await Data.saveItem(Object.assign({}, m, { available: !m.available }));
        else if (b.dataset.act === 'del' && confirm('Delete “' + m.name + '” from the menu?')) { await Data.deleteItem(m.id); toast('Deleted “' + m.name + '”.'); }
      } catch (err) { toast(err.message, 'bad'); }
    };

    const off = Data.onChange(() => { if (alive) load(); });
    cleanup = () => { alive = false; off(); };
    await load();
  }

  /* ===================================================================== */
  /*  START                                                                 */
  /* ===================================================================== */
  window.addEventListener('hashchange', route);
  Data.init().then(route).catch(err => { app.textContent = 'Could not start: ' + err.message; });
})();

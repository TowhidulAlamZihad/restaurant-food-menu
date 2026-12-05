/* Table Menu - digital restaurant menu website
 *
 * The page picks its data source automatically:
 *   1. Java server  : opened through the Java program (http://localhost:8080)
 *   2. Firebase     : js/config.js has apiKey + databaseURL  -> orders are shared between ALL devices
 *   3. This browser : no database configured (testing on one device only)
 */
(function () {
  'use strict';

  /* ------------------------------ settings ------------------------------ */
  const CFG = window.RESTAURANT_CONFIG || {};
  const FB = CFG.firebase || {};
  const NAME = CFG.name || 'Table Menu';
  const CURRENCY = CFG.currency || '$';
  const TABLE_COUNT = CFG.tables || 12;

  const FLOW = ['NEW', 'COOKING', 'READY', 'SERVED'];
  const STATUS_LABEL = { NEW: 'Received', COOKING: 'Cooking', READY: 'Ready to serve', SERVED: 'Served', CANCELLED: 'Cancelled' };
  const LOCAL_USERS = { manager: { pass: 'manager123', role: 'manager' }, cook: { pass: 'cook123', role: 'cook' } };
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
  ].map((a, i) => ({ id: a[0], name: a[1], category: a[2], price: a[3], icon: a[4], description: a[5], image: '', available: true, sort: i + 1 }));

  /* ---------------------------- small helpers ---------------------------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => CURRENCY + Number(n).toFixed(2);
  const shortId = id => (typeof id === 'number' ? String(id) : String(id).slice(-4).toUpperCase());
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
  /* Shrinks a chosen picture to max 560 px and converts it to JPEG (small, fast, safe to store). */
  function fileToJpeg(file, maxSide) {
    maxSide = maxSide || 560;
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
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        let q = 0.85, out = c.toDataURL('image/jpeg', q);
        while (out.length > 150000 && q > 0.45) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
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
  /*  DATA LAYER: Java server, Firebase (shared online) or this browser     */
  /* ===================================================================== */
  const Data = (function () {
    let mode = 'local';
    let session = null;
    let stream = null, streamTimer = null;
    const listeners = new Set();
    const fire = () => listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } });
    const saveSession = () => { if (session) sessionStorage.setItem('rm_session', JSON.stringify(session)); else sessionStorage.removeItem('rm_session'); };
    const sortMenu = list => list.slice().sort((a, b) => (a.sort || 0) - (b.sort || 0));
    const LS = {
      get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
      set(k, v) {
        try { localStorage.setItem(k, JSON.stringify(v)); }
        catch (e) { throw new Error('Browser storage is full. Remove some photos or use smaller pictures.'); }
      }
    };
    function closeStream() { clearTimeout(streamTimer); if (stream) { stream.close(); stream = null; } }

    /* ---------------------------- 1. Java server ---------------------------- */
    const java = {
      async request(method, url, body) {
        const headers = { 'Content-Type': 'application/json' };
        if (session && session.token) headers.Authorization = 'Bearer ' + session.token;
        const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
        let data = {};
        try { data = await res.json(); } catch (e) { /* empty */ }
        if (!res.ok) {
          if (res.status === 401 && session) { session = null; saveSession(); }
          throw new Error(data.error || 'Request failed (' + res.status + ')');
        }
        return data;
      },
      async login(u, p) { const r = await this.request('POST', '/api/login', { username: u, password: p }); return { token: r.token, username: r.username, role: r.role }; },
      async logout() { try { await this.request('POST', '/api/logout'); } catch (e) { /* ignore */ } },
      validate() { return this.request('GET', '/api/me'); },
      menu() { return this.request('GET', '/api/menu'); },
      saveItem(item) { return item.id ? this.request('PUT', '/api/menu/' + encodeURIComponent(item.id), item) : this.request('POST', '/api/menu', item); },
      deleteItem(id) { return this.request('DELETE', '/api/menu/' + encodeURIComponent(id)); },
      placeOrder(table, cart, note) { return this.request('POST', '/api/orders', { table, items: Object.keys(cart).map(id => ({ id, qty: cart[id] })), note }); },
      orders() { return this.request('GET', '/api/orders'); },
      tableOrders(t) { return this.request('GET', '/api/orders/table/' + t); },
      setStatus(id, s) { return this.request('PUT', '/api/orders/' + id + '/status', { status: s }); },
      openStream() {
        if (stream || !session) return;
        stream = new EventSource('/api/events?token=' + encodeURIComponent(session.token));
        ['order', 'status', 'menu'].forEach(n => stream.addEventListener(n, fire));
      }
    };

    /* ------------------- 2. Firebase Realtime Database (REST) ------------------- */
    const DB = String(FB.databaseURL || '').replace(/\/+$/, '');
    const KEY = encodeURIComponent(FB.apiKey || '');

    async function fbToken() {
      if (!session || !session.idToken) return null;
      if (Date.now() > session.expiresAt - 60000) {
        const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + KEY, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken)
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { session = null; saveSession(); throw new Error('Your login expired. Please log in again.'); }
        session.idToken = j.id_token; session.refreshToken = j.refresh_token;
        session.expiresAt = Date.now() + Number(j.expires_in) * 1000;
        saveSession();
      }
      return session.idToken;
    }
    async function fbCall(method, path, body, query, authed) {
      const params = [];
      if (authed !== false) { const t = await fbToken(); if (t) params.push('auth=' + encodeURIComponent(t)); }
      if (query) params.push(query);
      const url = DB + '/' + path + '.json' + (params.length ? '?' + params.join('&') : '');
      const res = await fetch(url, {
        method, cache: 'no-store',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) throw new Error(session ? 'Not allowed. Please log in again.' : 'The database refused this request. Check the database rules (see the README).');
        throw new Error((data && data.error) || 'Database error (' + res.status + ')');
      }
      return data;
    }
    const fbOrder = (id, o) => o ? {
      id, table: o.table, items: Array.isArray(o.items) ? o.items : Object.keys(o.items || {}).map(k => o.items[k]),
      note: o.note || '', status: o.status || 'NEW', total: o.total || 0, createdAt: o.createdAt || Date.now()
    } : null;

    const firebase = {
      async login(username, password) {
        const email = username.indexOf('@') >= 0 ? username : username + '@restaurant.local';
        const res = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + KEY, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, returnSecureToken: true })
        });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) {
          const m = (j.error && j.error.message) || '';
          if (/INVALID_LOGIN|EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_EMAIL|MISSING_PASSWORD|MISSING_EMAIL/.test(m)) throw new Error('Wrong username or password');
          if (/TOO_MANY/.test(m)) throw new Error('Too many attempts. Please try again later.');
          if (/API_KEY/.test(m)) throw new Error('The Firebase API key in js/config.js is not valid.');
          if (/OPERATION_NOT_ALLOWED/.test(m)) throw new Error('Email/Password sign-in is not switched on in Firebase.');
          throw new Error('Login failed' + (m ? ' (' + m + ')' : ''));
        }
        const uname = username.split('@')[0].toLowerCase();
        return { username: uname, role: uname === 'manager' ? 'manager' : 'cook', idToken: j.idToken, refreshToken: j.refreshToken, expiresAt: Date.now() + Number(j.expiresIn) * 1000 };
      },
      async menu() {
        const d = await fbCall('GET', 'menu', undefined, null, false);
        return sortMenu(Object.keys(d || {}).map(id => Object.assign({ description: '', icon: '🍽️', image: '', available: true }, d[id], { id })));
      },
      async saveItem(item) {
        const id = item.id || 'm' + Date.now();
        const body = {
          name: item.name, category: item.category, price: item.price, icon: item.icon || '🍽️',
          description: item.description || '', available: item.available !== false, image: item.image || '', sort: item.sort || Date.now()
        };
        await fbCall('PUT', 'menu/' + encodeURIComponent(id), body);
        return Object.assign({ id }, body);
      },
      async deleteItem(id) { await fbCall('DELETE', 'menu/' + encodeURIComponent(id)); },
      async seedMenu() {
        const o = {};
        SEED.forEach(it => { o[it.id] = { name: it.name, category: it.category, price: it.price, icon: it.icon, description: it.description, available: true, image: '', sort: it.sort }; });
        await fbCall('PUT', 'menu', o);
      },
      async placeOrder(table, cart, note) {
        const menu = await this.menu();
        const lines = Object.keys(cart).map(id => {
          const it = menu.find(m => m.id === id);
          if (!it) throw new Error('An item is no longer on the menu');
          if (!it.available) throw new Error(it.name + ' is sold out');
          return { menuId: it.id, name: it.name, price: it.price, qty: cart[id] };
        });
        if (!lines.length) throw new Error('Choose at least one item');
        const total = Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100;
        const clean = (note || '').slice(0, 200);
        const r = await fbCall('POST', 'orders', { table, items: lines, note: clean, status: 'NEW', total, createdAt: { '.sv': 'timestamp' } });
        const mine = LS.get('rm_my_' + table, []); mine.push(r.name); LS.set('rm_my_' + table, mine.slice(-8));
        return { id: r.name, table, items: lines, note: clean, status: 'NEW', total, createdAt: Date.now() };
      },
      async orders() {
        const since = Date.now() - 24 * 3600e3;
        const d = await fbCall('GET', 'orders', undefined, 'orderBy=' + encodeURIComponent('"createdAt"') + '&startAt=' + since);
        return Object.keys(d || {}).map(id => fbOrder(id, d[id])).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
      },
      async tableOrders(table) {
        const ids = LS.get('rm_my_' + table, []);
        const list = await Promise.all(ids.map(id => fbCall('GET', 'orders/' + encodeURIComponent(id), undefined, null, false).then(o => fbOrder(id, o)).catch(() => null)));
        return list.filter(o => o && Date.now() - o.createdAt < 12 * 3600e3);
      },
      async setStatus(id, status) { await fbCall('PATCH', 'orders/' + encodeURIComponent(id), { status }); },
      async openStream() {
        if (stream || !session) return;
        let t;
        try { t = await fbToken(); } catch (e) { return; }
        if (!t || stream) return;
        const reopen = () => { closeStream(); streamTimer = setTimeout(() => firebase.openStream(), 3000); };
        stream = new EventSource(DB + '/orders.json?auth=' + encodeURIComponent(t));
        stream.addEventListener('put', fire);
        stream.addEventListener('patch', fire);
        stream.addEventListener('auth_revoked', reopen);
        stream.onerror = reopen;
      }
    };

    /* ------------------------ 3. this browser only ------------------------ */
    const localMenu = () => { let m = LS.get('rm_menu', null); if (!m) { m = SEED; LS.set('rm_menu', m); } return m; };
    const localOrders = () => LS.get('rm_orders', []);
    const local = {
      async login(u, p) {
        const x = LOCAL_USERS[u];
        if (!x || x.pass !== p) throw new Error('Wrong username or password');
        return { token: 'local', username: u, role: x.role };
      },
      async menu() { return sortMenu(localMenu()); },
      async saveItem(item) {
        const m = localMenu();
        delete item.imageData; delete item.removeImage;
        if (item.id) {
          const i = m.findIndex(x => x.id === item.id);
          if (i < 0) throw new Error('Item not found');
          m[i] = item;
        } else { item.id = 'm' + Date.now(); item.sort = Date.now(); m.push(item); }
        LS.set('rm_menu', m); return item;
      },
      async deleteItem(id) { LS.set('rm_menu', localMenu().filter(x => x.id !== id)); },
      async placeOrder(table, cart, note) {
        const menu = localMenu();
        const lines = Object.keys(cart).map(id => {
          const it = menu.find(m => m.id === id);
          if (!it) throw new Error('An item is no longer on the menu');
          if (!it.available) throw new Error(it.name + ' is sold out');
          return { menuId: it.id, name: it.name, price: it.price, qty: cart[id] };
        });
        if (!lines.length) throw new Error('Choose at least one item');
        const id = LS.get('rm_next', 1); LS.set('rm_next', id + 1);
        const order = { id, table, items: lines, note: (note || '').slice(0, 200), status: 'NEW', createdAt: Date.now(),
          total: Math.round(lines.reduce((s, l) => s + l.price * l.qty, 0) * 100) / 100 };
        const all = localOrders(); all.push(order); LS.set('rm_orders', all);
        return order;
      },
      async orders() { return localOrders(); },
      async tableOrders(t) { return localOrders().filter(o => o.table === t && Date.now() - o.createdAt < 12 * 3600e3); },
      async setStatus(id, status) { const all = localOrders(); const o = all.find(x => x.id === id); if (o) { o.status = status; LS.set('rm_orders', all); } }
    };

    const BACKENDS = { java, firebase, local };
    const be = () => BACKENDS[mode];

    return {
      get mode() { return mode; },
      get session() { return session; },
      onChange(f) { listeners.add(f); return () => listeners.delete(f); },

      async init() {
        mode = 'local';
        if (location.protocol.indexOf('http') === 0) {
          try {
            const r = await fetch('/api/ping', { cache: 'no-store' });
            const j = await r.json();
            if (r.ok && j.ok === true) mode = 'java';
          } catch (e) { /* not the Java server */ }
        }
        if (mode === 'local' && FB.apiKey && FB.databaseURL) mode = 'firebase';
        try { session = JSON.parse(sessionStorage.getItem('rm_session') || 'null'); } catch (e) { session = null; }
        if (session && session.mode !== mode) session = null;
        if (mode === 'java' && session) { try { await java.validate(); } catch (e) { session = null; saveSession(); } }
        if (session && be().openStream) be().openStream();
        window.addEventListener('storage', e => { if (mode === 'local' && e.key && e.key.indexOf('rm_') === 0) fire(); });
      },
      async login(username, password) {
        const s = await be().login((username || '').trim().toLowerCase(), password);
        s.mode = mode; session = s; saveSession();
        if (be().openStream) be().openStream();
        return session;
      },
      async logout() {
        if (be().logout) await be().logout();
        session = null; saveSession(); closeStream();
      },
      menu: () => be().menu(),
      saveItem: async item => { const r = await be().saveItem(item); fire(); return r; },
      deleteItem: async id => { await be().deleteItem(id); fire(); },
      placeOrder: async (t, c, n) => { const r = await be().placeOrder(t, c, n); fire(); return r; },
      orders: () => be().orders(),
      tableOrders: t => be().tableOrders(t),
      setStatus: async (id, s) => { await be().setStatus(id, s); fire(); },
      canSeed: () => mode === 'firebase',
      seedMenu: async () => { await be().seedMenu(); fire(); },
      resetLocal() { ['rm_menu', 'rm_orders', 'rm_next'].forEach(k => localStorage.removeItem(k)); fire(); }
    };
  })();

  /* ===================================================================== */
  /*  PICTURES: restaurant tables and plate (inline SVG)                    */
  /* ===================================================================== */
  const shapeFor = n => ['round', 'square', 'long'][(n - 1) % 3];
  function tableSvg(n, chair) {
    const wood = '#c79a63', dark = '#8d6738';
    chair = chair || '#35574a';
    let s = '<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">';
    const shape = shapeFor(n);
    if (shape === 'round') {
      [[60, 16], [60, 104], [16, 60], [104, 60]].forEach(p => { s += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="11" fill="' + chair + '"/>'; });
      s += '<circle cx="60" cy="60" r="32" fill="' + wood + '" stroke="' + dark + '" stroke-width="3"/>' +
        '<circle cx="60" cy="60" r="25" fill="none" stroke="' + dark + '" stroke-opacity=".35" stroke-width="1.5"/>';
    } else if (shape === 'square') {
      [[34, 9], [66, 9], [34, 97], [66, 97]].forEach(p => { s += '<rect x="' + p[0] + '" y="' + p[1] + '" width="20" height="14" rx="6" fill="' + chair + '"/>'; });
      s += '<rect x="26" y="26" width="68" height="68" rx="10" fill="' + wood + '" stroke="' + dark + '" stroke-width="3"/>' +
        '<rect x="33" y="33" width="54" height="54" rx="7" fill="none" stroke="' + dark + '" stroke-opacity=".35" stroke-width="1.5"/>';
    } else {
      [[22, 14], [52, 14], [82, 14], [22, 92], [52, 92], [82, 92]].forEach(p => { s += '<rect x="' + p[0] + '" y="' + p[1] + '" width="18" height="14" rx="6" fill="' + chair + '"/>'; });
      s += '<rect x="14" y="32" width="92" height="56" rx="10" fill="' + wood + '" stroke="' + dark + '" stroke-width="3"/>' +
        '<rect x="21" y="39" width="78" height="42" rx="7" fill="none" stroke="' + dark + '" stroke-opacity=".35" stroke-width="1.5"/>';
    }
    return s + '<text x="60" y="69" text-anchor="middle" font-family="Georgia,serif" font-size="26" font-weight="700" fill="#fff8ec" stroke="#5a3d1c" stroke-width=".7">' + n + '</text></svg>';
  }
  const PLATE_SVG =
    '<svg viewBox="0 0 260 240" role="img" aria-label="A plate of pasta with fork and knife">' +
    '<g fill="none" stroke="#eef2ea" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"><path d="M108 38c-8-10 8-16 0-26"/><path d="M130 38c-8-10 8-16 0-26"/><path d="M152 38c-8-10 8-16 0-26"/></g>' +
    '<circle cx="130" cy="140" r="92" fill="#f4eee0" stroke="#d8ccb2" stroke-width="3"/><circle cx="130" cy="140" r="68" fill="#fffdf7" stroke="#e5dcc6" stroke-width="2"/>' +
    '<text x="130" y="162" text-anchor="middle" font-size="68">🍝</text>' +
    '<g fill="#dfe6e0"><rect x="14" y="40" width="5" height="62" rx="2.5"/><rect x="24" y="40" width="5" height="62" rx="2.5"/><rect x="34" y="40" width="5" height="62" rx="2.5"/><rect x="14" y="92" width="25" height="16" rx="7"/><rect x="21" y="106" width="11" height="104" rx="5.5"/></g>' +
    '<path d="M232 40c20 36 18 78 0 112h-14V44z" fill="#dfe6e0"/><rect x="218" y="148" width="14" height="62" rx="7" fill="#dfe6e0"/></svg>';

  /* ===================================================================== */
  /*  ROUTER + NAV                                                          */
  /* ===================================================================== */
  const app = $('#app');
  let cleanup = null;

  function renderNav(page) {
    const s = Data.session;
    const link = (href, label, key) => '<a href="' + href + '"' + (page === key ? ' class="active"' : '') + '>' + label + '</a>';
    $('#topbar').innerHTML =
      '<a class="brand" href="#/"><span class="logo" aria-hidden="true">🍽️</span>' + esc(NAME) + '</a>' +
      '<nav class="nav" aria-label="Main">' +
      link('#/', 'Home', '') +
      (s ? link('#/kitchen', 'Kitchen', 'kitchen') + link('#/admin', 'Edit menu', 'admin') +
        '<span class="who">' + esc(s.username) + ' (' + esc(s.role) + ')</span><button class="link" id="logout">Log out</button>'
        : link('#/login', 'Staff login', 'login')) +
      '</nav>' +
      (Data.mode === 'local' ? '<span class="mode demo" title="No online database is set up, so orders stay on this device. See the README (Firebase setup).">Not connected</span>' : '');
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
    let alive = true;
    let seats = '';
    for (let i = 1; i <= TABLE_COUNT; i++) {
      seats += '<a class="seat" href="#/table/' + i + '" aria-label="Open the menu for table ' + i + '">' + tableSvg(i) + '<span>Table ' + i + '</span></a>';
    }
    app.innerHTML =
      '<section class="hero"><div class="hero-text"><p class="eyebrow">Welcome to ' + esc(NAME) + '</p>' +
      '<h1>Pick your table. Order from your seat.</h1>' +
      '<p>Browse the menu on your own table’s screen, send your order in one tap, and watch it move from the kitchen to your table.</p>' +
      '<div class="cta"><a class="btn primary" href="#tables" id="goTables">Choose your table</a><a class="btn ghost-light" href="#/login">Staff login</a></div></div>' +
      '<div class="hero-art">' + PLATE_SVG + '</div></section>' +

      '<h2 class="section-title" id="tables">Choose your table</h2>' +
      '<p class="section-sub">Find your seat on the floor plan and tap it to open your menu.</p>' +
      '<div class="floor"><div class="seats">' + seats + '</div></div>' +

      '<div id="popularBox"></div>' +

      '<h2 class="section-title">How it works</h2>' +
      '<div class="howto">' +
      '<div><span class="step-no">1</span><h3>Pick your table</h3><p>Tap your table on the floor plan to open its menu.</p></div>' +
      '<div><span class="step-no">2</span><h3>Choose your dishes</h3><p>Add dishes, leave a note such as “no onions”, then send the order.</p></div>' +
      '<div><span class="step-no">3</span><h3>We cook, you follow</h3><p>The kitchen sees your table number at once. You see the progress live.</p></div>' +
      '</div>' +
      '<footer class="footer">© ' + new Date().getFullYear() + ' ' + esc(NAME) + ' · <a href="#/login">Staff login</a></footer>';

    $('#goTables').onclick = e => { e.preventDefault(); $('#tables').scrollIntoView({ behavior: 'smooth' }); };

    Data.menu().then(list => {
      if (!alive) return;
      const avail = list.filter(m => m.available);
      const picked = [];
      avail.forEach(m => { if (picked.length < 4 && !picked.some(p => p.category === m.category)) picked.push(m); });
      avail.forEach(m => { if (picked.length < 4 && picked.indexOf(m) < 0) picked.push(m); });
      if (!picked.length) return;
      $('#popularBox').innerHTML = '<h2 class="section-title">From our kitchen</h2><div class="popular">' +
        picked.map(m => '<div class="pop"><div class="pic">' + (m.image ? '<img src="' + esc(m.image) + '" alt="' + esc(m.name) + '" loading="lazy">' : '<span aria-hidden="true">' + esc(m.icon) + '</span>') + '</div>' +
          '<div class="info"><b>' + esc(m.name) + '</b><span class="price">' + money(m.price) + '</span></div></div>').join('') + '</div>';
    }).catch(() => { /* the menu simply is not shown on the home page */ });
    cleanup = () => { alive = false; };
  }

  /* ===================================================================== */
  /*  LOGIN                                                                 */
  /* ===================================================================== */
  function viewLogin() {
    if (Data.session) { location.hash = Data.session.role === 'cook' ? '#/kitchen' : '#/admin'; return; }
    app.innerHTML =
      '<div class="login-wrap"><div class="panel"><h1>Staff login</h1>' +
      '<p class="section-sub">For the restaurant’s manager and cooks.</p>' +
      '<div id="err"></div>' +
      '<form id="f"><label class="field">Username<input name="u" autocomplete="username" autocapitalize="none" required autofocus></label>' +
      '<label class="field">Password<input name="p" type="password" autocomplete="current-password" required></label>' +
      '<button class="btn primary block" type="submit">Log in</button></form></div></div>';
    $('#f').onsubmit = async e => {
      e.preventDefault();
      const f = e.target;
      const btn = $('button[type=submit]', f); btn.disabled = true;
      try {
        const s = await Data.login(f.u.value, f.p.value);
        location.hash = s.role === 'cook' ? '#/kitchen' : '#/admin';
      } catch (err) {
        $('#err').innerHTML = '<div class="error">' + esc(err.message) + '</div>';
        btn.disabled = false;
      }
    };
  }

  /* ===================================================================== */
  /*  CUSTOMER MENU (one per table)                                         */
  /* ===================================================================== */
  async function viewCustomer(table) {
    if (!(table >= 1 && table <= TABLE_COUNT)) { location.hash = '#/'; return; }
    let menu = [], lastMenu = '';
    const cart = {};
    let cat = 'All', q = '';
    let alive = true;

    app.innerHTML =
      '<div class="table-head"><div class="th-art">' + tableSvg(table, '#e9d9b8') + '</div><div class="th-text"><div class="tnum">Table ' + table + '</div><p>Choose what you’d like. We start cooking as soon as you send the order.</p></div>' +
      '<a class="btn ghost-light" href="#/">Change table</a></div>' +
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
      const m = await Data.menu();
      const sig = JSON.stringify(m);
      if (sig === lastMenu) return;
      lastMenu = sig; menu = m;
      Object.keys(cart).forEach(id => { const it = menu.find(x => x.id === id); if (!it || !it.available) delete cart[id]; });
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
      }).join('') : '<p class="empty">' + (menu.length ? 'Nothing matches your search.' : 'The menu is being prepared. Please ask your server.') + '</p>';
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
      const list = orders.slice().sort((a, b) => b.createdAt - a.createdAt);
      if (!list.length) { $('#track').innerHTML = '<p class="empty">No orders yet.</p>'; return; }
      $('#track').innerHTML = list.map(o => {
        const idx = FLOW.indexOf(o.status);
        const steps = o.status === 'CANCELLED' ? '<p class="empty">This order was cancelled. Please ask your server.</p>' :
          '<div class="steps">' + FLOW.map((s, i) => '<div class="' + (i < idx ? 'done' : i === idx ? 'now' : '') + '">' + STATUS_LABEL[s] + '</div>').join('') + '</div>';
        return '<div class="track-card"><header><b>Order #' + esc(shortId(o.id)) + '</b><span class="when">' + ago(o.createdAt) + ' · ' + money(o.total) + '</span></header>' +
          '<div>' + o.items.map(l => l.qty + '× ' + esc(l.name)).join(', ') + '</div>' + steps + '</div>';
      }).join('');
    }
    async function refreshTrack() { try { if (alive) renderTrack(await Data.tableOrders(table)); } catch (e) { /* offline */ } }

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
        toast('Order sent to the kitchen for Table ' + table + '.');
        renderGrid(); renderCart(); await refreshTrack();
        $('#track').scrollIntoView({ behavior: 'smooth' });
      } catch (err) { toast(err.message, 'bad'); }
      btn.textContent = 'Send order to kitchen'; renderCart();
    };

    const off = Data.onChange(() => { if (alive) { loadMenu().catch(() => {}); refreshTrack(); } });
    const trackTimer = setInterval(refreshTrack, 3000);
    const menuTimer = setInterval(() => loadMenu().catch(() => {}), 20000);
    cleanup = () => { alive = false; off(); clearInterval(trackTimer); clearInterval(menuTimer); };
    try { await loadMenu(); await refreshTrack(); } catch (e) { toast('Could not load the menu: ' + e.message, 'bad'); }
  }

  /* ===================================================================== */
  /*  KITCHEN SCREEN (cook)                                                 */
  /* ===================================================================== */
  async function viewKitchen() {
    let known = null, current = [];
    const fresh = new Set();
    let sound = true, alive = true, failing = false;
    const baseTitle = document.title;

    app.innerHTML =
      '<div class="page-head"><div><h1>Kitchen</h1><p class="section-sub" style="margin:0"><span class="live-dot"></span>Live. New orders appear here with the table number.</p></div>' +
      '<div style="display:flex;gap:8px"><button class="btn ghost" id="snd">🔔 Sound on</button></div></div>' +
      '<div class="board"><section class="col"><h2>New <span class="count" id="c1">0</span></h2><div id="b1"></div></section>' +
      '<section class="col"><h2>Cooking <span class="count" id="c2">0</span></h2><div id="b2"></div></section>' +
      '<section class="col"><h2>Ready to serve <span class="count" id="c3">0</span></h2><div id="b3"></div></section></div>';

    function ticket(o) {
      const next = { NEW: 'Start cooking', COOKING: 'Mark ready', READY: 'Served' }[o.status];
      return '<div class="ticket ' + o.status.toLowerCase() + (fresh.has(o.id) ? ' fresh' : '') + '">' +
        '<header><span class="tno">Table ' + o.table + '</span><span class="when">#' + esc(shortId(o.id)) + ' · ' + ago(o.createdAt) + '</span></header>' +
        '<ul>' + o.items.map(l => '<li><b>' + l.qty + '×</b> ' + esc(l.name) + '</li>').join('') + '</ul>' +
        (o.note ? '<div class="note">📝 ' + esc(o.note) + '</div>' : '') +
        '<div class="actions"><button class="btn small primary" data-act="next" data-id="' + esc(o.id) + '">' + next + '</button>' +
        (o.status === 'NEW' ? '<button class="btn small ghost" data-act="cancel" data-id="' + esc(o.id) + '">Cancel</button>' : '') + '</div></div>';
    }
    async function load() {
      let all;
      try { all = await Data.orders(); failing = false; }
      catch (e) { if (!failing) toast(e.message, 'bad'); failing = true; return; }
      if (!alive) return;
      current = all;
      if (known) {
        all.filter(o => !known.has(o.id) && o.status === 'NEW').forEach(o => {
          fresh.add(o.id);
          toast('🔔 New order: Table ' + o.table, null, true);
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
      const o = current.find(x => String(x.id) === b.dataset.id); if (!o) return;
      const to = b.dataset.act === 'cancel' ? 'CANCELLED' : FLOW[FLOW.indexOf(o.status) + 1];
      if (!to) return;
      try { await Data.setStatus(o.id, to); fresh.delete(o.id); } catch (err) { toast(err.message, 'bad'); }
    };
    $('#snd').onclick = () => {
      sound = !sound; $('#snd').textContent = sound ? '🔔 Sound on' : '🔕 Sound off';
      if (sound) beep();
    };

    const off = Data.onChange(load);
    const timer = setInterval(load, 4000);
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
      (isManager && Data.mode === 'local' ? '<button class="btn ghost" id="reset">Reset test data</button>' : '') +
      '<button class="btn primary" id="add">+ Add dish</button></div></div>' +
      (isManager ? '<div class="stats" id="stats"></div>' : '') +
      '<div class="table-wrap"><table class="items"><thead><tr><th>Dish</th><th>Category</th><th>Price</th><th>On menu</th><th></th></tr></thead><tbody id="rows"></tbody></table></div>';

    let menu = [];
    async function load() {
      menu = await Data.menu();
      if (!alive) return;
      $('#rows').innerHTML = menu.length ? menu.map(m =>
        '<tr><td><div class="dishcell">' +
        (m.image ? '<img class="thumb" src="' + esc(m.image) + '" alt="">' : '<span class="thumb ph" aria-hidden="true">' + esc(m.icon) + '</span>') +
        '<div><span class="name">' + esc(m.name) + '</span><br><small style="color:var(--muted)">' + esc(m.description) + '</small></div></div></td>' +
        '<td>' + esc(m.category) + '</td><td>' + money(m.price) + '</td>' +
        '<td><button class="switch' + (m.available ? ' on' : '') + '" data-act="toggle" data-id="' + esc(m.id) + '" role="switch" aria-checked="' + m.available + '"><i></i>' + (m.available ? 'Available' : 'Sold out') + '</button></td>' +
        '<td><div class="actions"><button class="btn small ghost" data-act="edit" data-id="' + esc(m.id) + '">Edit</button>' +
        '<button class="btn small danger" data-act="del" data-id="' + esc(m.id) + '">Delete</button></div></td></tr>'
      ).join('') : '<tr><td colspan="5" class="empty" style="padding:20px">The menu is empty. Add your first dish' +
        (Data.canSeed() ? ' or <button class="btn small" id="seed">Add sample dishes</button>' : '') + '.</td></tr>';
      const seed = $('#seed');
      if (seed) seed.onclick = async () => { seed.disabled = true; try { await Data.seedMenu(); toast('Sample dishes added.'); } catch (err) { toast(err.message, 'bad'); seed.disabled = false; } };
      if (isManager) {
        let orders = [];
        try { orders = await Data.orders(); } catch (e) { /* stats stay empty */ }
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

      const oldImage = it.image || '';
      let newImage = '';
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
          id: item ? item.id : undefined, sort: item ? item.sort : undefined,
          name: f.name.value.trim(), category: f.category.value.trim(),
          price: parseFloat(f.price.value), icon: f.icon.value.trim() || '🍽️',
          description: f.description.value.trim(), available: f.available.checked,
          image: newImage || (removeImage ? '' : oldImage),      // Firebase and this-browser modes
          imageData: newImage || undefined,                     // Java server
          removeImage: removeImage && !newImage
        };
        try { await Data.saveItem(data); close(); toast('Saved “' + data.name + '”.'); }
        catch (err) { $('#ferr', o).innerHTML = '<div class="error">' + esc(err.message) + '</div>'; }
      };
    }

    $('#add').onclick = () => openForm(null);
    const reset = $('#reset');
    if (reset) reset.onclick = () => { if (confirm('Reset the menu and delete all test orders?')) { Data.resetLocal(); toast('Test data reset.'); } };
    $('#rows').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const m = menu.find(x => x.id === b.dataset.id); if (!m) return;
      try {
        if (b.dataset.act === 'edit') openForm(m);
        else if (b.dataset.act === 'toggle') await Data.saveItem(Object.assign({}, m, { available: !m.available }));
        else if (b.dataset.act === 'del' && confirm('Delete “' + m.name + '” from the menu?')) { await Data.deleteItem(m.id); toast('Deleted “' + m.name + '”.'); }
      } catch (err) { toast(err.message, 'bad'); }
    };

    const off = Data.onChange(() => { if (alive) load().catch(() => {}); });
    cleanup = () => { alive = false; off(); };
    try { await load(); } catch (err) { toast('Could not load the menu: ' + err.message, 'bad'); }
  }

  /* ===================================================================== */
  /*  START                                                                 */
  /* ===================================================================== */
  window.addEventListener('hashchange', route);
  Data.init().then(route).catch(err => { app.textContent = 'Could not start: ' + err.message; });
})();

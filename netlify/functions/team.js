'use strict';
const { getStore, connectLambda } = require('@netlify/blobs');
const crypto = require('crypto');

const SESSION_SECRET = process.env.SKYLINE_SESSION_SECRET || '';
const ADMIN_PASSWORD = process.env.SKYLINE_ADMIN_PASSWORD || '';
const VAT_RATE = Number(process.env.SKYLINE_VAT_RATE || 0.15);
const TRIAL_DAYS = Math.max(0, parseInt(process.env.SKYLINE_TRIAL_DAYS || '7', 10));
const SESSION_HOURS = 12;
const MAX_BODY = 200000;
const FAIL_WINDOW_MS = 15 * 60 * 1000;

class HttpError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
function json(code, body) { return { statusCode: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) }; }
function fail(c, m) { return json(c, { ok: false, error: m }); }
function nowISO() { return new Date().toISOString(); }
function makeId(p = '') { return p + crypto.randomBytes(16).toString('hex'); }
function clean(v, m = 120) { return String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, m); }
function toNum(v) { const n = Number(v); return Number.isFinite(n) ? n : NaN; }
function toCents(v) { const n = toNum(v); if (!Number.isFinite(n) || n < 0 || n > 100000000) throw new HttpError(400, 'Invalid amount'); return Math.round(n * 100); }
function fromCents(c) { return Math.round(Number(c || 0)) / 100; }
function addDays(d, days) { const r = new Date(d); r.setUTCDate(r.getUTCDate() + days); return r.toISOString(); }
function harareDate(d) { return new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Harare' }); }
function arr(x) { return Array.isArray(x) ? x : []; }
function safeEqual(a, b) { const fa = Buffer.from(String(a || '')), fb = Buffer.from(String(b || '')), ok = fa.length===fb.length && fa.length>0; if(!ok){ try{crypto.timingSafeEqual(Buffer.alloc(1),Buffer.alloc(1))}catch{}; return false; } return crypto.timingSafeEqual(fa, fb); }
function hk(s) { return crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 40); }
function requireSecrets() { if (!SESSION_SECRET || SESSION_SECRET.length < 32) throw new Error('SKYLINE_SESSION_SECRET >=32 chars required'); }
function hashPin(pin, salt) { return crypto.scryptSync(String(pin), salt, 64).toString('hex'); }
function makeCred(pin) { const s = crypto.randomBytes(16).toString('hex'); return { salt: s, hash: hashPin(pin, s) }; }
function verifyCred(pin, cred) { try { return safeEqual(hashPin(pin, cred.salt), cred.hash); } catch { return false; } }
function signToken(p) { const d = Buffer.from(JSON.stringify(p)).toString('base64url'); const s = crypto.createHmac('sha256', SESSION_SECRET).update(d).digest('base64url'); return `${d}.${s}`; }
function verifyToken(t) { if (typeof t !== 'string') return null; const [d, s] = t.split('.'); if (!d || !s) return null; const exp = crypto.createHmac('sha256', SESSION_SECRET).update(d).digest('base64url'); if (!safeEqual(s, exp)) return null; try { const pay = JSON.parse(Buffer.from(d, 'base64url').toString('utf8')); if (!pay.exp || pay.exp <= Date.now()) return null; return pay; } catch { return null; } }
function getBearer(ev, body) { const h = ev.headers?.authorization || ev.headers?.Authorization || ''; if (h.startsWith('Bearer ')) return h.slice(7).trim(); return String(body?.token || ''); }
function getIP(event) { const h = event.headers || {}; return clean(h['x-nf-client-connection-ip'] || h['client-ip'] || (h['x-forwarded-for'] || '').split(',')[0] || 'unknown', 60); }
function getRegistryStore() { return getStore('skyline-registry'); }
function businessStore(id) { return getStore(`skyline-biz-${id}`); }
function securityStore() { return getStore('skyline-security'); }
function emptyDB() { return { stock: [], sales: [], users: [], closes: [], lastTake: null, stockTakeLog: [], clients: {}, websiteConfig: { websiteUrl: '', trackingId: '' }, websiteEvents: [], createdAt: nowISO() }; }
function normDB(db) { const b = db && typeof db === 'object' ? db : {}; return { ...emptyDB(), ...b, stock: arr(b.stock), sales: arr(b.sales), users: arr(b.users), closes: arr(b.closes), stockTakeLog: arr(b.stockTakeLog), websiteEvents: arr(b.websiteEvents), websiteConfig: { websiteUrl: '', trackingId: '', ...(b.websiteConfig || {}) } }; }
function normReg(r) { return r && typeof r === 'object' && !Array.isArray(r) ? r : {}; }
async function readDB(bid) { return normDB(await businessStore(bid).get('database', { type: 'json' })); }
async function readRegistry() { return normReg(await getRegistryStore().get('businesses', { type: 'json' })); }
async function updateJSON(store, key, normalize, mutator) {
  for (let i = 0; i < 6; i++) {
    const r = await store.getWithMetadata(key, { type: 'json' });
    const data = normalize(r ? r.data : null);
    const etag = r ? r.etag : undefined;
    const out = await mutator(data);
    if (!out.write) return out.res;
    const opts = etag ? { onlyIfMatch: etag } : { onlyIfNew: true };
    const w = await store.setJSON(key, data, opts);
    if (!w || w.modified !== false) return out.res;
  }
  throw new HttpError(503, 'Server busy, please try again');
}
function mutateDB(bid, fn) { return updateJSON(businessStore(bid), 'database', normDB, fn); }
function mutateRegistry(fn) { return updateJSON(getRegistryStore(), 'businesses', normReg, fn); }
async function isBlocked(key, max) { const v = await securityStore().get(key, { type: 'json' }); return !!(v && v.reset > Date.now() && v.count >= max); }
function limitHit(key, windowMs) { return updateJSON(securityStore(), key, x => (x && typeof x === 'object' ? x : { count: 0, reset: 0 }), st => { if (!st.reset || st.reset <= Date.now()) { st.count = 0; st.reset = Date.now() + windowMs; } st.count++; return { write: true, res: st.count }; }); }
async function limitClear(key) { try { await securityStore().delete(key); } catch {} }
function isActive(b) { return b.status !== 'suspended' && b.subscriptionUntil && new Date(b.subscriptionUntil).getTime() > Date.now(); }
function saleDate(s) { return s.dateOnly || harareDate(s.createdAt); }
function saleView(s) { return { id: s.id, receipt: s.receipt, date: saleDate(s), time: s.createdAt, userName: s.userName, item: s.item, qty: s.qty, net: fromCents(s.netCents), vat: fromCents(s.vatCents), total: fromCents(s.totalCents), customer: s.customer || '', customerPhone: s.customerPhone || '', credit: !!s.isCredit, balanceDue: fromCents(s.balanceDueCents) }; }
function hostOf(u) { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } }
function getGeo(event) {
  const h = event.headers || {};
  let city = '', country = '', region = '';
  try { if (h['x-nf-geo']) { const g = JSON.parse(Buffer.from(h['x-nf-geo'], 'base64').toString('utf8')); city = g.city || ''; country = (g.country && (g.country.name || g.country.code)) || ''; region = (g.subdivision && (g.subdivision.name || g.subdivision.code)) || ''; } } catch {}
  city = city || h['x-nf-geo-city'] || h['x-city'] || h['x-geo-city'] || '';
  country = country || h['x-nf-geo-country'] || h['x-country'] || h['x-geo-country'] || '';
  region = region || h['x-nf-geo-region'] || h['x-region'] || '';
  return { city: clean(city, 60) || 'Unknown', country: clean(country, 60) || '', region: clean(region, 60) };
}
const ALL = ['owner', 'manager', 'sales'], MGMT = ['owner', 'manager'];
const ACTION_ROLES = {
  status: ALL, logout: ALL, getData: ALL, sale: ALL,
  submitPayment: MGMT,
  addStock: MGMT, creditPayment: MGMT, closeDay: MGMT, stockTake: MGMT,
  websiteConfigGet: MGMT, websiteConfigSave: MGMT, websiteAnalytics: MGMT,
  addUser: ['owner']
};

async function handle(event, body) {
  const action = clean(body.action, 80); if (!action) return fail(400, 'Action required');
  const ip = getIP(event);

  if (action === 'register') {
    const bName = clean(body.businessName, 120); if (!bName) return fail(400, 'Business name required');
    const oName = clean(body.ownerName || body.username, 120); if (!oName) return fail(400, 'Owner name required');
    const pin = String(body.pin || body.password || ''); if (pin.length < 8 || pin.length > 200) return fail(400, 'Password must be 8+ characters');
    const kReg = hk('r|' + ip);
    if (await isBlocked(kReg, 5)) return fail(429, 'Too many registrations from this connection. Try again later.');
    const pre = await readRegistry();
    if (Object.values(pre).some(x => String(x.name || '').toLowerCase() === bName.toLowerCase())) return fail(409, 'Business name exists');
    const bid = makeId('biz_');
    const owner = { id: makeId('usr_'), name: oName, role: 'owner', credential: makeCred(pin), createdAt: nowISO(), tokenVersion: 0 };
    const db = emptyDB(); db.users.push(owner);
    await businessStore(bid).setJSON('database', db);
    const result = await mutateRegistry(reg => {
      if (Object.values(reg).some(x => String(x.name || '').toLowerCase() === bName.toLowerCase())) return { write: false, res: null };
      let code; const used = new Set(Object.values(reg).map(x => x.code));
      do { code = crypto.randomBytes(4).toString('hex').toUpperCase(); } while (used.has(code));
      const biz = { id: bid, code, name: bName, status: 'active', createdAt: nowISO(), subscriptionUntil: addDays(new Date(), TRIAL_DAYS), paymentRequests: [], websitePublicId: '', websiteUrl: '' };
      reg[bid] = biz;
      return { write: true, res: biz };
    });
    if (!result) return fail(409, 'Business name exists');
    await limitHit(kReg, 60 * 60 * 1000);
    const token = signToken({ businessId: bid, userId: owner.id, tv: 0, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
    return json(200, { ok: true, token, business: { id: bid, code: result.code, name: bName, subscriptionUntil: result.subscriptionUntil }, user: { id: owner.id, name: oName, role: 'owner' } });
  }

  if (action === 'login') {
    const code = clean(body.businessCode || body.code, 100); const name = clean(body.name || body.username, 120); const pin = String(body.pin || body.password || '');
    if (!code || !name || !pin) return fail(400, 'Business code, username, password required');
    if (pin.length > 200) return fail(401, 'Invalid login');
    const kUser = hk('u|' + code.toLowerCase() + '|' + name.toLowerCase()), kIp = hk('i|' + ip);
    if (await isBlocked(kUser, 8) || await isBlocked(kIp, 30)) return fail(429, 'Too many failed attempts. Try again in 15 minutes.');
    const bad = async () => { await limitHit(kUser, FAIL_WINDOW_MS); await limitHit(kIp, FAIL_WINDOW_MS); return fail(401, 'Invalid login'); };
    const reg = await readRegistry();
    const biz = Object.values(reg).find(b => (b.code && b.code.toLowerCase() === code.toLowerCase()) || b.id === code);
    if (!biz) { hashPin(pin, '0000000000000000'); return bad(); }
    const db = await readDB(biz.id);
    const user = db.users.find(u => u.name.toLowerCase() === name.toLowerCase());
    if (!user) { hashPin(pin, '0000000000000000'); return bad(); }
    if (!verifyCred(pin, user.credential)) return bad();
    if (biz.status === 'suspended') return fail(403, 'Account suspended');
    await limitClear(kUser);
    const token = signToken({ businessId: biz.id, userId: user.id, tv: user.tokenVersion || 0, exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
    return json(200, { ok: true, token, business: { id: biz.id, code: biz.code, name: biz.name }, user: { id: user.id, name: user.name, role: user.role }, subscriptionActive: isActive(biz) });
  }

  // --- ADMIN: NO SALES/STOCK ACCESS, CONTROL ONLY ---
  if (action === 'adminLogin') {
    if (!ADMIN_PASSWORD) return fail(500, 'Admin password not set in env SKYLINE_ADMIN_PASSWORD');
    const pin = String(body.pin || body.password || '');
    if (!safeEqual(pin, ADMIN_PASSWORD)) return fail(401, 'Wrong admin password');
    const token = signToken({ role: 'superadmin', exp: Date.now() + SESSION_HOURS * 3600 * 1000 });
    return json(200, { ok: true, token });
  }

  if (action === 'adminList' || action === 'adminApprovePayment' || action === 'adminSuspend' || action === 'adminActivate') {
    const sess = verifyToken(getBearer(event, body));
    if (!sess || sess.role !== 'superadmin') return fail(401, 'Admin session expired - sign in again');
    
    if (action === 'adminList') {
      const reg = await readRegistry();
      const businesses = Object.values(reg).map(b => ({
        id: b.id, code: b.code, name: b.name, status: b.status,
        createdAt: b.createdAt, subscriptionUntil: b.subscriptionUntil,
        pendingCount: arr(b.paymentRequests).filter(p => p.status === 'pending').length,
        payments: arr(b.paymentRequests).slice(-10).map(p => ({ id: p.id, ref: p.confirmationCode, status: p.status, date: p.submittedAt }))
      }));
      return json(200, { ok: true, businesses });
    }

    if (action === 'adminApprovePayment') {
      const bid = clean(body.businessId, 120); const payId = clean(body.paymentId, 120); const days = Math.max(1, parseInt(body.days || '30',10));
      return mutateRegistry(reg => {
        const b = reg[bid]; if (!b) return { write: false, res: fail(404, 'Business not found') };
        const p = arr(b.paymentRequests).find(x => x.id === payId); if (!p) return { write: false, res: fail(404, 'Payment not found') };
        p.status = 'approved'; p.approvedAt = nowISO();
        const base = isActive(b) ? new Date(b.subscriptionUntil) : new Date();
        b.subscriptionUntil = addDays(base, days);
        b.status = 'active';
        return { write: true, res: json(200, { ok: true, until: b.subscriptionUntil }) };
      });
    }

    if (action === 'adminSuspend' || action === 'adminActivate') {
      const bid = clean(body.businessId, 120);
      return mutateRegistry(reg => {
        const b = reg[bid]; if (!b) return { write: false, res: fail(404, 'Business not found') };
        b.status = action === 'adminSuspend' ? 'suspended' : 'active';
        return { write: true, res: json(200, { ok: true, status: b.status }) };
      });
    }
  }

  if (action === 'websiteTrack') {
    const trackingId = clean(body.trackingId || body.publicId, 100); const visitorId = clean(body.visitorId, 100);
    if (!trackingId) return fail(400, 'trackingId required');
    const h = event.headers || {}; const senderHost = hostOf(h.origin) || hostOf(h.referer);
    if (!senderHost) return fail(403, 'Origin required');
    const reg = await readRegistry();
    const biz = Object.values(reg).find(b => b.websitePublicId && b.websitePublicId === trackingId);
    if (!biz || biz.status === 'suspended') return fail(404, 'Tracking ID not found');
    let siteUrl = biz.websiteUrl;
    if (!siteUrl) { const d = await readDB(biz.id); if (d.websiteConfig.trackingId === trackingId) siteUrl = d.websiteConfig.websiteUrl; }
    if (!siteUrl || hostOf(siteUrl) !== senderHost) return fail(403, 'Origin not allowed for this tracking ID');
    let page = clean(body.page || '/', 300); if (!page.startsWith('/')) page = '/' + page;
    let ref = clean(body.referrer || '', 300), refHost = '(direct)'; if (ref) { const rh = hostOf(ref); refHost = rh || '(direct)'; }
    const geo = getGeo(event); const date = harareDate(new Date());
    const ev = { id: makeId('evt_'), visitorId, page, ref: refHost, createdAt: nowISO(), date, city: geo.city, country: geo.country, region: geo.region };
    await updateJSON(businessStore(biz.id), 'web-events-' + date, x => arr(x), list => { if (list.length >= 5000) return { write: false, res: true }; list.push(ev); return { write: true, res: true }; });
    return json(200, { ok: true });
  }

  if (!ACTION_ROLES[action]) return fail(400, 'Unknown action: ' + action);
  const sess = verifyToken(getBearer(event, body)); if (!sess) return fail(401, 'Session expired');
  const reg = await readRegistry(); const biz = reg[sess.businessId]; if (!biz) return fail(403, 'Business not found');
  if (biz.status === 'suspended') return json(403, { ok: false, suspended: true, error: 'Account suspended' });
  const db0 = await readDB(biz.id); const user = db0.users.find(u => u.id === sess.userId); if (!user) return fail(401, 'User not found');
  if ((sess.tv || 0) !== (user.tokenVersion || 0)) return fail(401, 'Session expired');
  if (!ACTION_ROLES[action].includes(user.role)) return fail(403, 'Your role is not allowed to do this');

  if (action === 'status') {
    const pending = arr(biz.paymentRequests).find(p => p.status === 'pending');
    return json(200, { ok: true, business: { id: biz.id, code: biz.code, name: biz.name }, user: { id: user.id, name: user.name, role: user.role }, subscription: { state: isActive(biz) ? 'active' : 'expired', paidUntil: biz.subscriptionUntil }, paidUntil: biz.subscriptionUntil, subscriptionUntil: biz.subscriptionUntil, pendingPayment: pending ? { reference: pending.confirmationCode, id: pending.id } : null });
  }
  if (action === 'logout') {
    await mutateDB(biz.id, db => { const u = db.users.find(x => x.id === user.id); if (u) u.tokenVersion = (u.tokenVersion || 0) + 1; return { write: true, res: true }; });
    return json(200, { ok: true });
  }
  if (action === 'submitPayment') {
    const ref = clean(body.reference || body.confirmationCode || body.ecocashCode, 100); if (ref.length < 6) return fail(400, 'Enter a valid code');
    return mutateRegistry(reg2 => {
      const me = reg2[biz.id]; if (!me) return { write: false, res: fail(403, 'Business not found') };
      me.paymentRequests = arr(me.paymentRequests);
      if (me.paymentRequests.some(r => r.status === 'pending')) return { write: false, res: fail(409, 'A payment is already awaiting approval') };
      const lower = ref.toLowerCase();
      const used = Object.values(reg2).some(b => arr(b.paymentRequests).some(r => String(r.confirmationCode || '').toLowerCase() === lower));
      if (used) return { write: false, res: fail(409, 'Code already submitted') };
      me.paymentRequests.push({ id: makeId('pay_'), confirmationCode: ref, status: 'pending', submittedAt: nowISO(), submittedBy: user.id });
      return { write: true, res: json(200, { ok: true, message: 'Payment submitted' }) };
    });
  }
  if (!isActive(biz)) { return json(403, { ok: false, locked: true, error: 'Subscription required', subscription: { state: 'expired', paidUntil: biz.subscriptionUntil }, business: { name: biz.name }, paidUntil: biz.subscriptionUntil }); }
  if (action === 'getData') {
    const isSales = user.role === 'sales';
    const stock = db0.stock.map(s => { const o = { id: s.id, name: s.name, barcode: s.barcode || '', qtyInitial: s.qtyInitial, qtyCurrent: s.qtyCurrent, sell: fromCents(s.sellCents) }; if (!isSales) o.buy = fromCents(s.buyCents); return o; });
    let salesList = db0.sales; if (isSales) salesList = salesList.filter(s => s.userId === user.id);
    const sales = salesList.slice().reverse().map(s => ({ ...saleView(s), clientSaleId: s.clientSaleId || '', tin: s.tin || '', paymentRef: s.paymentRef || '', dueDate: s.dueDate || '', amountPaid: fromCents(s.amountPaidCents || 0) }));
    const closes = isSales ? [] : db0.closes.slice().reverse();
    const users = isSales ? [] : db0.users.map(u => ({ id: u.id, name: u.name, role: u.role }));
    return json(200, { ok: true, business: { id: biz.id, name: biz.name, code: biz.code }, user: { id: user.id, name: user.name, role: user.role }, subscription: { paidUntil: biz.subscriptionUntil, state: 'active' }, db: { stock, sales, closes, users }, vatRate: VAT_RATE });
  }
  if (action === 'addUser') {
    const n = clean(body.name || body.username, 120); if (!n) return fail(400, 'Name required');
    const role = clean(body.role, 20).toLowerCase(); if (!['sales', 'manager'].includes(role)) return fail(400, 'Role must be sales or manager');
    const pin = String(body.pin || body.password || ''); if (pin.length < 8 || pin.length > 200) return fail(400, 'Password must be 8+ characters');
    const cred = makeCred(pin);
    return mutateDB(biz.id, db => {
      if (db.users.some(u => u.name.toLowerCase() === n.toLowerCase())) return { write: false, res: fail(409, 'User exists') };
      const nu = { id: makeId('usr_'), name: n, role, credential: cred, createdAt: nowISO(), tokenVersion: 0 };
      db.users.push(nu);
      return { write: true, res: json(200, { ok: true, user: { id: nu.id, name: nu.name, role: nu.role } }) };
    });
  }
  if (action === 'addStock') {
    const n = clean(body.name, 120); if (!n) return fail(400, 'Item name required');
    const qty = toNum(body.qty); if (!Number.isInteger(qty) || qty < 0 || qty > 10000000) return fail(400, 'Quantity must be a whole number');
    const buy = toCents(body.buy), sell = toCents(body.sell), barcode = clean(body.barcode, 120);
    return mutateDB(biz.id, db => {
      if (barcode && db.stock.some(s => s.barcode === barcode)) return { write: false, res: fail(409, 'Barcode already used by another item') };
      db.stock.push({ id: makeId('stk_'), name: n, barcode, qtyInitial: qty, qtyCurrent: qty, buyCents: buy, sellCents: sell, createdAt: nowISO() });
      return { write: true, res: json(200, { ok: true }) };
    });
  }
  if (action === 'sale') {
    const qty = toNum(body.qty); if (!Number.isInteger(qty) || qty < 1 || qty > 100000) return fail(400, 'Quantity must be a whole number of at least 1');
    const itemId = clean(body.itemId, 100), clientId = clean(body.clientSaleId, 120);
    const customer = clean(body.customer, 120), customerPhone = clean(body.customerPhone, 40), paymentRef = clean(body.paymentRef, 100), tin = clean(body.tin, 100);
    const isCredit = !!body.credit, vatOn = body.vatEnabled !== false;
    const dueDate = clean(body.dueDate, 30); if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return fail(400, 'Invalid due date');
    return mutateDB(biz.id, db => {
      const ex = clientId && db.sales.find(s => s.clientSaleId === clientId);
      if (ex) return { write: false, res: json(200, { ok: true, duplicate: true, sale: saleView(ex) }) };
      const item = db.stock.find(s => s.id === itemId); if (!item) return { write: false, res: fail(404, 'Stock item not found') };
      if (qty > item.qtyCurrent) return { write: false, res: fail(400, 'Not enough stock (' + item.qtyCurrent + ' available)') };
      const net = item.sellCents * qty, vat = vatOn ? Math.round(net * VAT_RATE) : 0, total = net + vat;
      const sale = { id: makeId('sale_'), clientSaleId: clientId, receipt: `SL-${Date.now().toString().slice(-6)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, businessId: biz.id, createdAt: nowISO(), dateOnly: harareDate(new Date()), userId: user.id, userName: user.name, item: item.name, itemId: item.id, qty, customer, customerPhone, tin, paymentRef, isCredit, dueDate, netCents: net, vatCents: vat, totalCents: total, amountPaidCents: isCredit ? 0 : total, balanceDueCents: isCredit ? total : 0 };
      item.qtyCurrent -= qty; db.sales.push(sale);
      return { write: true, res: json(200, { ok: true, sale: saleView(sale) }) };
    });
  }
  if (action === 'creditPayment') {
    const sid = clean(body.saleId, 100); const amt = toCents(body.amount); if (amt <= 0) return fail(400, 'Amount must be more than zero');
    return mutateDB(biz.id, db => { const sale = db.sales.find(s => s.id === sid); if (!sale) return { write: false, res: fail(404, 'Sale not found') }; if (!sale.isCredit) return { write: false, res: fail(400, 'This is not a credit sale') }; if (amt > sale.balanceDueCents) return { write: false, res: fail(400, 'Payment is more than the balance due') }; sale.amountPaidCents = (sale.amountPaidCents || 0) + amt; sale.balanceDueCents = Math.max(0, sale.totalCents - sale.amountPaidCents); return { write: true, res: json(200, { ok: true }) }; });
  }
  if (action === 'closeDay') {
    const handed = toCents(body.handed);
    return mutateDB(biz.id, db => { const today = harareDate(new Date()); const expected = db.sales.filter(s => saleDate(s) === today).reduce((a, s) => a + (s.amountPaidCents || 0), 0); const rec = { id: makeId('cls_'), date: today, userId: user.id, userName: user.name, expectedCents: expected, expected: fromCents(expected), handedCents: handed, handed: fromCents(handed), shortageCents: handed - expected, shortage: fromCents(handed - expected), createdAt: nowISO() }; db.closes.push(rec); return { write: true, res: json(200, { ok: true, close: rec }) }; });
  }
  if (action === 'stockTake') {
    const counts = body.counts && typeof body.counts === 'object' ? body.counts : {};
    return mutateDB(biz.id, db => { const results = []; for (const id of Object.keys(counts)) { const item = db.stock.find(s => s.id === id); if (!item) continue; const actual = toNum(counts[id]); if (!Number.isInteger(actual) || actual < 0) return { write: false, res: fail(400, 'Counts must be whole numbers, 0 or more') }; results.push({ itemId: id, itemName: item.name, systemQty: item.qtyCurrent, actualQty: actual, variance: actual - item.qtyCurrent }); } if (!results.length) return { write: false, res: fail(400, 'No valid counts submitted') }; const rec = { id: makeId('take_'), date: nowISO(), userId: user.id, userName: user.name, results }; db.lastTake = rec.date; db.stockTakeLog.push(rec); return { write: true, res: json(200, { ok: true, stockTake: rec, variances: results.filter(r => r.variance !== 0) }) }; });
  }
  if (action === 'websiteConfigGet') { const c = db0.websiteConfig; return json(200, { ok: true, config: { websiteUrl: c.websiteUrl || '', trackingId: c.trackingId || '', publicId: c.trackingId || '' } }); }
  if (action === 'websiteConfigSave') {
    let url = clean(body.websiteUrl, 300); if (!url) return fail(400, 'Website URL required');
    try { const u = new URL(url); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('bad protocol'); url = u.origin + u.pathname; } catch { return fail(400, 'Enter a valid website address starting with https://'); }
    const config = await mutateDB(biz.id, db => { if (!db.websiteConfig.trackingId) db.websiteConfig.trackingId = makeId('sky_'); db.websiteConfig.websiteUrl = url; return { write: true, res: { websiteUrl: url, trackingId: db.websiteConfig.trackingId } }; });
    await mutateRegistry(reg2 => { const me = reg2[biz.id]; if (!me) return { write: false, res: null }; me.websitePublicId = config.trackingId; me.websiteUrl = config.websiteUrl; return { write: true, res: null }; });
    return json(200, { ok: true, config: { ...config, publicId: config.trackingId } });
  }
  if (action === 'websiteAnalytics') {
    const map = {}; for (let i = 29; i >= 0; i--) map[harareDate(new Date(Date.now() - i * 24 * 3600 * 1000))] = 0;
    const store = businessStore(biz.id); const chunks = await Promise.all(Object.keys(map).map(k => store.get('web-events-' + k, { type: 'json' }).catch(() => null)));
    let events = []; chunks.forEach(c => { if (Array.isArray(c)) events = events.concat(c); }); const cutoff = Date.now() - 30 * 24 * 3600 * 1000; db0.websiteEvents.forEach(e => { if (new Date(e.createdAt).getTime() >= cutoff) events.push(e); });
    const recent = events.map(e => { let ref = e.ref; if (!ref) { ref = e.referrer ? (hostOf(e.referrer) || '(direct)') : '(direct)'; } return { visitorId: e.visitorId, page: e.page || '/', ref, city: e.city || 'Unknown', country: e.country || '', date: e.date || String(e.createdAt || '').slice(0, 10) }; });
    const uniq = new Set(recent.map(e => e.visitorId).filter(Boolean)).size; recent.forEach(e => { if (map[e.date] !== undefined) map[e.date]++; });
    const daily = Object.entries(map).map(([date, views]) => ({ date, views }));
    const top = (keyFn, label) => { const m = {}; recent.forEach(e => { const k = keyFn(e); m[k] = (m[k] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k, views]) => ({ [label]: k, views })); };
    const pages = top(e => e.page, 'page'); const referrers = top(e => e.ref, 'source'); const cities = top(e => { const key = (e.city && e.city !== 'Unknown' ? e.city + ', ' : '') + (e.country || ''); return key || 'Unknown'; }, 'city');
    const c = db0.websiteConfig; return json(200, { ok: true, config: { websiteUrl: c.websiteUrl || '', trackingId: c.trackingId || '' }, analytics: { pageViews: recent.length, uniqueVisitors: uniq, daily, pages, referrers, cities }, days: 30 });
  }
  return fail(400, 'Unknown action: ' + action);
}
exports.handler = async (event) => {
  try {
    requireSecrets();
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }, body: '' };
    if (event.httpMethod !== 'POST') return fail(405, 'Use POST');
    let raw = event.body || ''; if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8');
    if (raw.length > MAX_BODY) return fail(413, 'Request too large');
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { return fail(400, 'Invalid JSON'); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Invalid request');
    if (typeof connectLambda === 'function') await connectLambda(event);
    return await handle(event, body);
  } catch (e) { if (e instanceof HttpError) return fail(e.code, e.message); console.error(e); return fail(500, 'Server error'); }
};

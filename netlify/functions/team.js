const { getStore, connectLambda } = require('@netlify/blobs');
const crypto = require('crypto');

const SESSION_SECRET = process.env.SKYLINE_SESSION_SECRET || 'q8Zr4TnV2xLp7WdK9mBc3YfH6sGa5JeU1oRt';
const ADMIN_SECRET = process.env.SKYLINE_ADMIN_SECRET;
const VAT_RATE = Number(process.env.SKYLINE_VAT_RATE || 0.15);
const TRIAL_DAYS = Number(process.env.SKYLINE_TRIAL_DAYS === undefined ? 7 : process.env.SKYLINE_TRIAL_DAYS);
const DAY = 24 * 60 * 60 * 1000;
const SETUP_MSG = 'Server setup incomplete: set SKYLINE_SESSION_SECRET to a random secret of at least 32 characters.';

const json = (statusCode, body, extraHeaders={}) => ({
  statusCode,
  headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extraHeaders},
  body: JSON.stringify(body)
});
const todayISO = () => new Date().toISOString().slice(0,10);
const id = () => crypto.randomBytes(16).toString('hex');
const clean = s => String(s || '').trim();
const key = s => clean(s).toLowerCase();
function hashPin(pin, salt=crypto.randomBytes(16).toString('hex')) {
  const hash=crypto.scryptSync(String(pin),salt,64).toString('hex');
  return {salt,hash};
}
function verifyPin(pin, cred) {
  if(!cred || !cred.salt || !cred.hash) return false;
  const got=crypto.scryptSync(String(pin),cred.salt,64);
  const expected=Buffer.from(cred.hash,'hex');
  return got.length===expected.length && crypto.timingSafeEqual(got,expected);
}
function sign(payload) {
  if(!SESSION_SECRET || SESSION_SECRET.length<32) throw new Error(SETUP_MSG);
  const data=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig=crypto.createHmac('sha256',SESSION_SECRET).update(data).digest('base64url');
  return data+'.'+sig;
}
function readToken(event) {
  const h=event.headers.authorization||event.headers.Authorization||'';
  const token=h.startsWith('Bearer ')?h.slice(7):'';
  if(!token || !SESSION_SECRET || SESSION_SECRET.length<32) return null;
  const [data,sig]=token.split('.');
  if(!data||!sig) return null;
  const expected=crypto.createHmac('sha256',SESSION_SECRET).update(data).digest();
  let got; try{got=Buffer.from(sig,'base64url')}catch{return null}
  if(got.length!==expected.length || !crypto.timingSafeEqual(got,expected)) return null;
  try { const p=JSON.parse(Buffer.from(data,'base64url').toString()); if(!p.exp||p.exp<Date.now()) return null; return p; } catch{return null}
}
function getRegistry(){return getStore('skyline-registry')}
function getBusinessStore(businessId){return getStore('skyline-biz-'+businessId)}
async function loadBusiness(businessId) {
  const store=getBusinessStore(businessId);
  const db=await store.get('data',{type:'json'});
  if(!db) throw new Error('Business workspace not found');
  return {store,db};
}
function publicUser(u){return {id:u.id,name:u.name,role:u.role}}
function validText(s,max=120){s=clean(s);return s.length>0&&s.length<=max}

// ---- Subscription helpers ----
// paidUntil is set by you (admin). Older businesses without it get a trial from their creation date.
function untilOf(b){
  if(b.paidUntil) return Date.parse(b.paidUntil);
  return Date.parse(b.createdAt)+TRIAL_DAYS*DAY;
}
function subState(b){
  if(b.status==='suspended') return 'suspended';
  return untilOf(b)>Date.now()?'active':'expired';
}
function subInfo(b){
  return {state:subState(b),paidUntil:new Date(untilOf(b)).toISOString()};
}
function isAdmin(body){
  if(!ADMIN_SECRET || ADMIN_SECRET.length<16) return false;
  const a=crypto.createHash('sha256').update(String(body.adminSecret||'')).digest();
  const b=crypto.createHash('sha256').update(ADMIN_SECRET).digest();
  return crypto.timingSafeEqual(a,b);
}
const refKeyOf = ref => 'payref:'+String(ref).toUpperCase().replace(/[^A-Z0-9]/g,'');

exports.handler = async event => {
  try { if(typeof connectLambda==='function') connectLambda(event); } catch(e) { console.error('connectLambda failed',e); }
  if(event.httpMethod==='OPTIONS') return {statusCode:204,headers:{'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'POST, OPTIONS'}};
  if(event.httpMethod!=='POST') return json(405,{error:'Use POST for API requests.'});
  let body;
  try{body=JSON.parse(event.body||'{}')}catch{return json(400,{error:'Invalid JSON request.'})}
  const action=body.action;
  try {
    // ================= ADMIN (system owner) =================
    // Admin can see business names, codes, subscription status and payment codes only.
    // Admin can NOT read any business's sales, stock or users.
    if(typeof action==='string' && action.startsWith('admin')) {
      if(!ADMIN_SECRET || ADMIN_SECRET.length<16) return json(500,{error:'Admin not set up: add SKYLINE_ADMIN_SECRET (16+ characters) in Netlify.'});
      if(!isAdmin(body)) return json(401,{error:'Wrong admin secret.'});
      const registry=getRegistry();

      if(action==='adminList') {
        const {blobs}=await registry.list({prefix:'business:'});
        const items=(await Promise.all(blobs.map(b=>registry.get(b.key,{type:'json'})))).filter(Boolean);
        const businesses=items.map(b=>({code:b.code,name:b.name,createdAt:b.createdAt,status:b.status||'active',state:subState(b),paidUntil:new Date(untilOf(b)).toISOString(),hasPending:!!b.pendingPaymentId}));
        businesses.sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
        return json(200,{businesses});
      }
      if(action==='adminPayments') {
        const {blobs}=await registry.list({prefix:'payment:'});
        const all=(await Promise.all(blobs.map(b=>registry.get(b.key,{type:'json'})))).filter(Boolean);
        const pending=all.filter(p=>p.status==='pending').sort((a,b)=>String(a.submittedAt).localeCompare(String(b.submittedAt)));
        return json(200,{payments:pending});
      }
      if(action==='adminApprove') {
        const pay=await registry.get('payment:'+clean(body.paymentId),{type:'json'});
        if(!pay || pay.status!=='pending') return json(404,{error:'Pending payment not found.'});
        const months=Math.min(12,Math.max(1,Math.floor(Number(body.months)||1)));
        const biz=await registry.get('business:'+pay.businessCode,{type:'json'});
        if(!biz) return json(404,{error:'Business not found.'});
        const base=Math.max(Date.now(),untilOf(biz));
        biz.paidUntil=new Date(base+months*30*DAY).toISOString();
        biz.pendingPaymentId=null;
        pay.status='approved'; pay.approvedAt=new Date().toISOString(); pay.months=months;
        await registry.setJSON('business:'+biz.code,biz);
        await registry.setJSON('payment:'+pay.id,pay);
        return json(200,{ok:true,paidUntil:biz.paidUntil});
      }
      if(action==='adminReject') {
        const pay=await registry.get('payment:'+clean(body.paymentId),{type:'json'});
        if(!pay || pay.status!=='pending') return json(404,{error:'Pending payment not found.'});
        pay.status='rejected'; pay.rejectedAt=new Date().toISOString();
        const biz=await registry.get('business:'+pay.businessCode,{type:'json'});
        if(biz){biz.pendingPaymentId=null;await registry.setJSON('business:'+biz.code,biz);}
        await registry.delete(refKeyOf(pay.reference)); // lets them resubmit a corrected code
        await registry.setJSON('payment:'+pay.id,pay);
        return json(200,{ok:true});
      }
      if(action==='adminSuspend' || action==='adminActivate') {
        const code=clean(body.code).toUpperCase();
        const biz=await registry.get('business:'+code,{type:'json'});
        if(!biz) return json(404,{error:'Business not found.'});
        biz.status=action==='adminSuspend'?'suspended':'active';
        await registry.setJSON('business:'+code,biz);
        return json(200,{ok:true,status:biz.status});
      }
      if(action==='adminExtend') {
        const code=clean(body.code).toUpperCase();
        const days=Math.min(366,Math.max(1,Math.floor(Number(body.days)||30)));
        const biz=await registry.get('business:'+code,{type:'json'});
        if(!biz) return json(404,{error:'Business not found.'});
        biz.paidUntil=new Date(Math.max(Date.now(),untilOf(biz))+days*DAY).toISOString();
        await registry.setJSON('business:'+code,biz);
        return json(200,{ok:true,paidUntil:biz.paidUntil});
      }
      return json(400,{error:'Unknown admin action.'});
    }

    // ================= PUBLIC: register / login =================
    if(action==='register') {
      const businessName=clean(body.businessName), ownerName=clean(body.ownerName), pin=String(body.pin||'');
      if(!validText(businessName)||!validText(ownerName)||pin.length<8||pin.length>200) return json(400,{error:'Enter a business name, owner name, and password of 8–200 characters.'});
      const registry=getRegistry();
      const code=crypto.randomBytes(5).toString('hex').toUpperCase();
      const businessId=id(), userId=id();
      const cred=hashPin(pin);
      const createdAt=new Date().toISOString();
      const record={id:businessId,code,name:businessName,createdAt,status:'active',paidUntil:new Date(Date.now()+TRIAL_DAYS*DAY).toISOString(),pendingPaymentId:null};
      // Registry contains only lookup metadata; business records live in a separate store.
      await registry.setJSON('business:'+code,record);
      const db={stock:[],sales:[],users:[{id:userId,name:ownerName,role:'owner',credential:cred,createdAt}],closes:[],lastTake:null,clients:{}};
      await getBusinessStore(businessId).setJSON('data',db);
      const token=sign({sub:userId,biz:businessId,code,role:'owner',exp:Date.now()+12*60*60*1000});
      return json(201,{token,business:{id:businessId,code,name:businessName},user:{id:userId,name:ownerName,role:'owner'},subscription:subInfo(record)});
    }
    if(action==='login') {
      const code=clean(body.businessCode).toUpperCase(), name=clean(body.name), pin=String(body.pin||'');
      if(!code||!name||!pin) return json(400,{error:'Enter business code, username, and password.'});
      const registry=getRegistry(), business=await registry.get('business:'+code,{type:'json'});
      if(!business) return json(401,{error:'Invalid business code or login details.'});
      const {db}=await loadBusiness(business.id);
      const user=db.users.find(u=>key(u.name)===key(name));
      if(!user||!verifyPin(pin,user.credential)) return json(401,{error:'Invalid business code or login details.'});
      if(business.status==='suspended') return json(403,{error:'This business account is suspended. Please contact support.',suspended:true});
      const token=sign({sub:user.id,biz:business.id,code:business.code,role:user.role,exp:Date.now()+12*60*60*1000});
      return json(200,{token,business:{id:business.id,code:business.code,name:business.name},user:publicUser(user),subscription:subInfo(business)});
    }

    // ================= LOGGED-IN actions =================
    const session=readToken(event);
    if(!session) return json(401,{error:'Session missing or expired. Please log in again.'});
    const {store,db}=await loadBusiness(session.biz);
    const user=db.users.find(u=>u.id===session.sub);
    if(!user || user.role!==session.role) return json(401,{error:'Session is no longer valid. Please log in again.'});
    const isOwner=user.role==='owner', canManage=isOwner||user.role==='manager';
    const registry=getRegistry();
    const business=await registry.get('business:'+session.code,{type:'json'});
    if(!business || business.id!==session.biz) return json(401,{error:'Business session is invalid. Please log in again.'});
    const sub=subInfo(business);
    if(sub.state==='suspended') return json(403,{error:'This business account is suspended. Please contact support.',suspended:true});

    if(action==='logout') return json(200,{ok:true});

    // Allowed even when the subscription has expired, so they can pay and unlock.
    if(action==='status') {
      let pending=null;
      if(business.pendingPaymentId){
        const p=await registry.get('payment:'+business.pendingPaymentId,{type:'json'});
        if(p && p.status==='pending') pending={reference:p.reference,submittedAt:p.submittedAt};
      }
      return json(200,{business:{id:business.id,code:business.code,name:business.name},subscription:sub,pendingPayment:pending});
    }
    if(action==='submitPayment') {
      if(!isOwner) return json(403,{error:'Only the business owner can submit a payment.'});
      const ref=clean(body.reference).toUpperCase().slice(0,60);
      if(ref.length<6) return json(400,{error:'Enter the full EcoCash confirmation code.'});
      if(business.pendingPaymentId){
        const existing=await registry.get('payment:'+business.pendingPaymentId,{type:'json'});
        if(existing && existing.status==='pending') return json(409,{error:'You already have a payment waiting for approval.'});
      }
      const refKey=refKeyOf(ref);
      if(await registry.get(refKey,{type:'json'})) return json(409,{error:'That EcoCash code has already been used.'});
      const pid=id();
      await registry.setJSON('payment:'+pid,{id:pid,businessCode:business.code,businessName:business.name,reference:ref,status:'pending',submittedAt:new Date().toISOString()});
      await registry.setJSON(refKey,{paymentId:pid});
      business.pendingPaymentId=pid;
      await registry.setJSON('business:'+business.code,business);
      return json(200,{ok:true,message:'Payment submitted. You will be unlocked once it is confirmed.'});
    }

    // Everything below needs an active subscription.
    if(sub.state==='expired') return json(402,{error:'Subscription expired. Please pay to continue.',locked:true,paidUntil:sub.paidUntil});

    if(action==='getData') {
      const safeDb={...db,users:db.users.map(publicUser)};
      delete safeDb.clients;
      delete safeDb.stockTakeLog;
      if(!canManage) {
        // Salespeople only get what they need to sell: no buy prices, no other
        // people's sales, no day closes, no team list.
        safeDb.stock=db.stock.map(s=>({id:s.id,name:s.name,qtyInitial:s.qtyInitial,qtyCurrent:s.qtyCurrent,sell:s.sell}));
        safeDb.sales=db.sales.filter(s=>s.userId===user.id);
        safeDb.closes=[];
        safeDb.users=[publicUser(user)];
      }
      return json(200,{business,user:publicUser(user),db:safeDb,subscription:sub});
    }
    // owner/business metadata is retrieved from registry using this business ID, not client input
    if(action==='addUser') {
      if(!isOwner) return json(403,{error:'Only the business owner can add team members.'});
      const name=clean(body.name), pin=String(body.pin||''), role=body.role==='manager'?'manager':'sales';
      if(!validText(name,80)||pin.length<8||pin.length>200) return json(400,{error:'Username is required and password must be 8–200 characters.'});
      if(db.users.some(u=>key(u.name)===key(name))) return json(409,{error:'That username already exists in this business.'});
      db.users.push({id:id(),name,role,credential:hashPin(pin),createdAt:new Date().toISOString()});
      await store.setJSON('data',db);
      return json(200,{ok:true});
    }
    if(action==='addStock') {
      if(!canManage) return json(403,{error:'Only an owner or manager can add stock.'});
      const name=clean(body.name),qty=Number(body.qty),buy=Number(body.buy),sell=Number(body.sell);
      if(!validText(name,100)||!Number.isSafeInteger(qty)||qty<0||!Number.isFinite(buy)||buy<0||!Number.isFinite(sell)||sell<0) return json(400,{error:'Enter a valid item, quantity, buy price, and selling price.'});
      db.stock.push({id:id(),name,qtyInitial:qty,qtyCurrent:qty,buy,sell,createdAt:new Date().toISOString()});
      await store.setJSON('data',db); return json(200,{ok:true});
    }
    if(action==='sale') {
      const itemId=clean(body.itemId),qty=Number(body.qty);
      if(!Number.isSafeInteger(qty)||qty<1) return json(400,{error:'Quantity must be a positive whole number.'});
      const st=db.stock.find(s=>s.id===itemId);
      if(!st) return json(404,{error:'Stock item not found in your business.'});
      if(st.qtyCurrent<qty) return json(409,{error:'Not enough stock available.'});
      const paymentRef=clean(body.paymentRef);
      if(paymentRef && db.sales.some(s=>key(s.paymentRef)===key(paymentRef))) return json(409,{error:'That payment reference has already been used in this business.'});
      const netCents=Math.round(st.sell*qty*100),vatCents=Math.round(netCents*VAT_RATE),totalCents=netCents+vatCents;
      const now=new Date();
      const rec={id:id(),receipt:'R'+crypto.randomBytes(5).toString('hex').toUpperCase(),businessId:session.biz,date:todayISO(),time:now.toISOString(),userId:user.id,userName:user.name,item:st.name,itemId:st.id,qty,customer:clean(body.customer).slice(0,120),tin:clean(body.tin).slice(0,80),paymentRef,netCents,vatCents,totalCents,net:netCents/100,vat:vatCents/100,total:totalCents/100};
      st.qtyCurrent-=qty;db.sales.unshift(rec);await store.setJSON('data',db);return json(200,{ok:true,receipt:rec.receipt});
    }
    if(action==='closeDay') {
      if(!canManage) return json(403,{error:'Only an owner or manager can submit a day close.'});
      const handed=Number(body.handed);
      if(!Number.isFinite(handed)||handed<0) return json(400,{error:'Enter a valid non-negative amount handed in.'});
      const today=todayISO(),sales=db.sales.filter(s=>s.date===today),previous=db.closes.filter(c=>c.date===today).reduce((a,c)=>a+c.handed,0);
      const expected=sales.reduce((a,s)=>a+s.total,0)-previous,shortage=expected-handed;
      db.closes.unshift({id:id(),date:today,userId:user.id,userName:user.name,expected,handed,shortage,time:new Date().toISOString()});
      await store.setJSON('data',db);return json(200,{ok:true,shortage,expected});
    }
    if(action==='stockTake') {
      if(!canManage) return json(403,{error:'Only an owner or manager can perform a stock take.'});
      if(!body.counts||typeof body.counts!=='object'||Array.isArray(body.counts)) return json(400,{error:'Invalid stock count data.'});
      const variances=[];
      for(const s of db.stock){if(Object.prototype.hasOwnProperty.call(body.counts,s.id)){const real=Number(body.counts[s.id]);if(!Number.isSafeInteger(real)||real<0)return json(400,{error:'Stock counts must be non-negative whole numbers.'});const diff=s.qtyCurrent-real;if(diff!==0)variances.push({item:s.name,system:s.qtyCurrent,actual:real,difference:diff});s.qtyCurrent=real;}}
      db.lastTake=todayISO();db.stockTakeLog=db.stockTakeLog||[];db.stockTakeLog.unshift({date:todayISO(),userName:user.name,variances});await store.setJSON('data',db);return json(200,{ok:true,variances});
    }
    if(action==='report') {
      if(!canManage) return json(403,{error:'Only an owner or manager can view reports.'});
      const month=clean(body.month);
      if(!/^\d{4}-\d{2}$/.test(month)) return json(400,{error:'Use a valid report month.'});
      const sales=db.sales.filter(s=>s.date.startsWith(month));
      return json(200,{month,count:sales.length,net:sales.reduce((a,s)=>a+s.net,0),vat:sales.reduce((a,s)=>a+s.vat,0),total:sales.reduce((a,s)=>a+s.total,0)});
    }
    return json(400,{error:'Unknown action.'});
  } catch(err) {
    console.error('Skyline team function error:',err);
    return json(500,{error:err.message===SETUP_MSG?err.message:'Server error. Check Netlify function logs.'});
  }
};

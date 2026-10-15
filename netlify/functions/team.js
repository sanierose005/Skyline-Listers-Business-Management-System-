const { getStore } = require('@netlify/blobs');
const crypto = require('crypto');

const SESSION_SECRET = process.env.SKYLINE_SESSION_SECRET;
const VAT_RATE = Number(process.env.SKYLINE_VAT_RATE || 0.15);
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
  if(!SESSION_SECRET || SESSION_SECRET.length<32) throw new Error('Server setup incomplete: set SKYLINE_SESSION_SECRET to a random secret of at least 32 characters.');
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
exports.handler = async event => {
  if(event.httpMethod==='OPTIONS') return {statusCode:204,headers:{'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'POST, OPTIONS'}};
  if(event.httpMethod!=='POST') return json(405,{error:'Use POST for API requests.'});
  let body;
  try{body=JSON.parse(event.body||'{}')}catch{return json(400,{error:'Invalid JSON request.'})}
  const action=body.action;
  try {
    if(action==='register') {
      const businessName=clean(body.businessName), ownerName=clean(body.ownerName), pin=String(body.pin||'');
      if(!validText(businessName)||!validText(ownerName)||pin.length<8||pin.length>200) return json(400,{error:'Enter a business name, owner name, and password of 8–200 characters.'});
      const registry=getRegistry();
      const code=crypto.randomBytes(5).toString('hex').toUpperCase();
      const businessId=id(), userId=id();
      const cred=hashPin(pin);
      const record={id:businessId,code,name:businessName,createdAt:new Date().toISOString()};
      // Registry contains only lookup metadata; business records live in a separate store.
      await registry.setJSON('business:'+code,record);
      const db={stock:[],sales:[],users:[{id:userId,name:ownerName,role:'owner',credential:cred,createdAt:new Date().toISOString()}],closes:[],lastTake:null,clients:{}};
      await getBusinessStore(businessId).setJSON('data',db);
      const token=sign({sub:userId,biz:businessId,code,role:'owner',exp:Date.now()+12*60*60*1000});
      return json(201,{token,business:{id:businessId,code,name:businessName},user:{id:userId,name:ownerName,role:'owner'}});
    }
    if(action==='login') {
      const code=clean(body.businessCode).toUpperCase(), name=clean(body.name), pin=String(body.pin||'');
      if(!code||!name||!pin) return json(400,{error:'Enter business code, username, and password.'});
      const registry=getRegistry(), business=await registry.get('business:'+code,{type:'json'});
      if(!business) return json(401,{error:'Invalid business code or login details.'});
      const {db}=await loadBusiness(business.id);
      const user=db.users.find(u=>key(u.name)===key(name));
      if(!user||!verifyPin(pin,user.credential)) return json(401,{error:'Invalid business code or login details.'});
      const token=sign({sub:user.id,biz:business.id,code:business.code,role:user.role,exp:Date.now()+12*60*60*1000});
      return json(200,{token,business:{id:business.id,code:business.code,name:business.name},user:publicUser(user)});
    }
    const session=readToken(event);
    if(!session) return json(401,{error:'Session missing or expired. Please log in again.'});
    const {store,db}=await loadBusiness(session.biz);
    const user=db.users.find(u=>u.id===session.sub);
    if(!user || user.role!==session.role) return json(401,{error:'Session is no longer valid. Please log in again.'});
    const isOwner=user.role==='owner', canManage=isOwner||user.role==='manager';
    if(action==='logout') return json(200,{ok:true});
    if(action==='getData') {
      const business=await getRegistry().get('business:'+session.code,{type:'json'});
      if(!business || business.id!==session.biz) return json(401,{error:'Business session is invalid. Please log in again.'});
      const safeDb={...db,users:db.users.map(publicUser)};
      delete safeDb.clients;
      return json(200,{business,user:publicUser(user),db:safeDb});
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
      const month=clean(body.month);
      if(!/^\d{4}-\d{2}$/.test(month)) return json(400,{error:'Use a valid report month.'});
      const sales=db.sales.filter(s=>s.date.startsWith(month));
      return json(200,{month,count:sales.length,net:sales.reduce((a,s)=>a+s.net,0),vat:sales.reduce((a,s)=>a+s.vat,0),total:sales.reduce((a,s)=>a+s.total,0)});
    }
    return json(400,{error:'Unknown action.'});
  } catch(err) {
    console.error('Skyline team function error:',err);
    return json(500,{error:err.message==='Server setup incomplete: set SKYLINE_SESSION_SECRET to a random secret of at least 32 characters.'?err.message:'Server error. Check Netlify function logs.'});
  }
};

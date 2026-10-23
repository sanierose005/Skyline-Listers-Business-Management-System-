<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Skyline Listers | Business Manager</title>
<script src="https://cdn.tailwindcss.com"></script>
<script src="https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js"></script>
<style>
body{background:#09090b;color:#f4f4f5}
input,select,textarea{color:white}
.card{background:#18181b;border:1px solid #3f3f46;border-radius:12px;padding:16px}
.btn{padding:10px 14px;border-radius:8px;font-weight:700}
.btn:disabled{opacity:.5;cursor:not-allowed}
.primary{background:#f97316;color:#111827}
.secondary{background:#27272a}
.green{background:#166534}
.red{background:#991b1b}
.hidden{display:none!important}
video{width:100%;max-height:260px;background:#000;border-radius:8px}
</style>
</head>
<body class="min-h-screen">
<header class="max-w-6xl mx-auto p-4 border-b border-orange-500 flex flex-wrap gap-3 justify-between items-center">
<div>
<h1 class="text-xl font-bold text-orange-400">Skyline Listers</h1>
<p class="text-xs text-zinc-400">Multi-business stock, sales, credit & reporting</p>
</div>
<div id="identity" class="text-sm text-zinc-300">Not signed in</div>
</header>

<main class="max-w-6xl mx-auto p-4">
<div id="auth" class="grid md:grid-cols-2 gap-4">
<section class="card">
<h2 class="text-lg font-bold text-orange-400 mb-3">Register a business</h2>
<p class="text-sm text-zinc-400 mb-3">Create a private workspace. Keep your business code and owner password safe.</p>
<form id="registerForm" class="space-y-3">
<input required id="regBusiness" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Business name">
<input required id="regOwner" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Owner name">
<input required id="regPin" minlength="8" type="password" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Owner password (8+ characters)">
<button class="btn primary w-full">Create private business</button>
</form>
<p id="regMsg" class="text-sm mt-3"></p>
</section>

<section class="card">
<h2 class="text-lg font-bold text-orange-400 mb-3">Business login</h2>
<form id="loginForm" class="space-y-3">
<input required id="loginCode" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Business code">
<input required id="loginName" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Your username">
<input required id="loginPin" type="password" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="Password">
<button class="btn primary w-full">Login</button>
</form>
<p id="loginMsg" class="text-sm mt-3"></p>
</section>
</div>

<div id="lock" class="hidden max-w-xl mx-auto">
<section class="card">
<h2 class="text-lg font-bold text-orange-400 mb-2">Subscription required</h2>
<p id="lockInfo" class="text-sm text-zinc-300 mb-3"></p>
<div id="payInfo" class="bg-zinc-900 rounded p-3 text-sm mb-3"></div>
<div id="lockPending" class="hidden bg-zinc-900 border border-orange-500 rounded p-3 text-sm mb-3"></div>
<form id="payForm" class="space-y-3">
<input required id="payRef" minlength="6" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="EcoCash confirmation code">
<button class="btn primary w-full">Submit payment code</button>
</form>
<p id="payMsg" class="text-sm mt-3"></p>
<button id="lockLogout" class="btn red mt-4">Log out</button>
</section>
</div>

<div id="app" class="hidden">
<div id="subBar" class="hidden text-sm mt-4 rounded p-3"></div>
<div id="syncStatus" class="text-sm mt-3"></div>
<button id="discardRejected" class="btn red mt-2 hidden" type="button">Discard rejected sales</button>

<div class="flex flex-wrap gap-2 my-4" id="tabs">
<button class="btn primary" data-tab="sales">Sell</button>
<button class="btn secondary" data-tab="stock">Stock</button>
<button class="btn secondary" data-tab="credit">Customer credit</button>
<button class="btn secondary" data-tab="close">Day close</button>
<button class="btn secondary" data-tab="analytics">Sales analytics</button>
<button class="btn secondary" data-tab="website">Website analytics</button>
<button class="btn secondary" data-tab="zimra">Reports / CSV</button>
<button class="btn secondary" data-tab="team">Team</button>
<button class="btn red ml-auto" id="logout">Log out</button>
</div>

<div id="notice" class="text-sm mb-3"></div>

<section id="panel-sales" class="panel card">
<h2 class="text-lg font-bold text-orange-400 mb-3">Record a sale</h2>
<div class="flex flex-wrap gap-2 mb-3">
<button id="scanBarcode" class="btn secondary" type="button">Scan barcode with phone</button>
<button id="stopScan" class="btn red hidden" type="button">Stop scanner</button>
</div>
<video id="barcodeVideo" class="hidden mb-3" playsinline></video>
<p id="scanMsg" class="text-sm text-zinc-400 mb-2"></p>

<form id="saleForm" class="grid sm:grid-cols-2 gap-3">
<select id="saleItem" required class="bg-black border border-zinc-700 rounded p-3"></select>
<input id="saleBarcode" class="bg-black border border-zinc-700 rounded p-3" placeholder="Barcode (optional)">
<input id="saleQty" required min="1" type="number" step="1" class="bg-black border border-zinc-700 rounded p-3" placeholder="Quantity">
<input id="customer" class="bg-black border border-zinc-700 rounded p-3" placeholder="Customer name (optional)">
<input id="customerPhone" class="bg-black border border-zinc-700 rounded p-3" placeholder="Customer WhatsApp number (e.g. 2637...)">
<input id="ecoCode" class="bg-black border border-zinc-700 rounded p-3" placeholder="Payment reference (optional)">
<input id="tin" class="bg-black border border-zinc-700 rounded p-3" placeholder="Customer/business TIN (optional)">
<label class="flex items-center gap-2 text-sm">
<input id="creditSale" type="checkbox"> Sell on credit
</label>
<input id="creditDue" type="date" class="bg-black border border-zinc-700 rounded p-3" title="Credit due date">
<label class="flex items-center gap-2 text-sm">
<input id="vatEnabled" type="checkbox" checked> Apply configured VAT
</label>
<div class="bg-zinc-900 rounded p-3 text-sm">
Available: <b id="available">—</b><br>
Net: <b id="netPreview">$0.00</b> · VAT: <b id="vatPreview">$0.00</b> · Total: <b id="totalPreview">$0.00</b>
</div>
<button id="saveSaleBtn" class="btn primary sm:col-span-2">Save sale</button>
</form>
<p class="text-xs text-zinc-400 mt-2">Sales made offline are queued on this device and submitted when the connection returns. VAT rate from SKYLINE_VAT_RATE.</p>
<div id="receiptActions" class="mt-3"></div>
</section>

<section id="panel-stock" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-3">Stock</h2>
<form id="stockForm" class="grid sm:grid-cols-5 gap-2 mb-4">
<input required id="itemName" class="bg-black border border-zinc-700 rounded p-2" placeholder="Item name">
<input required id="itemQty" min="0" type="number" class="bg-black border border-zinc-700 rounded p-2" placeholder="Opening qty">
<input required id="itemBuy" min="0" step=".01" type="number" class="bg-black border border-zinc-700 rounded p-2" placeholder="Buy price">
<input required id="itemSell" min="0" step=".01" type="number" class="bg-black border border-zinc-700 rounded p-2" placeholder="Selling price ex VAT">
<input id="itemBarcode" class="bg-black border border-zinc-700 rounded p-2" placeholder="Barcode (optional)">
<button class="btn primary sm:col-span-5">Add stock</button>
</form>
<div id="stockList" class="text-sm"></div>
<div class="border-t border-zinc-700 mt-5 pt-4">
<h3 class="font-bold mb-2">Stock take</h3>
<div id="takeList" class="space-y-2"></div>
<button id="saveTake" class="btn red mt-3">Save stock take</button>
</div>
</section>

<section id="panel-credit" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-3">Customer credit</h2>
<div id="creditList" class="space-y-3"></div>
</section>

<section id="panel-close" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-3">Day close</h2>
<p>Expected takings today: <b id="expected">$0.00</b></p>
<form id="closeForm" class="mt-3 flex flex-wrap gap-2">
<input required min="0" step=".01" type="number" id="handed" class="bg-black border border-zinc-700 rounded p-3" placeholder="Amount handed in">
<button class="btn primary">Submit day close</button>
</form>
<div id="closeList" class="mt-4 text-sm"></div>
</section>

<section id="panel-analytics" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-3">Business analytics</h2>
<div class="grid sm:grid-cols-4 gap-3" id="stats"></div>
<h3 class="font-bold mt-5 mb-2">Sales by employee</h3>
<div id="byPerson" class="text-sm"></div>
<h3 class="font-bold mt-5 mb-2">Recent sales</h3>
<div id="recentSales" class="text-sm overflow-auto"></div>
</section>

<section id="panel-website" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-2">Website performance analytics</h2>
<form id="websiteForm" class="grid sm:grid-cols-2 gap-2">
<input required type="url" id="websiteUrl" class="w-full bg-black border border-zinc-700 rounded p-3" placeholder="https://yourcompany.co.zw">
<button class="btn primary">Save this one website</button>
</form>
<p id="websiteMsg" class="text-sm mt-2"></p>
<textarea id="trackingSnippet" readonly rows="5" class="w-full bg-black border border-zinc-700 rounded p-3 mt-2 text-xs"></textarea>
<button id="copyTracking" type="button" class="btn secondary mt-2">Copy tracking code</button>
<div id="websiteStats" class="mt-4"></div>
</section>

<section id="panel-zimra" class="panel card hidden">
<h2 class="text-lg font-bold text-green-400 mb-3">Monthly sales summary</h2>
<div class="flex gap-2 flex-wrap">
<input id="month" type="month" class="bg-black border border-zinc-700 rounded p-2">
<button id="generateReport" class="btn green">Generate report</button>
<button id="downloadCsv" class="btn green">Download CSV</button>
</div>
<div id="reportSummary" class="mt-4"></div>
</section>

<section id="panel-team" class="panel card hidden">
<h2 class="text-lg font-bold text-orange-400 mb-3">Team management</h2>
<form id="teamForm" class="grid sm:grid-cols-3 gap-2">
<input required id="teamName" class="bg-black border border-zinc-700 rounded p-2" placeholder="Username">
<input required minlength="8" id="teamPin" type="password" class="bg-black border border-zinc-700 rounded p-2" placeholder="Temporary password">
<select id="teamRole" class="bg-black border border-zinc-700 rounded p-2">
<option value="sales">Salesperson</option>
<option value="manager">Manager</option>
</select>
<button class="btn primary sm:col-span-3">Add team member</button>
</form>
<div id="teamList" class="mt-4 text-sm"></div>
</section>
</div>
</main>

<script>
const API='/.netlify/functions/skyline', PAY_INFO='Pay $50 per month by EcoCash to: 0784061274. After paying, enter the confirmation code.';
const ROLE_TABS={owner:['sales','stock','credit','close','analytics','website','zimra','team'],manager:['sales','stock','credit','close','analytics','website','zimra'],sales:['sales']};
let token=localStorage.getItem('skyline_session')||'',state=null,activeTab='sales',lockTimer=null,scanner=null,lastReceipt=null,syncing=false;
const $=id=>document.getElementById(id), qkeyBase='skyline_queue_v2';
function qkey(){return state?.business?.code?qkeyBase+'_'+state.business.code:qkeyBase}
function show(id,on){$(id).classList.toggle('hidden',!on)}
function msg(id,text,ok=false){$(id).textContent=text;$(id).className='text-sm mt-3 '+(ok?'text-green-400':'text-red-400')}
function money(v){return '$'+Number(v||0).toFixed(2)}
function round2(v){return Math.round(Number(v||0)*100)/100}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function fmtDate(v){return new Date(v).toLocaleDateString([],{dateStyle:'medium'})}
function queued(){try{return JSON.parse(localStorage.getItem(qkey())||'[]')}catch{return []}}
function saveQueue(a){localStorage.setItem(qkey(),JSON.stringify(a));syncText()}
function syncText(){
$('syncStatus').textContent=navigator.onLine?'Online · queued sales: '+queued().length:'Offline · queued sales: '+queued().length+' (will sync when online)';
$('syncStatus').className='text-sm mt-3 '+(navigator.onLine?'text-green-400':'text-amber-300');
show('discardRejected',queued().some(x=>x.syncError))
}
async function request(action,data={},offlineOK=false){
if(!navigator.onLine&&offlineOK){let e=new Error('offline');e.network=true;throw e}
let r;
try{
r=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...data})})
}catch{
let e=new Error('Network error. Check your connection.');e.network=true;throw e
}
let j={};try{j=await r.json()}catch{}
if(!r.ok||j.error){
let e=new Error(j.error||'Request failed');e.locked=!!j.locked;e.suspended=!!j.suspended;e.status=r.status;e.auth=r.status===401;
if(token&&j.suspended)forceLogout('Account suspended. Contact support.');
else if(token&&j.locked)showLock();
else if(token&&e.auth&&!['login','register','logout'].includes(action))forceLogout('Your session has ended. Please log in again.');
throw e
}
return j
}
function forceLogout(t){stopLock();stopScanner();token='';localStorage.removeItem('skyline_session');state=null;showAuth();msg('loginMsg',t)}
function stopLock(){if(lockTimer){clearInterval(lockTimer);lockTimer=null}}
function showAuth(){show('auth',true);show('app',false);show('lock',false);$('identity').textContent='Not signed in'}
async function showLock(){
stopLock();show('auth',false);show('app',false);show('lock',true);$('payInfo').textContent=PAY_INFO;
await updateLock();if(!lockTimer)lockTimer=setInterval(updateLock,30000)
}
async function updateLock(){
try{
let s=await request('status');$('identity').textContent=s.business.name+' · locked';
if(s.subscription.state==='active'){stopLock();show('lock',false);await refresh();return}
$('lockInfo').textContent='Subscription ended '+fmtDate(s.subscription.paidUntil)+'. Your records remain saved.';
if(s.pendingPayment){$('lockPending').textContent='Payment '+s.pendingPayment.reference+' is awaiting approval.';$('lockPending').classList.remove('hidden');show('payForm',false)}
else{$('lockPending').classList.add('hidden');show('payForm',true)}
}catch{}
}
$('payForm').onsubmit=async e=>{
e.preventDefault();
try{await request('submitPayment',{reference:$('payRef').value.trim()});e.target.reset();msg('payMsg','Payment submitted; waiting for approval.',true);await updateLock()}
catch(x){msg('payMsg',x.message)}
};
function allowed(){return ROLE_TABS[state?.user?.role]||ROLE_TABS.sales}
function tab(t){
if(state&&!allowed().includes(t))t='sales';
if(t!=='sales')stopScanner();
activeTab=t;
document.querySelectorAll('.panel').forEach(e=>e.classList.add('hidden'));
$('panel-'+t).classList.remove('hidden');
document.querySelectorAll('[data-tab]').forEach(b=>b.className='btn '+(b.dataset.tab===t?'primary':'secondary'))
}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));

async function refresh(){
state=await request('getData');
render();
show('auth',false);
show('lock',false);
show('app',true);
stopLock();
$('identity').textContent=state.business.name+' · '+state.user.name+' ('+state.user.role+') · Code: '+state.business.code;
syncText();
if(navigator.onLine)syncQueue();
if(allowed().includes('website'))loadWebsiteConfig()
}

function render(){
const allowedTabs=allowed();
document.querySelectorAll('[data-tab]').forEach(b=>b.style.display=allowedTabs.includes(b.dataset.tab)?'':'none');
if(!allowedTabs.includes(activeTab))tab('sales');
const sub=state.subscription,days=Math.ceil((new Date(sub.paidUntil)-Date.now())/86400000);
show('subBar',true);
$('subBar').className='text-sm mt-4 rounded p-3 '+(days<=5?'bg-amber-900':'bg-zinc-900');
$('subBar').textContent='Subscription until '+fmtDate(sub.paidUntil)+' · '+days+' days left · Business Code: '+state.business.code;

const stock=state.db.stock||[],sales=state.db.sales||[],closes=state.db.closes||[];
const prevItem=$('saleItem').value;
$('saleItem').innerHTML=stock.map(s=>`<option value="${esc(s.id)}">${esc(s.name)} (${s.qtyCurrent} available) · ${money(s.sell)}</option>`).join('');
if(prevItem&&stock.some(s=>String(s.id)===prevItem))$('saleItem').value=prevItem;
$('stockList').innerHTML=stock.length?stock.map(s=>`<div class="border-b border-zinc-700 py-2">${esc(s.name)} · ${s.qtyCurrent}/${s.qtyInitial} · Buy ${money(s.buy)} · Sell ${money(s.sell)} · Barcode ${esc(s.barcode||'—')}</div>`).join(''):'No stock yet.';
$('takeList').innerHTML=stock.map(s=>`<label class="flex gap-3 items-center"><span class="flex-1">${esc(s.name)} (system ${s.qtyCurrent})</span><input data-count="${esc(s.id)}" min="0" type="number" class="bg-black border border-zinc-700 rounded p-2 w-28" placeholder="Actual"></label>`).join('');
const today=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Harare'}),todaySales=sales.filter(s=>s.date===today),expected=todaySales.reduce((a,s)=>a+Number(s.amountPaid||0),0);
$('expected').textContent=money(expected);
$('closeList').innerHTML=closes.slice(0,20).map(c=>`<div class="border-b border-zinc-700 py-2">${esc(c.date)} · ${esc(c.userName)} · expected ${money(c.expected)} · handed ${money(c.handed)} · variance ${money(c.shortage)}</div>`).join('');
const total=sales.reduce((a,s)=>a+s.total,0),short=closes.reduce((a,c)=>a+c.shortage,0),stockVal=stock.reduce((a,s)=>a+s.qtyCurrent*(s.buy||0),0);
$('stats').innerHTML=[['Sales',money(total)],['Day-close variance',money(short)],['Stock cost',money(stockVal)],['Transactions',String(sales.length)]].map(x=>`<div class="bg-zinc-900 rounded p-3"><div class="text-xs text-zinc-400">${x[0]}</div><b class="text-orange-400">${x[1]}</b></div>`).join('');
let people={};sales.forEach(s=>people[s.userName]=(people[s.userName]||0)+s.total);
$('byPerson').innerHTML=Object.keys(people).map(n=>`<div class="border-b border-zinc-700 py-2">${esc(n)} · ${money(people[n])}</div>`).join('')||'No sales yet.';
$('recentSales').innerHTML=sales.slice(0,50).map(s=>`<div class="border-b border-zinc-700 py-2">${esc(s.date)} · ${esc(s.userName)} · ${esc(s.item)} × ${s.qty} · ${money(s.total)} · ${s.credit?'CREDIT':'paid'} · ${esc(s.receipt)}</div>`).join('')||'No sales yet.';
$('teamList').innerHTML=(state.db.users||[]).map(u=>`<div class="border-b border-zinc-700 py-2">${esc(u.name)} · ${esc(u.role)}</div>`).join('');
renderCredits();updatePreview();syncText()
}
function calcTotals(item,qty,vatOn){const net=round2((item?item.sell:0)*qty),vat=vatOn?round2(net*Number(state?.vatRate??0.15)):0;return{net,vat,total:round2(net+vat)}}
function updatePreview(){
if(!state)return;
let s=state.db.stock.find(x=>String(x.id)===$('saleItem').value),q=Math.max(0,Number($('saleQty').value||0)),t=calcTotals(s,q,$('vatEnabled').checked);
$('available').textContent=s?s.qtyCurrent:'—';$('netPreview').textContent=money(t.net);$('vatPreview').textContent=money(t.vat);$('totalPreview').textContent=money(t.total)
}
$('saleItem').onchange=updatePreview;$('saleQty').oninput=updatePreview;$('vatEnabled').onchange=updatePreview;
function whatsapp(phone,text){let p=String(phone||'').replace(/[^\d]/g,'');if(p.startsWith('0'))p='263'+p.slice(1);if(!p)return '';return 'https://wa.me/'+p+'?text='+encodeURIComponent(text)}
function receiptText(s){return `${state.business.name}\nReceipt: ${s.receipt}\nDate: ${s.date}\nItem: ${s.item} x ${s.qty}\nNet: ${money(s.net)}\nVAT: ${money(s.vat)}\nTOTAL: ${money(s.total)}\n${s.credit?'Credit sale. Outstanding: '+money(s.balanceDue):'Thank you!'}`}
function renderCredits(){
let credits=(state.db.sales||[]).filter(s=>s.credit&&Number(s.balanceDue)>0);
$('creditList').innerHTML=credits.length?credits.map(s=>`<div class="border border-zinc-700 rounded p-3" data-sale="${esc(s.id)}"><b>${esc(s.customer||'Customer')}</b> · ${esc(s.item)} · Receipt ${esc(s.receipt)}<p class="text-sm">Due ${esc(s.dueDate||'not set')} · Outstanding <b>${money(s.balanceDue)}</b></p><div class="flex flex-wrap gap-2 mt-2"><input class="bg-black border border-zinc-700 rounded p-2 w-32" type="number" min=".01" max="${Number(s.balanceDue)}" step=".01" data-payamount placeholder="Payment amount"><button class="btn green" data-act="pay">Record payment</button><button class="btn secondary" data-act="remind">WhatsApp reminder</button></div></div>`).join(''):'No outstanding credit balances.'
}
$('creditList').onclick=async e=>{
const btn=e.target.closest('button[data-act]');if(!btn)return;
const card=btn.closest('[data-sale]'),sid=card.dataset.sale;
if(btn.dataset.act==='pay'){
const amount=Number(card.querySelector('[data-payamount]').value);if(!(amount>0)){alert('Enter amount');return}
btn.disabled=true;try{await request('creditPayment',{saleId:sid,amount});await refresh();tab('credit')}catch(x){alert(x.message);btn.disabled=false}
}else{
let s=state.db.sales.find(x=>String(x.id)===sid);if(!s)return;
let text=`Hello ${s.customer||'customer'}, outstanding balance for receipt ${s.receipt} is ${money(s.balanceDue)}. From ${state.business.name}.`;
let url=whatsapp(s.customerPhone,text);if(!url){alert('No WhatsApp number');return}window.open(url,'_blank','noopener')
}
};
async function syncQueue(){
if(syncing||!navigator.onLine||!token||!state)return;let a=queued();if(!a.length){syncText();return}syncing=true;let keep=[],rejected=[];
try{for(let i=0;i<a.length;i++){const item=a[i];try{await request('sale',{...item,offlineSync:true})}catch(e){if(e.network||e.locked||e.suspended||e.auth||(e.status||0)>=500){keep.push(...a.slice(i));break}keep.push({...item,syncError:e.message});rejected.push(e.message)}}saveQueue(keep);if(keep.length!==a.length){try{state=await request('getData');render()}catch{}}if(rejected.length)$('notice').textContent=rejected.length+' queued sale(s) rejected: '+rejected[0]}finally{syncing=false}
}
window.addEventListener('online',()=>{syncText();syncQueue()});window.addEventListener('offline',syncText);
$('discardRejected').onclick=()=>{if(!confirm('Remove rejected?'))return;saveQueue(queued().filter(x=>!x.syncError))};

$('registerForm').onsubmit=async e=>{
e.preventDefault();
try{
let j=await request('register',{businessName:$('regBusiness').value.trim(),ownerName:$('regOwner').value.trim(),pin:$('regPin').value});
token=j.token;
localStorage.setItem('skyline_session',token);
localStorage.setItem('skyline_last_code', j.business.code);
localStorage.setItem('skyline_last_name', j.business.name);
$('loginCode').value=j.business.code;
// SHOW BIG MODAL WITH CODE
let modal=document.createElement('div');
modal.id='codeModal';
modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.92);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
modal.innerHTML=`<div style="background:#18181b;border:2px solid #f97316;border-radius:16px;padding:24px;max-width:400px;width:100%;text-align:center">
<h2 style="color:#f97316;font-weight:800;font-size:22px">Business Created!</h2>
<p style="font-size:13px;color:#aaa;margin-top:6px">SAVE THIS CODE - You need it to login</p>
<div style="background:#000;border:1px solid #f97316;border-radius:10px;padding:16px;margin:16px 0">
<p style="font-size:11px;color:#888">YOUR BUSINESS CODE</p>
<b style="font-size:36px;letter-spacing:5px;color:#fff">${j.business.code}</b>
<div style="margin-top:8px;font-size:14px;color:#ccc">${esc(j.business.name)}</div>
</div>
<button id="copyBtn" style="background:#f97316;color:#000;font-weight:800;padding:12px;width:100%;border-radius:8px">Copy Code</button>
<button id="closeBtn" style="background:#27272a;color:#fff;padding:12px;width:100%;border-radius:8px;margin-top:8px">I've Saved It - Continue</button>
<p style="font-size:11px;color:#666;margin-top:10px">EcoCash: 0784061274</p>
</div>`;
document.body.appendChild(modal);
document.getElementById('copyBtn').onclick=async()=>{ try{await navigator.clipboard.writeText(j.business.code); document.getElementById('copyBtn').textContent='Copied!';}catch{} };
document.getElementById('closeBtn').onclick=async()=>{ modal.remove(); await refresh(); };
}catch(x){msg('regMsg',x.message)}
};
$('loginForm').onsubmit=async e=>{
e.preventDefault();
try{
let j=await request('login',{businessCode:$('loginCode').value.trim(),name:$('loginName').value.trim(),pin:$('loginPin').value});
token=j.token;localStorage.setItem('skyline_session',token);await refresh()
}catch(x){if(!x.locked)msg('loginMsg',x.message)}
};
async function logoutNow(){if(token&&navigator.onLine){try{await Promise.race([request('logout'),new Promise(r=>setTimeout(r,4000))])}catch{}}stopLock();stopScanner();token='';localStorage.removeItem('skyline_session');state=null;showAuth()}
$('logout').onclick=logoutNow;$('lockLogout').onclick=logoutNow;
$('stockForm').onsubmit=async e=>{e.preventDefault();try{await request('addStock',{name:$('itemName').value.trim(),qty:Number($('itemQty').value),buy:Number($('itemBuy').value),sell:Number($('itemSell').value),barcode:$('itemBarcode').value.trim()});e.target.reset();await refresh();tab('stock')}catch(x){alert(x.message)}};
function queueSale(payload,item){let a=queued();a.push(payload);saveQueue(a);const t=calcTotals(item,payload.qty,payload.vatEnabled);$('receiptActions').innerHTML='<p class="text-amber-300">Queued ('+money(t.total)+') - will sync</p>'}
$('saleForm').onsubmit=async e=>{
e.preventDefault();let item=state?.db.stock.find(s=>String(s.id)===$('saleItem').value);if(!item){alert('Add stock first.');return}
const qty=Number($('saleQty').value);if(!Number.isInteger(qty)||qty<1){alert('Qty must be 1+');return}
if(navigator.onLine&&qty>Number(item.qtyCurrent)){alert('Only '+item.qtyCurrent+' available');return}
const form=e.target,btn=$('saveSaleBtn');
let payload={clientSaleId:crypto.randomUUID?crypto.randomUUID():String(Date.now())+'-'+Math.random(),itemId:item.id,qty,customer:$('customer').value.trim(),customerPhone:$('customerPhone').value.trim(),barcode:$('saleBarcode').value.trim(),paymentRef:$('ecoCode').value.trim(),tin:$('tin').value.trim(),credit:$('creditSale').checked,dueDate:$('creditDue').value,vatEnabled:$('vatEnabled').checked};
if(!navigator.onLine){queueSale(payload,item);form.reset();$('vatEnabled').checked=true;updatePreview();return}
btn.disabled=true;
try{let j=await request('sale',payload);form.reset();$('vatEnabled').checked=true;await refresh();tab('sales');$('notice').textContent='Sale saved. Receipt '+(j.sale?.receipt||'created')+'.';if(j.sale&&!j.duplicate){let s=j.sale,url=whatsapp(s.customerPhone,receiptText(s));$('receiptActions').innerHTML=`<p class="text-green-400">Receipt ${esc(s.receipt)} saved.</p>${url?`<a class="btn green inline-block mt-2" target="_blank" rel="noopener" href="${esc(url)}">Send receipt on WhatsApp</a>`:''}`}}catch(x){if(x.network){queueSale(payload,item);form.reset();$('vatEnabled').checked=true;updatePreview()}else alert(x.message)}finally{btn.disabled=false}
};
$('saveTake').onclick=async()=>{try{let counts={};document.querySelectorAll('[data-count]').forEach(i=>{if(i.value!=='')counts[i.dataset.count]=Number(i.value)});if(!Object.keys(counts).length){alert('Enter count');return}let r=await request('stockTake',{counts});await refresh();alert('Stock take saved. Variances: '+r.variances.length)}catch(x){alert(x.message)}};
$('closeForm').onsubmit=async e=>{e.preventDefault();try{let r=await request('closeDay',{handed:Number($('handed').value)});e.target.reset();await refresh();alert('Day close saved. Variance: '+money(r.close?.shortage))}catch(x){alert(x.message)}};
$('teamForm').onsubmit=async e=>{e.preventDefault();try{await request('addUser',{name:$('teamName').value.trim(),pin:$('teamPin').value,role:$('teamRole').value});e.target.reset();await refresh()}catch(x){alert(x.message)}};
let websiteConfig=null;
function trackerSnippet(config){
if(!config?.trackingId)return '';
const endpoint=location.origin+API;
return `<script>(function(){var sid=${JSON.stringify(config.trackingId)},endpoint=${JSON.stringify(endpoint)};var vid='';try{vid=localStorage.getItem('skyline_web_visitor')||'';if(!vid){vid=(crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random().toString(16).slice(2));localStorage.setItem('skyline_web_visitor',vid)}}catch(e){vid='session-'+Date.now()}var payload={action:'websiteTrack',trackingId:sid,visitorId:vid,page:location.pathname,title:document.title||'',referrer:document.referrer||''};try{navigator.sendBeacon(endpoint,new Blob([JSON.stringify(payload)],{type:'text/plain;charset=UTF-8'}))}catch(e){fetch(endpoint,{method:'POST',mode:'no-cors',body:JSON.stringify(payload),keepalive:true})}})();<\/script>`
}
async function loadWebsiteConfig(){
try{
let r=await request('websiteConfigGet');
websiteConfig=r.config||null;
$('websiteUrl').value=websiteConfig?.websiteUrl||'';
$('trackingSnippet').value=trackerSnippet(websiteConfig);
}catch(e){$('websiteMsg').textContent=e.message}
}
$('websiteForm').onsubmit=async e=>{
e.preventDefault();
try{
let r=await request('websiteConfigSave',{websiteUrl:$('websiteUrl').value.trim()});
websiteConfig=r.config;
$('trackingSnippet').value=trackerSnippet(websiteConfig);
msg('websiteMsg','Website saved. Copy tracking code.',true);
}catch(x){msg('websiteMsg',x.message)}
};
$('copyTracking').onclick=async()=>{
if(!$('trackingSnippet').value){msg('websiteMsg','Save website first.');return}
try{await navigator.clipboard.writeText($('trackingSnippet').value);msg('websiteMsg','Copied.',true)}catch{$('trackingSnippet').focus();$('trackingSnippet').select();}
};
$('loadWebsiteStats').onclick=async()=>{
if(!state)return;
try{let r=await request('websiteAnalytics');$('websiteStats').innerHTML=`<p>Views: ${r.analytics.pageViews} · Unique: ${r.analytics.uniqueVisitors}</p>`}catch(e){$('websiteStats').textContent=e.message}
};
$('scanBarcode').onclick=async()=>{
if(!navigator.mediaDevices?.getUserMedia||!window.ZXing){$('scanMsg').textContent='Camera unavailable.';return}
if(scanner)stopScanner();
try{
scanner=new ZXing.BrowserMultiFormatReader();
show('barcodeVideo',true);show('stopScan',true);
$('scanMsg').textContent='Point at barcode.';
await scanner.decodeFromVideoDevice(undefined,'barcodeVideo',(result)=>{
if(result){let code=result.getText();$('saleBarcode').value=code;let s=state?.db.stock.find(x=>x.barcode&&x.barcode===code);if(s){$('saleItem').value=s.id;$('scanMsg').textContent='Scanned: '+code}else $('scanMsg').textContent='Scanned: '+code+' (no match)';stopScanner();updatePreview()}
})
}catch{ $('scanMsg').textContent='Camera failed.'; stopScanner()}
};
function stopScanner(){if(scanner){try{scanner.reset()}catch{}scanner=null}show('barcodeVideo',false);show('stopScan',false)}
$('stopScan').onclick=stopScanner;
$('month').value=new Date().toLocaleDateString('en-CA',{timeZone:'Africa/Harare'}).slice(0,7);
window.addEventListener('storage',e=>{if(e.key&&e.key.startsWith(qkeyBase))syncText()});
(async()=>{syncText();if(token){try{await refresh()}catch(e){if(!e.locked&&!e.suspended&&!e.network){token='';localStorage.removeItem('skyline_session')}}}})();
</script>
</body>
</html>

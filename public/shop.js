'use strict';
let designs=[];
const sizes=['XS','S','M','L','XL','2XL','3XL'],cm=[[47,67,70],[50,69,72],[54,71,74],[58,73,76],[63,75,78],[69,77,80],[75,79,82]];
const $=s=>document.querySelector(s),escapeHTML=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=v=>new Intl.NumberFormat('th-TH',{style:'currency',currency:'THB'}).format(v);
let catalog={products:[],checkoutEnabled:false},user=null,hero=1,chosen='',back=false,coupon='',previewQuote=null,orderKey='',cart=[];
try{cart=JSON.parse(localStorage.getItem('wiiwave-bag')||'[]').filter(x=>typeof x.id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(x.id)&&sizes.includes(x.size)&&Number.isInteger(x.qty)&&x.qty>0)}catch{}
const product=id=>catalog.products.find(p=>String(p.id)===id),design=id=>designs.find(d=>d.id===id)||{id,name:'สินค้า '+id,image:'/icon.svg'};
function sync(){try{localStorage.setItem('wiiwave-bag',JSON.stringify(cart))}catch{};$('#count').textContent=cart.reduce((n,x)=>n+x.qty,0)}
function act(action,label,extra=''){return '<button type="button" class="outline" data-action="'+action+'" '+extra+'>'+label+'</button>'}
function panel(title,html){$('#heading').textContent=title;$('#content').innerHTML=html;if(!$('#panel').open)$('#panel').showModal();$('#panel').scrollTop=0}
function errorBox(msg){let e=$('#error');if(!e){e=document.createElement('p');e.id='error';$('#content').prepend(e)}e.className='warn';e.setAttribute('role','alert');e.textContent=msg;e.scrollIntoView({block:'nearest'})}
async function api(path,body){const res=await fetch('/api/'+path,{method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});let data;try{data=await res.json()}catch{throw Error('เชื่อมต่อระบบร้านค้าไม่ได้ กรุณาลองอีกครั้ง')}if(!res.ok||data.error)throw Error(data.error||'โหลดข้อมูลไม่สำเร็จ');return data}
function cards(){
 $('#cards').innerHTML=designs.length?designs.map(d=>'<button class="card" data-action="detail" data-id="'+escapeHTML(d.id)+'"><div class="card-image"><span class="card-label">'+escapeHTML(d.id)+'</span><img loading="lazy" src="'+escapeHTML(d.image)+'" alt="'+escapeHTML(d.name)+' ด้านหน้า"></div><div class="card-end"><strong>'+escapeHTML(d.name.toUpperCase())+'</strong><i class="swatch" style="background:'+escapeHTML(d.swatch)+'"></i></div><span class="sub">'+escapeHTML(d.accent)+' · '+(d.price>0?money(d.price):'รอเปิดจำหน่าย')+'</span></button>').join(''):'<p class="sub">ยังไม่มีสินค้าที่เปิดขาย</p>';
 $('.amount').textContent=String(designs.length).padStart(2,'0')+' PRODUCTS';
}
function setHero(){
 hero=designs.length?hero%designs.length:0;const d=designs[hero];
 $('#heroImg').hidden=!d;
 document.querySelectorAll('[data-action="prev"],[data-action="next"]').forEach(button=>button.disabled=designs.length<2);
 $('#heroTitle').textContent=d?d.name.toUpperCase():'รอพบสินค้าใหม่';
 if(d){$('#heroImg').src=d.image;$('#heroImg').alt=d.name+' / '+d.accent}
}
function detail(){
 const d=product(chosen);if(!d){panel('สินค้าไม่พร้อมจำหน่าย','<p>สินค้านี้ถูกนำออกจากหน้าร้านแล้ว</p>');return}
 panel(d.name,'<img class="detail-pic" src="'+escapeHTML(back&&d.backImage?d.backImage:d.image)+'" alt="'+(back?'ด้านหลัง':'ด้านหน้า')+'"><div class="pair"><span class="sub">'+escapeHTML(d.accent)+'</span>'+(d.backImage?act('flip',back?'ดูด้านหน้า':'ดูด้านหลัง'):'')+'</div><h3>'+escapeHTML(d.name)+'</h3><p class="product-description">'+escapeHTML(d.description)+'</p><p>'+(d.price?money(d.price):'รอยืนยันราคาจำหน่าย')+'</p><form data-form="add"><div class="pair"><label>ไซซ์</label>'+act('size','ตารางไซซ์')+'</div><select aria-label="ไซซ์" name="size">'+sizes.map(size=>'<option '+((d.sizes[size]||0)<1?'disabled':'')+'>'+size+'</option>').join('')+'</select><label>จำนวน<input name="qty" type="number" min="1" max="20" value="1" required></label><button class="primary wide" '+(!d.price||!Object.values(d.sizes).some(n=>n>0)?'disabled':'')+'>เพิ่มลงตะกร้า</button></form>')
}
function sizeChart(){panel('ตารางไซซ์','<p>ขนาดเสื้อตามแบบ (ซม.) วางเสื้อราบเพื่อเทียบกับเสื้อที่ใส่อยู่</p><table><thead><tr><th>ไซซ์</th><th>อกวัดราบ</th><th>ยาวหน้า</th><th>ยาวหลัง</th></tr></thead><tbody>'+sizes.map((s,i)=>'<tr><th>'+s+'</th>'+cm[i].map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table><p class="note">เป็นขนาดที่เสนอในแบบ รอยืนยันจากตัวอย่างผลิตจริง</p>'+act('returnDetail','กลับไปเลือกเสื้อ'))}
function bag(){panel('ตะกร้าของคุณ',cart.length?cart.map((x,i)=>'<div class="row cartline"><img src="'+escapeHTML(design(x.id).image)+'" alt=""><div class="sub"><b>'+escapeHTML(design(x.id).name)+'</b><br>'+x.size+' · '+x.qty+' ตัว<br>'+(product(x.id)?money(product(x.id).price*x.qty):'<span class="warn">สินค้านี้ไม่พร้อมขาย กรุณานำออกจากตะกร้า</span>')+'</div>'+act('minus','−','aria-label="ลดจำนวน" data-id="'+i+'"')+act('plus','+','aria-label="เพิ่มจำนวน" data-id="'+i+'"')+'</div>').join('')+'<h3>รวมค่าสินค้า '+money(cart.reduce((a,x)=>a+(product(x.id)?.price||0)*x.qty,0))+'</h3><p class="sub">ค่าส่งและส่วนลดแสดงในขั้นตอนถัดไป</p>'+(catalog.checkoutEnabled?'<button class="primary wide" data-action="checkout">ดำเนินการสั่งซื้อ →</button>':'<p class="note">ร้านอยู่ระหว่างเตรียมเปิดรับคำสั่งซื้อ</p>'):'<p>ตะกร้าของคุณยังว่างอยู่</p>'+act('shop','เลือกแบบเสื้อ'))}
let address={};
async function savedAddress(){if(user?.role==='member'&&!address.name){const saved=await api('address');address=saved.address||address}checkout()}
function field(name,label,extra='',value=''){return '<label>'+label+'<input name="'+name+'" '+extra+' value="'+escapeHTML(value)+'"></label>'}
function checkout(){panel('ข้อมูลจัดส่ง','<p class="sub">'+(user?'สั่งซื้อในนาม '+escapeHTML(user.email):'สั่งซื้อแบบลูกค้าทั่วไป · ไม่ต้องสมัครสมาชิก')+'</p><form data-form="quote">'+field('name','ชื่อผู้รับ','required maxlength="100" autocomplete="name"',address.name)+field('phone','โทรศัพท์','required type="tel" autocomplete="tel"',address.phone)+'<label>ที่อยู่จัดส่ง รวมแขวง/ตำบล เขต/อำเภอ และจังหวัด<textarea name="address" autocomplete="street-address" required>'+escapeHTML(address.address)+'</textarea></label>'+field('postcode','รหัสไปรษณีย์','required pattern="[0-9]{5}" inputmode="numeric" autocomplete="postal-code"',address.postcode)+(user?.role==='member'?'<label><input type="checkbox" name="saveAddress" value="yes"> บันทึกเป็นที่อยู่สำหรับครั้งถัดไป</label>':'')+field('coupon','โค้ดส่วนลด','maxlength="32"',coupon)+'<button class="primary">ตรวจสอบยอดสั่งซื้อ →</button></form>')}
function quoteView(q){panel('ตรวจสอบคำสั่งซื้อ','<p>'+escapeHTML(address.name)+' · '+escapeHTML(address.phone)+'<br>'+escapeHTML(address.address)+' '+escapeHTML(address.postcode)+'</p>'+cart.map(x=>'<div class="row">'+escapeHTML(design(x.id).name)+' / '+x.size+' × '+x.qty+'</div>').join('')+'<p>ค่าสินค้า '+money(q.subtotal)+'<br>ส่วนลด '+money(q.discount)+'<br>ค่าจัดส่ง '+money(q.shippingFee)+'</p><h3>ยอดชำระ '+money(q.total)+'</h3><div class="pair">'+act('checkout','แก้ไขที่อยู่')+act('order','ยืนยันและชำระเงิน')+'</div>')}
function account(register=false){if(user){panel('บัญชีของฉัน','<p>'+escapeHTML(user.email)+'</p><div class="pair">'+(user.role==='admin'?'<a class="outline" href="/admin">จัดการร้านค้า</a>':act('history','คำสั่งซื้อของฉัน'))+(user.role==='member'?act('password','เปลี่ยนรหัสผ่าน'):'')+act('logout','ออกจากระบบ')+'</div>');return}panel(register?'สมัครสมาชิก':'เข้าสู่ระบบ','<form data-form="'+(register?'register':'login')+'">'+field('email','อีเมล','required type="email" autocomplete="email"')+field('password','รหัสผ่าน','required type="password" '+(register?'minlength="12" autocomplete="new-password"':'autocomplete="current-password"'))+(register?'<small>อย่างน้อย 12 ตัวอักษร</small>':'')+'<button class="primary">'+(register?'สมัครสมาชิก':'เข้าสู่ระบบ')+'</button></form><div class="tabbar">'+act(register?'account':'register',register?'มีบัญชีอยู่แล้ว':'สร้างบัญชีสมาชิก')+'</div>')}
function orderRows(orders){return orders.length?orders.map(o=>'<div class="row"><strong>'+escapeHTML(o.id||o.orderId)+'</strong><br>'+escapeHTML(({paid:'ชำระเงินแล้ว',pending:'รอชำระเงิน',shipped:'จัดส่งแล้ว',expired:'หมดอายุ',review:'รอตรวจยอดโอน',cancelled:'ยกเลิกแล้ว',completed:'ได้รับสินค้าแล้ว',rejected:'ตรวจไม่พบเงินเข้า',refunded:'คืนเงินแล้ว'})[o.status]||o.status)+' · '+money(o.total)+(user?.role==='admin'?'<br>'+escapeHTML(o.name)+' · '+escapeHTML(o.phone)+'<br>'+escapeHTML(o.address)+' '+escapeHTML(o.postcode)+'<br>'+(o.items||[]).map(x=>escapeHTML(x.name||design(x.id).name)+' / '+escapeHTML(x.size)+' × '+escapeHTML(x.qty)).join(', '):'')+(user?.role==='admin'&&o.reportedReference?'<br>ลูกค้าแจ้งอ้างอิง '+escapeHTML(o.reportedReference):'')+(user?.role==='member'?act('memberOrder','ดูรายละเอียด','data-id="'+escapeHTML(o.id)+'"'):'')+(o.tracking?'<br>เลขพัสดุ '+escapeHTML(o.tracking):'')+'</div>').join(''):'<p class="sub">ยังไม่มีรายการ</p>'}
async function admin(){location.href='/admin'}
async function refresh(){catalog=await api('catalog');designs=catalog.products;if(catalog.demo&&!document.querySelector('#demo-banner')){let banner=document.createElement('div');banner.id='demo-banner';banner.className='note';banner.textContent='ร้านจำลองสำหรับทดสอบ • ไม่ต้องโอนเงินจริง • ใช้โค้ด DEMO10';document.body.prepend(banner)}cards();setHero()}
function payload(){return {items:cart,coupon,shipping:address,key:orderKey}}
function newKey(){orderKey=crypto.randomUUID()}

document.addEventListener('click',async e=>{let b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;
try{if(a==='retry'){await refresh();$('#panel').close()}if(a==='close')$('#panel').close();if(a==='shop'){$('#panel').close();location.hash='collection'}if(a==='next'||a==='prev'){hero=designs.length?(hero+(a==='next'?1:designs.length-1))%designs.length:0;setHero()}if(a==='detail'){chosen=b.dataset.id;back=false;detail()}if(a==='flip'){back=!back;detail()}if(a==='returnDetail')detail();if(a==='size')sizeChart();if(a==='cart')bag();if(a==='plus'||a==='minus'){let i=Number(b.dataset.id),x=cart[i];if(a==='plus'&&x.qty>=Math.min(20,Number(product(x.id)?.sizes?.[x.size]||0)))throw Error('จำนวนเกินสต็อก');x.qty+=a==='plus'?1:-1;if(x.qty===0)cart.splice(i,1);sync();newKey();bag()}if(a==='checkout')await savedAddress();if(a==='password')panel('เปลี่ยนรหัสผ่าน','<form data-form="password">'+field('currentPassword','รหัสผ่านปัจจุบัน','type="password" required autocomplete="current-password"')+field('password','รหัสผ่านใหม่ (อย่างน้อย 12 ตัวอักษร)','type="password" minlength="12" maxlength="128" required autocomplete="new-password"')+'<p class="note">อุปกรณ์อื่นจะต้องเข้าสู่ระบบใหม่</p><button class="primary">บันทึกรหัสผ่านใหม่</button></form>');if(a==='account'||a==='register')account(a==='register');if(a==='admin')await admin();if(a==='logout'){await api('logout',{});user=null;address={};account()}if(a==='history')panel('คำสั่งซื้อของฉัน',orderRows((await api('orders')).orders||[]));if(a==='order'){b.disabled=true;const o=await api('orders',{...payload(),expectedTotal:previewQuote?.total});const lastReceipt={id:o.orderId,key:orderKey};try{sessionStorage.setItem('ww-last-receipt',JSON.stringify(lastReceipt))}catch{};cart=[];sync();address={};coupon='';newKey();await displayReceipt(o,lastReceipt);await refresh()}}catch(err){if(!$('#panel').open)panel('ระบบร้านค้า','');errorBox(err.message)}finally{b.disabled=false}});
document.addEventListener('submit',async e=>{const f=e.target;if(!f.matches('[data-form]')||['lookup','report','refundRequest'].includes(f.dataset.form))return;e.preventDefault();const btn=f.querySelector('button:not([type=button])'),v=Object.fromEntries(new FormData(f)),t=f.dataset.form;btn.disabled=true;
try{if(t==='password'){await api('change-password',v);account();$('#content').insertAdjacentHTML('afterbegin','<p class="note" role="status">เปลี่ยนรหัสผ่านแล้ว</p>')}if(t==='add'){let p=product(chosen);if(!p)throw Error('สินค้านี้ไม่พร้อมขาย');let qty=Number(v.qty),x=cart.find(y=>y.id===p.id&&y.size===v.size);if(!Number.isInteger(qty)||qty<1||qty+(x?.qty||0)>Math.min(20,p.sizes[v.size]||0))throw Error('จำนวนที่เลือกเกินสต็อก');if(x)x.qty+=qty;else cart.push({id:p.id,size:v.size,qty});sync();newKey();bag()}
if(t==='quote'){let next={name:v.name,phone:v.phone,address:v.address,postcode:v.postcode};if(!orderKey||JSON.stringify(next)!==JSON.stringify(address)||v.coupon!==coupon)newKey();address=next;if(v.saveAddress==='yes')await api('address',address);coupon=v.coupon;previewQuote=await api('quote',payload());quoteView(previewQuote)}
if(['login','register'].includes(t)){await api(t,v);user=(await api('me')).user;account()}
}
catch(err){errorBox(err.message)}finally{btn.disabled=false}});
sync();$('#cards').innerHTML='<p role="status">กำลังโหลดสินค้า…</p>';Promise.all([refresh(),api('me').then(d=>{user=d.user})]).catch(err=>{panel('เชื่อมต่อร้านค้าไม่ได้','<p class="warn">'+escapeHTML(err.message)+'</p>'+act('retry','ลองอีกครั้ง'))});

let activeReceipt=null;
function trackingForm() {
 let last={};try{last=JSON.parse(sessionStorage.getItem('ww-last-receipt'))||{}}catch{}
 panel('ติดตามคำสั่งซื้อ','<form data-form="lookup">'+field('id','หมายเลขออเดอร์','required',last.id||'')+field('key','รหัสติดตามสำหรับลูกค้าทั่วไป','autocomplete="off"',last.key||'')+'<button class="primary">ตรวจสอบสถานะ</button></form>');
}
function displayReceipt(order,credentials){
 activeReceipt=credentials;
 let body=orderRows([order]);
 body+='<p>'+order.items.map(x=>escapeHTML(x.name||design(x.id).name)+' / '+escapeHTML(x.size)+' × '+escapeHTML(x.qty)).join('<br>')+'</p>';
 if(credentials.key && user?.role!=='member')body+='<p>เก็บหมายเลขออเดอร์และรหัสติดตามเป็นความลับ เพื่อกลับมาแจ้งโอนหรือเช็กพัสดุ</p><code>'+escapeHTML(credentials.key)+'</code>';
 if(order.status==='pending'){
  body+='<p>ยอดโอน '+money(order.total)+' ภายใน '+escapeHTML(new Date(order.expires).toLocaleString('th-TH'))+'</p>';
  if(catalog.demo)body+='<p class="note">ทดสอบโดยกรอกเลขอ้างอิงสมมติ เช่น DEMO12345 ไม่ต้องโอนเงิน</p>';
  if(order.paymentUrl&&!catalog.demo)body+='<img class="payqr" alt="QR พร้อมเพย์ของร้าน" src="'+escapeHTML(order.paymentUrl)+'">';
  body+=slipForm(order)+act('cancelOrder','ยกเลิกออเดอร์ที่ยังไม่ได้โอน');
 }
 if(order.status==='review')body+='<p>ร้านกำลังตรวจรายการโอน กรุณาเก็บสลิปไว้</p>';
 if(order.slip)body+=slipResult(order);
 if(order.status==='review'&&order.slip?.status!=='checking')body+='<details class="slip-replace"><summary>ส่งสลิปใหม่หรือแก้ไขข้อมูล</summary>'+slipForm(order)+'</details>';
 if(order.status==='shipped')body+=act('receiveOrder','ยืนยันว่าได้รับสินค้าแล้ว');
 body+='<h3>ยอดคำสั่งซื้อ</h3><p>ค่าสินค้า '+money(order.subtotal)+' · ส่วนลด '+money(order.discount)+' · ค่าส่ง '+money(order.shippingFee)+'</p>';
 if(order.events?.length)body+='<h3>ประวัติคำสั่งซื้อ</h3><ol>'+order.events.map(ev=>'<li>'+escapeHTML(({pending:'สร้างคำสั่งซื้อ',review:'แจ้งโอนแล้ว',paid:'ตรวจรับเงินแล้ว',shipped:'จัดส่งแล้ว',completed:'ได้รับสินค้าแล้ว',cancelled:'ยกเลิก',expired:'หมดเวลาชำระ',rejected:'ปฏิเสธยอดโอน',refunded:'คืนเงินแล้ว'})[ev.status]||ev.status)+' · '+escapeHTML(new Date(ev.created).toLocaleString('th-TH'))+'</li>').join('')+'</ol>';
 if(order.refund)body+='<p class="note">'+(order.refund.refunded?'คืนเงินแล้ว':'ร้านได้รับคำขอคืนเงินแล้ว')+' · '+escapeHTML(order.refund.reason)+(order.refund.payout_account?'<br>รับเงินคืนผ่าน '+escapeHTML(order.refund.payout_method==='bank'?order.refund.payout_bank:'พร้อมเพย์')+' · '+escapeHTML(order.refund.payout_name)+' · '+escapeHTML(order.refund.payout_account):'')+(order.refund.reference?'<br>เลขอ้างอิงการคืนเงิน '+escapeHTML(order.refund.reference):'')+'</p>';
 if(['paid','shipped','completed'].includes(order.status)&&(!order.refund||!order.refund.payout_account))body+='<h3>'+ (order.refund?'เติมข้อมูลรับเงินคืน':'ติดต่อเรื่องคืนสินค้า / คืนเงิน')+'</h3><form data-form="refundRequest">'+(!order.refund?'<label>เหตุผล<textarea name="reason" required minlength="8" maxlength="1000"></textarea></label>':'')+'<label>ช่องทางรับเงินคืน<select name="payoutMethod"><option value="bank">บัญชีธนาคาร</option><option value="promptpay">พร้อมเพย์ (เบอร์โทร / เลขบัตรประชาชน)</option></select></label><label>ชื่อผู้รับเงิน / ชื่อบัญชี<input name="payoutName" required minlength="2" maxlength="120"></label><label>ชื่อธนาคาร (กรณีคืนเข้าบัญชีธนาคาร)<input name="payoutBank" maxlength="100"></label><label>เลขบัญชี / หมายเลขพร้อมเพย์<input name="payoutAccount" inputmode="numeric" required minlength="6" maxlength="30"></label><p class="sub">ตรวจชื่อและหมายเลขรับเงินให้ถูกต้อง ร้านจะตรวจสอบคำขอและโอนคืนผ่านธนาคาร การส่งคำขอยังไม่ใช่การอนุมัติคืนเงิน</p><button class="primary">ส่งข้อมูลให้ร้านตรวจสอบ</button></form>';
 panel('รายละเอียดคำสั่งซื้อ',body+act('reloadOrder','อัปเดตสถานะ'));
}
async function customerAction(action,extra={}){
 const o=await api('order-status',{...activeReceipt,action,...extra});
 displayReceipt(o,activeReceipt);
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]');if(!b)return;
 try{switch(b.dataset.action){
 case 'track':trackingForm();break;
 case 'memberOrder':activeReceipt={id:b.dataset.id};await customerAction('view');break;
 case 'readSlipReference':await readSlipOCR(b.closest('form'));break;
 case 'viewSlip':{const result=await api('order-status',{...activeReceipt,action:'slip-image'});panel('สลิปที่แนบ','<img class="customer-slip" src="'+escapeHTML(result.image)+'" alt="สลิปการโอนที่แนบ">'+act('reloadOrder','กลับรายละเอียดออเดอร์'));break;}
 case 'reloadOrder':await customerAction('view');break;
 case 'cancelOrder':if(confirm('ยืนยันว่าคำสั่งซื้อนี้ยังไม่ได้โอนเงินและต้องการยกเลิก?'))await customerAction('cancel');break;
 case 'receiveOrder':if(confirm('ยืนยันว่าได้รับสินค้าแล้ว?'))await customerAction('receive');break;

 }}catch(err){errorBox(err.message)}
});
document.addEventListener('submit',async e=>{
 const f=e.target;if(!['lookup','report','refundRequest'].includes(f.dataset.form))return;
 e.preventDefault();const button=f.querySelector('button');if(button.disabled)return;button.disabled=true;const data=Object.fromEntries(new FormData(f));
 try{if(f.dataset.form==='lookup'){activeReceipt=data;await customerAction('view')}else if(f.dataset.form==='refundRequest')await customerAction('refund',data);else{const file=f.elements.slip.files[0];if(!file)throw Error('กรุณาแนบภาพสลิป');if(typeof window.wiiwaveReadImageFile!=='function')throw Error('กรุณารีเฟรชหน้าเว็บก่อนอัปโหลดสลิป');button.textContent='กำลังส่งและตรวจสลิป…';const slip=await window.wiiwaveReadImageFile(file,2*1024*1024);await customerAction('upload-slip',{reference:data.reference,slip})}}catch(err){errorBox(err.message)}finally{button.disabled=false;if(f.dataset.form==='report')button.textContent='ส่งสลิปให้ร้านตรวจสอบ'}
});


function slipForm(order){
 return '<form data-form="report" class="slip-upload"><h3>'+(order.status==='review'?'ส่งสลิปใหม่':'แนบสลิปการโอน')+'</h3><label>ภาพสลิปจากธนาคาร<input name="slip" type="file" accept="image/png,image/jpeg,image/webp" required></label><small>PNG / JPEG / WebP ไม่เกิน 2 MiB ให้เห็นยอด ผู้รับ วันเวลา และ QR ของสลิปชัดเจน</small>'+act('readSlipReference','อ่านเลขอ้างอิงจาก QR / ภาพ')+'<p class="slip-ocr-status sub" role="status">ระบบอ่าน QR บนสลิปก่อน แล้วใช้ OCR หากอ่าน QR ไม่ได้ หรือกรอกเองได้</p>'+field('reference','เลขอ้างอิงการโอน (ตรวจและแก้ไขได้)','maxlength="100"')+'<p class="note">'+(catalog.slipVerification?.automatic?'ภาพสลิปจะส่งให้ผู้ให้บริการตรวจธุรกรรม เพื่อตรวจยอด ผู้รับ และสลิปซ้ำ':'ร้านจะได้รับภาพสลิปเพื่อตรวจยอดเงินจริงก่อนยืนยันออเดอร์')+'</p><button class="primary">ส่งสลิปให้ร้านตรวจสอบ</button></form>';
}
function slipResult(order){
 const slip=order.slip,received=['paid','shipped','completed','refunded'].includes(order.status)
 return '<section class="slip-result"><h3>ผลตรวจสลิป</h3><p class="'+(['duplicate','invalid','amount_mismatch','receiver_mismatch','stale'].includes(slip.status)?'warn':'note')+'">'+escapeHTML(received?'ร้านยืนยันรับชำระแล้ว และเก็บสลิปเรียบร้อย':slip.message)+'</p>'+(slip.amount!==null?'<p>ยอดในสลิป '+money(slip.amount)+'</p>':'')+(slip.reference?'<p>เลขธุรกรรมที่ตรวจยืนยัน '+escapeHTML(slip.reference)+'</p>':'')+(slip.ocr?.reference?'<p>เลขที่อ่านจาก '+(slip.ocr.source==='qr'?'QR บนสลิป':'ภาพ')+': <strong>'+escapeHTML(slip.ocr.reference)+'</strong><br><small>เป็นข้อมูลที่อ่านได้ ยังต้องตรวจยอดเงินจริง</small></p>':slip.ocr?.message?'<p class="sub">'+escapeHTML(slip.ocr.message)+'</p>':'')+act('viewSlip','ดูสลิปที่แนบ')+'</section>';
}

document.addEventListener('change',event=>{
 if(event.target.matches('[data-form="report"] input[name="slip"]'))readSlipOCR(event.target.form);
});
async function readSlipOCR(form){
 const file=form.elements.slip.files[0],status=form.querySelector('.slip-ocr-status'),readButton=form.querySelector('[data-action="readSlipReference"]'),submit=form.querySelector('button:not([type="button"])'),input=form.elements.reference,credentials={...activeReceipt};
 if(!file){status.textContent='กรุณาเลือกภาพสลิปก่อน';return}
 if(form.dataset.reading==='1')return;
 form.dataset.reading='1';readButton.disabled=true;submit.disabled=true;form.elements.slip.disabled=true;status.textContent='กำลังอ่าน QR และเลขอ้างอิงจากภาพ…';
 try{
  if(typeof window.wiiwaveReadImageFile!=='function')throw Error('กรุณารีเฟรชหน้าเว็บก่อนอ่านสลิป');
  const image=await window.wiiwaveReadImageFile(file,2*1024*1024),response=await api('order-status',{...credentials,action:'read-slip',slip:image}),ocr=response.ocr;
  if(!form.isConnected)return;
  if(ocr.reference&&(!input.value.trim()||input.value===form.dataset.ocrReference)){input.value=ocr.reference;form.dataset.ocrReference=ocr.reference}
  status.textContent=ocr.message;
 }catch(error){if(form.isConnected)status.textContent=error.message+' · สามารถกรอกเลขเองและส่งภาพให้ร้านตรวจได้'}
 finally{if(form.isConnected){form.dataset.reading='0';readButton.disabled=false;submit.disabled=false;form.elements.slip.disabled=false}}
}

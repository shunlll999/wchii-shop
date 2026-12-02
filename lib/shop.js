import {orderFilters,buildOrderWorkbook} from './order-export.js'
import {slipConfiguration} from './slip-provider.js'
import {slipSummary,uploadSlip,retrySlip} from './slip-workflow.js'
import {validateImageDataUrl} from './image-upload.js'
const sizes = ['XS','S','M','L','XL','2XL','3XL']
const ids = ['01','02','03','04']
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers}})
const fail = (msg,status=400) => { throw Object.assign(new Error(msg),{status}) }
const field=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.length<=max?v.trim():fail('กรุณาตรวจสอบข้อมูลที่กรอก')
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:fail('จำนวนไม่ถูกต้อง')
function refundDestination(b){
 const method=field(b.payoutMethod,4,10),name=field(b.payoutName,2,120),account=field(b.payoutAccount,6,30).replace(/[ -]/g,'')
 if(!['bank','promptpay'].includes(method))fail('กรุณาเลือกช่องทางรับเงินคืน')
 if(!(method==='bank'?/^\d{6,20}$/:/^(0\d{9}|\d{13})$/).test(account))fail('เลขบัญชีหรือหมายเลขพร้อมเพย์ไม่ถูกต้อง')
 return {method,name,account,bank:method==='bank'?field(b.payoutBank,2,100):''}
}
function productImage(value){
 const image=field(value,1,350000)
 if(image.startsWith('data:')){
  validateImageDataUrl(image,256*1024)
 }else if(!/^\/assets\/[A-Za-z0-9_/-]+\.(webp|png|jpe?g)$/.test(image)){
  let url;try{url=new URL(image)}catch{fail('ลิงก์รูปภาพไม่ถูกต้อง')}
  if(image.length>2048||url.protocol!=='https:'||url.username||url.password)fail('กรุณาใช้ลิงก์รูปภาพ HTTPS หรือไฟล์ใน /assets/')
 }
 return image
}
const hex = bytes => [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('')
const digest=async v=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)))
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)))
async function hashPassword(p,salt) {
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(p),'PBKDF2',false,['deriveBits'])
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256))
}
function safeEqual(a,b) {
  if(a.length!==b.length)return false
  let diff=0
  for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i)
  return diff===0
}
export default {async fetch(req,env){
  const url=new URL(req.url)
  if(!url.pathname.startsWith('/api/'))return json({error:'Not found'},404)
  if(!['GET','POST'].includes(req.method))return json({error:'ไม่รองรับคำขอนี้'},405)
  if(req.method==='POST'&&(req.headers.get('origin')!==(env.APP_ORIGIN||url.origin)||!req.headers.get('content-type')?.startsWith('application/json')))return json({error:'คำขอไม่ถูกต้อง'},403)
  return new Shop(env).fetch(req)
}}
export class Shop {

 constructor(env){this.env=env;this.db=env.DB}
 stmt(q,...a){return this.db.prepare(q).bind(...a)}
 async rows(q,...a){return (await this.stmt(q,...a).all()).results}
 async first(q,...a){return this.stmt(q,...a).first()}
 async write(q,...a){if(this.queue){this.queue.push(this.stmt(q,...a));return}await this.stmt(q,...a).run()}
 async atomic(fn){
  const v=await this.first('SELECT value FROM revision WHERE id=1')
  this.queue=[this.stmt('UPDATE revision SET value=CASE WHEN value=? THEN value+1 ELSE -1 END WHERE id=1',v.value)]
  try{await fn();await this.db.batch(this.queue)}catch(e){if(String(e.message).includes('CHECK constraint'))fail('ข้อมูลเพิ่งเปลี่ยน กรุณาลองใหม่',409);throw e}finally{this.queue=null}
 }
 async init(){
  if(await this.first('SELECT id FROM revision LIMIT 1'))return
  const init=[this.stmt('INSERT OR IGNORE INTO revision VALUES(1,0)')]
  for(const id of ids){init.push(this.stmt('INSERT OR IGNORE INTO item VALUES(?,0)',id));for(const size of sizes)init.push(this.stmt('INSERT OR IGNORE INTO stock VALUES(?,?,0)',id,size))}
  await this.db.batch(init)
 }
 get qr(){return this.settings?.qr??this.env.PAYMENT_QR_URL??''}
 get enabled(){if(this.settings)return Boolean(this.settings.enabled);return this.env.CHECKOUT_ENABLED==='true'&&/^https:\/\//.test(this.env.PAYMENT_QR_URL||'')&&Number.isSafeInteger(Number(this.env.SHIPPING_BAHT))&&this.env.SHIPPING_BAHT!==undefined&&Number(this.env.SHIPPING_BAHT)>=0&&Number(this.env.SHIPPING_BAHT)<=10000}
 get shipping(){return this.settings?this.settings.shipping:this.enabled?Number(this.env.SHIPPING_BAHT):0}
 async catalog(admin=false){
 const inventory=await this.rows('SELECT * FROM stock')
 return (await this.rows('SELECT item.*,product_details.name,product_details.accent,product_details.description,product_details.image,product_details.back_image AS backImage,product_details.swatch,product_details.active,product_details.version FROM item JOIN product_details USING(id) WHERE product_details.deleted=0'+(admin?'':' AND product_details.active=1')+' ORDER BY id')).map(p=>({...p,sizes:Object.fromEntries(inventory.filter(s=>s.id===p.id).map(s=>[s.size,s.qty]))}))
 }
 summary(row,includeQR=true){const {key,owner,lines,...out}=row;return {...out,orderId:out.id,items:JSON.parse(lines),paymentUrl:includeQR&&out.status==='pending'?this.qr:null}}
 async limit(k,max,seconds){const now=Date.now();const row=await this.first('INSERT INTO throttle VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET count=CASE WHEN until<=? THEN 1 ELSE count+1 END, until=CASE WHEN until<=? THEN excluded.until ELSE until END RETURNING count',k,now+seconds*1000,now,now);if(row.count>max)fail('กรุณาลองอีกครั้งภายหลัง',429)}
 async releaseOrder(o,status){
 for(const line of JSON.parse(o.lines)){await this.write('UPDATE stock SET qty=qty+? WHERE id=? AND size=?',line.qty,line.id,line.size);await this.write('UPDATE product_details SET version=version+1 WHERE id=?',line.id)}
 if(o.coupon)await this.write('UPDATE promo SET used=used-1 WHERE code=?',o.coupon)
 await this.write('UPDATE orders SET status=? WHERE id=?',status,o.id)
 }
 async expire(){if(!await this.first("SELECT id FROM orders WHERE status='pending' AND expires<=? LIMIT 1",Date.now()))return;await this.atomic(async()=>{const now=Date.now();for(const o of await this.rows("SELECT * FROM orders WHERE status='pending' AND expires<=?",now)){
 for(const line of JSON.parse(o.lines)){await this.write('UPDATE stock SET qty=qty+? WHERE id=? AND size=?',line.qty,line.id,line.size);await this.write('UPDATE product_details SET version=version+1 WHERE id=?',line.id)}
 if(o.coupon)await this.write('UPDATE promo SET used=used-1 WHERE code=?',o.coupon)
 await this.write("UPDATE orders SET status='expired' WHERE id=?",o.id)
 }await this.write('DELETE FROM throttle WHERE until<=?',now);await this.write('DELETE FROM session WHERE expires<=?',now)})}
 async quote(input){if(!Array.isArray(input.items)||!input.items.length||input.items.length>40)fail('กรุณาเลือกสินค้า')
 let subtotal=0;const seen=new Set()
 const lines=[];for(const i of input.items){if(!i||typeof i.id!=='string'||i.id.length>64||!sizes.includes(i.size)||seen.has(JSON.stringify([i.id,i.size])))fail('รายการสินค้าไม่ถูกต้อง');seen.add(JSON.stringify([i.id,i.size]))
 const qty=integer(i.qty,1,20),p=await this.first('SELECT price,qty,name FROM item JOIN stock USING(id) JOIN product_details USING(id) WHERE id=? AND size=? AND deleted=0 AND active=1',i.id,i.size)
 if(!p||!p.price||p.qty<qty)fail('สินค้ายังไม่เปิดขายหรือจำนวนคงเหลือไม่พอ',409)
 subtotal+=qty*p.price;lines.push({id:i.id,size:i.size,qty,price:p.price,name:p.name})}
 const coupon=(input.coupon?field(input.coupon,1,32):'').toUpperCase()
 let discount=0
 if(coupon){const p=await this.first('SELECT * FROM promo WHERE code=?',coupon);if(!p||p.deleted||!p.active||p.used>=p.cap||p.expires<new Date(Date.now()+7*3600000).toISOString().slice(0,10))fail('โค้ดส่วนลดไม่พร้อมใช้งาน');discount=Math.floor(subtotal*p.percent/100)}
 return {items:lines,subtotal,discount,shippingFee:this.shipping,total:subtotal-discount+this.shipping,coupon}
 }
 async details(row,includeQR=true){return {...this.summary(row,includeQR),slip:await slipSummary(this,row.id),events:await this.rows('SELECT status,created FROM order_event WHERE order_id=? ORDER BY id',row.id),refund:await this.first('SELECT reason,requested,refunded,reference,payout_method,payout_name,payout_bank,payout_account FROM refund_request WHERE order_id=?',row.id)||null}}
 async fetch(req){try{return await this.handle(req)}catch(e){return json({error:e.status?e.message:'ระบบยังไม่พร้อม กรุณาลองใหม่'},e.status||500)}}
 async handle(req){
 await this.init();this.settings=await this.first('SELECT * FROM checkout_settings WHERE id=1');await this.expire()
 const url=new URL(req.url),path=url.pathname.slice(4),post=req.method==='POST'
 const token=req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-wiiwave=([a-f0-9]{64})(?:;|$)/)?.[1]
 const tokenHash=token?await digest(token):'',user=tokenHash?await this.first('SELECT email,role FROM session WHERE token=? AND expires>?',tokenHash,Date.now()):null
 let b={}
 if(post){const bodyLimit=path==='/order-status'?2900000:user?.role==='admin'&&path==='/admin/product'?750000:path==='/admin/settings'&&user?.role==='admin'?150000:16384;if(Number(req.headers.get('content-length'))>bodyLimit)fail('ข้อมูลใหญ่เกินไป',413);const reader=req.body?.getReader();if(!reader)fail('ไม่มีข้อมูล');let bytes=0,parts=[];for(;;){const{done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>bodyLimit){await reader.cancel();fail('ข้อมูลใหญ่เกินไป',413)}parts.push(value)}try{b=JSON.parse(await new Blob(parts).text())}catch{fail('ข้อมูลไม่ถูกต้อง')}if(!b||typeof b!=='object'||Array.isArray(b))fail('ข้อมูลไม่ถูกต้อง')}
 const ip=(this.env.TRUST_PROXY_IP_HEADER && req.headers.get(this.env.TRUST_PROXY_IP_HEADER)) || 'local'
 if(!post&&path==='/me')return json({user:user||null})
 if(path==='/address'){if(user?.role!=='member')fail('กรุณาเข้าสู่ระบบ',401);if(!post)return json({address:await this.first('SELECT name,phone,address,postcode FROM saved_address WHERE owner=?',user.email)||null});const name=field(b.name,2,120),phone=field(b.phone,9,10),address=field(b.address,8,500),postcode=field(b.postcode,5,5);if(!/^\d{9,10}$/.test(phone)||!/^\d{5}$/.test(postcode))fail('ตรวจสอบเบอร์โทรและรหัสไปรษณีย์');await this.write('INSERT INTO saved_address VALUES(?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,phone=excluded.phone,address=excluded.address,postcode=excluded.postcode',user.email,name,phone,address,postcode);return json({ok:true})}
 if(!post&&path==='/catalog')return json({demo:this.env.DEMO==='true',slipVerification:{provider:slipConfiguration(this.env).provider,automatic:slipConfiguration(this.env).ready,autoConfirm:slipConfiguration(this.env).autoConfirm,maxImageBytes:2*1024*1024},products:await this.catalog(),checkoutEnabled:this.enabled,shipping:this.shipping,promotions:await this.rows('SELECT code,percent,expires FROM promo WHERE deleted=0 AND active=1 AND used<cap AND expires>=?',new Date(Date.now()+7*3600000).toISOString().slice(0,10))})
 if(post&&['/register','/login','/admin/login'].includes(path)){
 await this.limit('auth:'+ip,15,900)
 const admin=path==='/admin/login',email=admin?'admin':field(b.email,3,254).toLowerCase(),password=field(b.password,admin?1:10,128)
 if(admin){if(!this.env.ADMIN_PASSWORD || this.env.ADMIN_PASSWORD.length<16)fail('กรุณาตั้งรหัสผู้ดูแลใน .env.local',503);const adminHash=await digest(this.env.ADMIN_PASSWORD);if(!safeEqual(await digest(password),adminHash))fail('เข้าสู่ระบบไม่สำเร็จ',401)}else{
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('รูปแบบอีเมลไม่ถูกต้อง')
 if(path==='/register'){field(password,12,128);const salt=random(),hash=await hashPassword(password,salt);if(await this.first('SELECT email FROM account WHERE email=?',email))fail('ไม่สามารถสมัครด้วยข้อมูลนี้');await this.write('INSERT INTO account VALUES(?,?,?)',email,salt,hash)}
 else{const a=await this.first('SELECT * FROM account WHERE email=?',email),h=await hashPassword(password,a?.salt||'invalid-account');if(!a||!safeEqual(a.hash,h))fail('เข้าสู่ระบบไม่สำเร็จ',401)}}
 const t=random(),role=admin?'admin':'member',age=admin?3600:604800
 await this.write('INSERT INTO session VALUES(?,?,?,?)',await digest(t),email,role,Date.now()+age*1000)
 return json({user:{email,role}},200,{'set-cookie':'__Host-wiiwave='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age})
 }
 if(post&&path==='/change-password'){if(user?.role!=='member')fail('กรุณาเข้าสู่ระบบ',401);await this.limit('password:'+user.email,5,900);const old=field(b.currentPassword,1,128),password=field(b.password,12,128),account=await this.first('SELECT * FROM account WHERE email=?',user.email);if(!safeEqual(account.hash,await hashPassword(old,account.salt)))fail('รหัสผ่านปัจจุบันไม่ถูกต้อง',401);const salt=random(),hash=await hashPassword(password,salt);await this.atomic(async()=>{const current=await this.first('SELECT hash FROM account WHERE email=?',user.email);if(current.hash!==account.hash)fail('ข้อมูลเปลี่ยน กรุณาลองใหม่',409);await this.write('UPDATE account SET salt=?,hash=? WHERE email=?',salt,hash,user.email);await this.write('DELETE FROM session WHERE email=? AND token<>?',user.email,tokenHash)});return json({ok:true})}
 if(post&&path==='/logout'){await this.write('DELETE FROM session WHERE token=?',tokenHash);return json({ok:true},200,{'set-cookie':'__Host-wiiwave=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0'})}
 if(post&&path==='/quote')return json(await this.quote(b))
 if(post&&path==='/orders'){
 if(!this.enabled)fail('ร้านกำลังเตรียมระบบชำระเงิน',503)
 const key=field(b.key,36,64);if(!/^[a-f0-9-]{36,64}$/i.test(key))fail('คำขอไม่ถูกต้อง')
 const owner=user?.role==='member'?user.email:'', prior=await this.first('SELECT * FROM orders WHERE key=?',key)
 if(prior){if(prior.owner!==owner)fail('คำขอไม่ถูกต้อง',409);return json(await this.details(prior))}
 await this.limit('checkout:'+ip,6,3600)
 const s=b.shipping||{},name=field(s.name,2,120),phone=field(s.phone,9,15),address=field(s.address,8,500),postcode=field(s.postcode,5,5)
 if(!/^\d{9,10}$/.test(phone)||!/^\d{5}$/.test(postcode))fail('ตรวจสอบเบอร์โทรและรหัสไปรษณีย์')
 const id=crypto.randomUUID(),now=Date.now()
 await this.atomic(async()=>{this.settings=await this.first('SELECT * FROM checkout_settings WHERE id=1');if(!this.enabled)fail('ร้านกำลังเตรียมระบบชำระเงิน',503);const q=await this.quote(b);if(b.expectedTotal!==undefined&&q.total!==b.expectedTotal)fail('ยอดชำระเปลี่ยน โปรดตรวจสอบยอดอีกครั้ง',409);for(const l of q.items){await this.write('UPDATE stock SET qty=qty-? WHERE id=? AND size=?',l.qty,l.id,l.size);await this.write('UPDATE product_details SET version=version+1 WHERE id=?',l.id)}
 if(q.coupon)await this.write('UPDATE promo SET used=used+1 WHERE code=?',q.coupon)
 await this.write('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,key,owner,name,phone,address,postcode,JSON.stringify(q.items),q.subtotal,q.discount,q.shippingFee,q.total,q.coupon,'pending','',now,now+30*60000)})
 return json(this.summary(await this.first('SELECT * FROM orders WHERE id=?',id)),201)
 }
 if(post&&path==='/order-status'){
  const id=field(b.id,36,36)
  const load=async()=>{
   const order=await this.first('SELECT * FROM orders WHERE id=?',id)
   const allowed=order&&(order.owner ? user?.role==='member'&&order.owner===user.email : typeof b.key==='string'&&safeEqual(order.key,b.key))
   if(!allowed)fail('ไม่พบออเดอร์หรือรหัสติดตามไม่ถูกต้อง',404)
   return order
  }
  const action=b.action||'view'
  if(action==='read-slip'){
   const order=await load();if(!['pending','review'].includes(order.status))fail('ออเดอร์นี้ไม่อยู่ในขั้นตอนส่งสลิป',409)
   await this.limit('slip-ocr:'+ip,20,3600);await this.limit('slip-ocr-order:'+id,8,900)
   validateImageDataUrl(b.slip,2*1024*1024)
   return json({ocr:this.env.SLIP_OCR?await this.env.SLIP_OCR(b.slip):{status:'unavailable',reference:null,candidates:[],confidence:null,message:'ยังอ่านข้อความไม่ได้ กรุณากรอกเลขอ้างอิงเอง'}})
  }
  if(action==='slip-image'){
   await load();const slip=await this.first('SELECT image FROM payment_slip WHERE order_id=? ORDER BY rowid DESC LIMIT 1',id)
   if(!slip)fail('ไม่พบภาพสลิป',404)
   return json({image:slip.image})
  }
  if(action==='upload-slip'){
   const order=await load();await this.limit('slip-upload:'+ip,20,3600);await this.limit('slip-order:'+id,5,900)
   const reference=b.reference?field(b.reference,1,100):''
   await uploadSlip(this,order,b.slip,reference)
   return json(await this.details(await load()))
  }
  if(action!=='view')await this.atomic(async()=>{
   const order=await load()
   if(action==='report'&&order.status==='pending'&&order.expires>Date.now()){
    const reference=field(b.reference,4,100)
    await this.write('INSERT INTO transfer_notice VALUES(?,?,?)',id,reference,Date.now())
    await this.write("UPDATE orders SET status='review' WHERE id=?",id)
   }else if(action==='refund'&&['paid','shipped','completed'].includes(order.status)){
    const existing=await this.first('SELECT * FROM refund_request WHERE order_id=?',id)
    if(existing&&(existing.refunded||existing.payout_account))fail('ส่งคำขอนี้แล้ว',409)
    const payout=refundDestination(b)
    if(existing)await this.write('UPDATE refund_request SET payout_method=?,payout_name=?,payout_bank=?,payout_account=? WHERE order_id=?',payout.method,payout.name,payout.bank,payout.account,id)
    else await this.write('INSERT INTO refund_request(order_id,reason,requested,payout_method,payout_name,payout_bank,payout_account) VALUES(?,?,?,?,?,?,?)',id,field(b.reason,8,1000),Date.now(),payout.method,payout.name,payout.bank,payout.account)
   }else if(action==='cancel'&&order.status==='pending'){
    await this.releaseOrder(order,'cancelled')
   }else if(action==='receive'&&order.status==='shipped'){
    await this.write("UPDATE orders SET status='completed' WHERE id=?",id)
   }else fail('สถานะออเดอร์เปลี่ยนแล้ว กรุณาโหลดอีกครั้ง',409)
  })
  return json(await this.details(await load()))
 }
 if(!post&&path==='/orders'){if(user?.role!=='member')fail('กรุณาเข้าสู่ระบบ',401);return json({orders:(await this.rows('SELECT * FROM orders WHERE owner=? ORDER BY created DESC LIMIT 100',user.email)).map(o=>this.summary(o))})}
 if(path.startsWith('/admin')){if(user?.role!=='admin')fail('ต้องใช้สิทธิ์ผู้ดูแลร้าน',403)
 if(!post&&path==='/admin/slip'){
 const orderId=field(url.searchParams.get('orderId'),36,36),id=field(url.searchParams.get('id'),36,36)
 const slip=await this.first('SELECT image FROM payment_slip WHERE id=? AND order_id=?',id,orderId)
 if(!slip)fail('ไม่พบสลิป',404)
 return json({image:slip.image})
 }
 if(post&&path==='/admin/check-slip'){
 const id=field(b.id,36,36);await this.limit('slip-check:'+ip,20,3600)
 await retrySlip(this,id)
 return json(await this.details(await this.first('SELECT * FROM orders WHERE id=?',id),false))
 }
 if(!post&&path==='/admin/orders/export'){
 await this.limit('orders-export:'+ip,10,60)
 const filters=orderFilters(url)
 const orders=await this.rows('SELECT orders.*,payment.reference AS bankReference,slip.ocr_reference AS readReference,slip.status AS slipStatus FROM orders LEFT JOIN payment ON payment.orderId=orders.id LEFT JOIN payment_slip AS slip ON slip.rowid=(SELECT rowid FROM payment_slip WHERE order_id=orders.id ORDER BY rowid DESC LIMIT 1)'+filters.where+' ORDER BY orders.created DESC,orders.id LIMIT 10001',...filters.args)
 if(orders.length>10000)fail('ข้อมูลเกิน 10,000 ออเดอร์ กรุณาเลือกสถานะหรือระบุคำค้นให้แคบลงก่อนส่งออก',413)
 const now=Date.now(),buffer=await buildOrderWorkbook(orders,filters,now),stamp=new Date(now+7*3600000).toISOString().slice(0,19).replace(/[-:T]/g,'')
 return new Response(buffer,{headers:{'content-type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','content-disposition':'attachment; filename="wiiwave-orders-'+stamp+'.xlsx"','cache-control':'no-store','x-content-type-options':'nosniff'}})
 }
 if(!post&&path==='/admin/orders'){
 const page=integer(Number(url.searchParams.get('page')||1),1,100000),{where,args}=orderFilters(url)
 const total=(await this.first('SELECT COUNT(*) AS n FROM orders'+where,...args)).n
 const orders=await this.rows('SELECT orders.*,transfer_notice.reference AS reportedReference FROM orders LEFT JOIN transfer_notice ON transfer_notice.order_id=orders.id'+where+' ORDER BY orders.created DESC,orders.id LIMIT 20 OFFSET ?',...args,(page-1)*20)
 return json({orders:orders.map(o=>this.summary(o,false)),total,page,pageSize:20})
 }
 if(!post&&path==='/admin/order'){
 const id=field(url.searchParams.get('id'),36,36),order=await this.first('SELECT orders.*,transfer_notice.reference AS reportedReference FROM orders LEFT JOIN transfer_notice ON transfer_notice.order_id=orders.id WHERE orders.id=?',id)
 if(!order)fail('ไม่พบคำสั่งซื้อ',404)
 return json(await this.details(order,false))
 }
 if(!post&&path==='/admin')return json({slipVerification:slipConfiguration(this.env),dailySales:await this.rows("SELECT date(order_event.created/1000,'unixepoch','+7 hours') AS date,SUM(orders.total) AS revenue FROM orders JOIN order_event ON order_event.order_id=orders.id AND order_event.status='paid' WHERE orders.status IN ('paid','shipped','completed') AND order_event.created>=? GROUP BY date ORDER BY date",Date.parse(new Date(Date.now()+7*3600000).toISOString().slice(0,10)+'T00:00:00+07:00')-13*86400000),metrics:await this.first("SELECT COUNT(*) AS orders,COALESCE(SUM(CASE WHEN status IN ('paid','shipped','completed') THEN total ELSE 0 END),0) AS revenue,SUM(CASE WHEN status='review' THEN 1 ELSE 0 END) AS review,SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END) AS awaitingShipment FROM orders"),refunds:await this.rows('SELECT refund_request.*,orders.name AS customer_name,orders.phone AS customer_phone,orders.total AS amount FROM refund_request JOIN orders ON orders.id=refund_request.order_id ORDER BY requested DESC'),payment:{paymentUrl:this.qr,shipping:this.shipping,enabled:this.enabled},products:await this.catalog(true),checkoutEnabled:this.enabled,shipping:this.shipping,promotions:await this.rows('SELECT code,percent,active,cap AS "limit",expires,used,version FROM promo WHERE deleted=0 ORDER BY code'),orders:(await this.rows('SELECT orders.*,transfer_notice.reference AS reportedReference FROM orders LEFT JOIN transfer_notice ON transfer_notice.order_id=orders.id ORDER BY created DESC LIMIT 250')).map(o=>this.summary(o,false))})
 if(post&&path==='/admin/refund'){const id=field(b.id,36,36),reference=field(b.reference,4,100);if(typeof b.restock!=='boolean')fail('กรุณาระบุการคืนสต็อก');await this.atomic(async()=>{const order=await this.first('SELECT * FROM orders WHERE id=?',id),refund=await this.first('SELECT * FROM refund_request WHERE order_id=?',id);if(!order||!['paid','shipped','completed'].includes(order.status)||!refund||refund.refunded)fail('รายการไม่สามารถคืนเงินได้',409);if(!refund.payout_account)fail('ยังไม่มีช่องทางรับเงินคืน กรุณาให้ลูกค้าเติมข้อมูลก่อน');if(await this.first('SELECT order_id FROM refund_request WHERE reference=?',reference))fail('ใช้เลขอ้างอิงนี้แล้ว',409);if(b.restock)for(const line of JSON.parse(order.lines)){await this.write('UPDATE stock SET qty=qty+? WHERE id=? AND size=?',line.qty,line.id,line.size);await this.write('UPDATE product_details SET version=version+1 WHERE id=?',line.id)};await this.write('UPDATE refund_request SET reference=?,refunded=?,restocked=? WHERE order_id=?',reference,Date.now(),b.restock?1:0,id);await this.write("UPDATE orders SET status='refunded' WHERE id=?",id)});return json({ok:true})}
 if(post&&path==='/admin/settings'){
 if(typeof b.enabled!=='boolean')fail('กรุณาระบุสถานะการรับชำระ')
 const qr=typeof b.paymentUrl==='string'?b.paymentUrl.trim():'',shipping=integer(b.shipping,0,10000)
 if(qr.startsWith('data:')){
 validateImageDataUrl(qr,100*1024)
 }else if(qr){let u;try{u=new URL(qr)}catch{fail('ลิงก์ภาพ QR ไม่ถูกต้อง')}if(qr.length>2048||u.protocol!=='https:'||u.username||u.password)fail('ต้องใช้ลิงก์ภาพ QR แบบ HTTPS')}
 if(b.enabled&&(!qr||b.confirmation!=='SCB 8848'))fail('กรุณาตรวจสอบ QR ที่ผูกบัญชี SCB ลงท้าย 8848 ก่อนเปิดรับเงิน')
 await this.atomic(async()=>{await this.write('INSERT INTO checkout_settings VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,shipping=excluded.shipping,qr=excluded.qr',b.enabled?1:0,shipping,qr)})
 return json({ok:true})
 }
 if(post&&path==='/admin/product'){
 const action=b.action,id=field(b.id,1,64)
 if(!/^[A-Za-z0-9_-]+$/.test(id)||!['create','update','delete'].includes(action))fail('รหัสสินค้าหรือคำสั่งไม่ถูกต้อง')
 let values
 if(action!=='delete'){
  const name=field(b.name,1,120),accent=field(b.accent??'',0,120),description=field(b.description??'',0,4000),image=productImage(b.image),backImage=b.backImage?productImage(b.backImage):'',price=integer(b.price,0,100000)
  if(typeof b.active!=='boolean'||!/^#[a-f0-9]{6}$/i.test(b.swatch||''))fail('ตรวจสอบสถานะและสีสินค้า')
  if(!b.sizes||typeof b.sizes!=='object'||Array.isArray(b.sizes)||Object.keys(b.sizes).length!==sizes.length||sizes.some(size=>!Object.hasOwn(b.sizes,size)))fail('กรุณาระบุสต็อกให้ครบทุกไซซ์')
  for(const size of sizes)integer(b.sizes[size],0,99999)
  values={name,accent,description,image,backImage,price}
 }
 await this.atomic(async()=>{
  const current=await this.first('SELECT * FROM product_details WHERE id=?',id)
  if(action==='create'){
   if(current||await this.first('SELECT id FROM item WHERE id=?',id))fail('รหัสสินค้านี้เคยใช้งานแล้ว กรุณาใช้รหัสใหม่',409)
   await this.write('INSERT INTO item(id,price) VALUES(?,?)',id,values.price)
   await this.write('INSERT INTO product_details(id,name,accent,description,image,back_image,swatch,active) VALUES(?,?,?,?,?,?,?,?)',id,values.name,values.accent,values.description,values.image,values.backImage,b.swatch,b.active?1:0)
   for(const size of sizes)await this.write('INSERT INTO stock VALUES(?,?,?)',id,size,b.sizes[size])
  }else{
   if(!current||current.deleted)fail('ไม่พบสินค้า',404)
   if(b.version!==current.version)fail('สินค้าเปลี่ยนแปลงแล้ว กรุณาเปิดรายการใหม่',409)
   if(action==='delete')await this.write('UPDATE product_details SET deleted=1,active=0,version=version+1 WHERE id=?',id)
   else{
    await this.write('UPDATE item SET price=? WHERE id=?',values.price,id)
    await this.write('UPDATE product_details SET name=?,accent=?,description=?,image=?,back_image=?,swatch=?,active=?,version=version+1 WHERE id=?',values.name,values.accent,values.description,values.image,values.backImage,b.swatch,b.active?1:0,id)
    for(const size of sizes)await this.write('UPDATE stock SET qty=? WHERE id=? AND size=?',b.sizes[size],id,size)
   }
  }
 })
 return json({ok:true},action==='create'?201:200)
 }
 if(post&&path==='/admin/stock'){
 if(typeof b.id!=='string'||!sizes.includes(b.size))fail('รุ่นหรือไซซ์ไม่ถูกต้อง')
 const qty=integer(b.stock,0,99999),price=integer(b.price,0,100000)
 await this.atomic(async()=>{if(!await this.first('SELECT id FROM product_details WHERE id=? AND deleted=0',b.id))fail('ไม่พบสินค้า',404);await this.write('UPDATE stock SET qty=? WHERE id=? AND size=?',qty,b.id,b.size);await this.write('UPDATE item SET price=? WHERE id=?',price,b.id);await this.write('UPDATE product_details SET version=version+1 WHERE id=?',b.id)})
 return json({ok:true})
 }
 if(post&&path==='/admin/promotion'){
 const code=field(b.code,1,32).toUpperCase(),action=b.action||'save'
 if(!/^[A-Z0-9_-]+$/.test(code)||!['save','create','update','delete'].includes(action))fail('ตรวจสอบรหัสโปรโมชัน')
 let expires,percent,cap
 if(action!=='delete'){
  expires=field(b.expires,10,10);percent=integer(b.percent,1,99);cap=integer(b.limit,1,1000000)
  if(!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(Date.parse(expires))||new Date(expires).toISOString().slice(0,10)!==expires||typeof b.active!=='boolean')fail('ตรวจสอบสถานะและวันหมดอายุ')
 }
 await this.atomic(async()=>{
  const current=await this.first('SELECT * FROM promo WHERE code=?',code)
  if(current?.deleted)fail('รหัสโปรโมชันนี้ถูกลบแล้ว กรุณาใช้รหัสใหม่',409)
  if(action==='create'&&current)fail('มีรหัสโปรโมชันนี้แล้ว',409)
  if(['update','delete'].includes(action)){
   if(!current)fail('ไม่พบโปรโมชัน',404)
   if(b.version!==current.version)fail('โปรโมชันเปลี่ยนแปลงแล้ว กรุณาเปิดรายการใหม่',409)
  }
  if(action==='delete')await this.write('UPDATE promo SET deleted=1,active=0,version=version+1 WHERE code=?',code)
  else{
   if(current&&cap<current.used)fail('จำนวนสิทธิ์ต้องไม่น้อยกว่าสิทธิ์ที่ใช้หรือจองแล้ว',409)
   await this.write('INSERT INTO promo(code,percent,active,cap,expires) VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET percent=excluded.percent,active=excluded.active,cap=excluded.cap,expires=excluded.expires,version=promo.version+1',code,percent,b.active?1:0,cap,expires)
  }
 })
 return json({ok:true})
 }
 if(post&&path==='/admin/order'){const id=field(b.id,36,36),o=await this.first('SELECT * FROM orders WHERE id=?',id);if(!o)fail('ไม่พบคำสั่งซื้อ',404)
 if(b.status==='paid'&&['pending','review'].includes(o.status)){const ref=field(b.reference,4,100).toUpperCase();await this.atomic(async()=>{if(!(await this.first("SELECT id FROM orders WHERE id=? AND (status='review' OR (status='pending' AND expires>?))",id,Date.now())))fail('คำสั่งซื้อหมดอายุหรือยืนยันแล้ว',409);if(await this.first('SELECT reference FROM payment WHERE upper(reference)=?',ref))fail('ใช้เลขอ้างอิงนี้แล้ว',409);const claimed=await this.first('SELECT order_id FROM slip_transaction WHERE reference=?',ref);if(claimed&&claimed.order_id!==id)fail('เลขธุรกรรมนี้ถูกใช้กับออเดอร์อื่นแล้ว',409);const checked=await this.first("SELECT status,reference FROM payment_slip WHERE order_id=? ORDER BY rowid DESC LIMIT 1",id);if(checked?.status==='verified'&&checked.reference!==ref)fail('เลขอ้างอิงไม่ตรงกับผลตรวจสลิป กรุณาใช้เลขอ้างอิงที่ตรวจผ่าน',409);await this.write('INSERT INTO payment VALUES(?,?)',ref,id);await this.write("UPDATE orders SET status='paid' WHERE id=?",id)})}
 else if(b.status==='cancelled'&&o.status==='pending'){
 await this.atomic(async()=>{
  const current=await this.first("SELECT * FROM orders WHERE id=? AND status='pending'",id)
  if(!current)fail('ออเดอร์เปลี่ยนสถานะแล้ว กรุณาเปิดรายการใหม่',409)
  const reported=await this.first('SELECT order_id FROM transfer_notice WHERE order_id=?',id),slip=await this.first('SELECT id FROM payment_slip WHERE order_id=? LIMIT 1',id),payment=await this.first('SELECT orderId FROM payment WHERE orderId=?',id),claimed=await this.first('SELECT order_id FROM slip_transaction WHERE order_id=? LIMIT 1',id)
  if(reported||slip||payment||claimed)fail('รายการนี้มีหลักฐานการชำระ กรุณาตรวจยอดก่อนดำเนินการ',409)
  await this.releaseOrder(current,'cancelled')
 });return json({ok:true})
 }
 else if(b.status==='rejected'&&o.status==='review'){await this.atomic(async()=>{const current=await this.first("SELECT * FROM orders WHERE id=? AND status='review'",id);if(!current)fail('รายการเปลี่ยนแล้ว',409);await this.releaseOrder(current,'rejected')})}
 else if(b.status==='shipped'&&o.status==='paid'){await this.atomic(async()=>{if(!(await this.first("SELECT id FROM orders WHERE id=? AND status='paid'",id)))fail('รายการเปลี่ยนแล้ว',409);await this.write("UPDATE orders SET status='shipped',tracking=? WHERE id=?",field(b.tracking,4,100),id)})}else fail('สถานะรายการไม่อนุญาตให้เปลี่ยน',409);return json({ok:true})}
 }
 fail('ไม่พบรายการ',404)
 }
}

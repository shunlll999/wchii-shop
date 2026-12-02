import assert from 'node:assert/strict'
import shop from '../lib/shop.js'
import {openDatabase} from '../lib/database.js'
const {DB,sql}=openDatabase(':memory:'),env={DB,ADMIN_PASSWORD:crypto.randomUUID(),TRUST_PROXY_IP_HEADER:'x-test-ip'}
let ip=0
async function api(path,body,cookie){const response=await shop.fetch(new Request('https://shop.test/api'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://shop.test','content-type':'application/json','x-test-ip':String(++ip),...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}}
const adm=(await api('/admin/login',{password:env.ADMIN_PASSWORD})).cookie
await api('/admin/settings',{enabled:true,shipping:40,paymentUrl:'https://example.invalid/qr.png',confirmation:'SCB 8848'},adm)
await api('/admin/stock',{id:'01',size:'S',price:650,stock:20},adm)
await api('/admin/promotion',{code:'CANCEL',percent:10,active:true,limit:10,expires:'2030-01-01'},adm)
async function create(){const key=crypto.randomUUID(),result=await api('/orders',{key,coupon:'CANCEL',items:[{id:'01',size:'S',qty:1}],shipping:{name:'Cancel Customer',phone:'0890000000',address:'123 Bangkok Thailand',postcode:'10110'}});assert.equal(result.status,201);return {id:result.data.id,key}}
const quantity=()=>sql.prepare("SELECT qty FROM stock WHERE id='01' AND size='S'").get().qty
const used=()=>sql.prepare("SELECT used FROM promo WHERE code='CANCEL'").get().used
const order=await create(),before=quantity(),couponBefore=used()
assert.equal((await api('/admin/order',{id:order.id,status:'cancelled'})).status,403)
assert.equal((await api('/admin/order',{id:order.id,status:'cancelled'},adm)).status,200)
assert.equal(quantity(),before+1);assert.equal(used(),couponBefore-1)
assert.equal((await api('/admin/order',{id:order.id,status:'cancelled'},adm)).status,409)
assert.equal(quantity(),before+1)
assert.equal(sql.prepare('SELECT status FROM order_event WHERE order_id=? ORDER BY id DESC LIMIT 1').get(order.id).status,'cancelled')
const reported=await create();await api('/order-status',{...reported,action:'report',reference:'REPORT1234'})
assert.equal((await api('/admin/order',{id:reported.id,status:'cancelled'},adm)).status,409)
const paid=await create();await api('/admin/order',{id:paid.id,status:'paid',reference:'PAYMENT1234'},adm)
assert.equal((await api('/admin/order',{id:paid.id,status:'cancelled'},adm)).status,409)
const flagged=await create();sql.prepare('INSERT INTO transfer_notice VALUES(?,?,?)').run(flagged.id,'LEGACY-PENDING',Date.now())
const flaggedStock=quantity();assert.equal((await api('/admin/order',{id:flagged.id,status:'cancelled'},adm)).status,409);assert.equal(quantity(),flaggedStock)
const expired=await create(),reserved=quantity();sql.prepare('UPDATE orders SET expires=0 WHERE id=?').run(expired.id)
assert.equal((await api('/admin/order',{id:expired.id,status:'cancelled'},adm)).status,409);assert.equal(quantity(),reserved+1)
const race=await create(),raceStock=quantity()
await Promise.all([api('/admin/order',{id:race.id,status:'cancelled'},adm),api('/order-status',{...race,action:'report',reference:'RACE1234'})])
const final=sql.prepare('SELECT status FROM orders WHERE id=?').get(race.id).status
assert.ok(['cancelled','review'].includes(final));assert.equal(quantity(),raceStock+(final==='cancelled'?1:0))
console.log('PASS: admin unpaid cancellation authorization, stock/coupon release once, history retention, reported/paid protection, expiry and race with transfer notice')
sql.close()

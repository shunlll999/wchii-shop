import assert from 'node:assert/strict'
import shop from '../lib/shop.js'
import {openDatabase} from '../lib/database.js'
import {slipConfiguration} from '../lib/slip-provider.js'
const {DB,sql}=openDatabase(':memory:')
let ip=0,serial=0,calls=0,providerReply
const env={DB,ADMIN_PASSWORD:crypto.randomUUID(),SLIP_PROVIDER:'easyslip',EASYSLIP_API_KEY:'test-secret-do-not-expose',SLIP_RECEIVER_BANK:'014',SLIP_RECEIVER_ACCOUNT:'1234568848',SLIP_AUTO_CONFIRM:'true',TRUST_PROXY_IP_HEADER:'x-test-ip',SLIP_FETCH:async(url,options)=>{calls++;assert.equal(url,'https://api.easyslip.com/v2/verify/bank');assert.equal(options.headers.Authorization,'Bearer test-secret-do-not-expose');const payload=JSON.parse(options.body);assert.equal(payload.matchAccount,true);assert.equal(payload.checkDuplicate,true);assert.equal(payload.matchAmount,540);return providerReply(payload,options)}}
async function api(path,body,cookie){const response=await shop.fetch(new Request('https://shop.test/api'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://shop.test','content-type':'application/json','x-test-ip':String(++ip),...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}}
const adm=(await api('/admin/login',{password:env.ADMIN_PASSWORD})).cookie
await api('/admin/settings',{enabled:true,shipping:40,paymentUrl:'https://example.invalid/qr.png',confirmation:'SCB 8848'},adm)
await api('/admin/stock',{id:'01',size:'S',price:500,stock:100},adm)
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aS1sAAAAASUVORK5CYII=','base64')
function image(){return 'data:image/png;base64,'+Buffer.concat([png,Buffer.from(String(++serial))]).toString('base64')}
async function order(){const key=crypto.randomUUID(),created=await api('/orders',{key,items:[{id:'01',size:'S',qty:1}],shipping:{name:'Slip Customer',phone:'0890000000',address:'123 Bangkok Thailand',postcode:'10110'}});assert.equal(created.status,201);return {id:created.data.id,key}}
const upload=(o,img=image())=>api('/order-status',{...o,action:'upload-slip',slip:img})
const view=o=>api('/order-status',{...o,action:'view'})
function successful(overrides={}){const data={isDuplicate:false,isAmountMatched:true,amountInOrder:540,amountInSlip:540,matchedAccount:{bank:{code:'014'},bankNumber:'1234568848'},rawSlip:{transRef:'BANK-'+crypto.randomUUID(),date:new Date().toISOString(),countryCode:'TH',amount:{amount:540,local:{amount:540,currency:'THB'}},receiver:{bank:{id:'014'},account:{bank:{account:'xxxxxx8848'}}}}};return {...data,...overrides}}
function reply(data,status=200){return new Response(JSON.stringify({success:true,data}),{status,headers:{'content-type':'application/json'}})}
const first=await order(),firstImage=image();providerReply=()=>reply(successful())
assert.equal((await upload({...first,key:'wrong'},firstImage)).status,404)
assert.equal(calls,0)
const accepted=await upload(first,firstImage)
assert.equal(accepted.status,200);assert.equal(accepted.data.status,'paid');assert.equal(accepted.data.slip.status,'verified');assert.equal(accepted.data.slip.amount,540)
assert.equal(accepted.data.slip.receiverMask,'••••8848')
assert.equal(calls,1)
assert.equal(JSON.stringify(accepted.data).includes(firstImage),false)
assert.equal(JSON.stringify((await api('/admin',undefined,adm)).data).includes(env.EASYSLIP_API_KEY),false)
assert.equal((await upload(first,firstImage)).data.status,'paid');assert.equal(calls,1)
assert.equal((await api('/order-status',{...first,action:'slip-image'})).data.image,firstImage)
assert.equal((await api('/order-status',{...first,key:'wrong',action:'slip-image'})).status,404)
assert.equal((await api('/admin/slip?'+new URLSearchParams({orderId:first.id,id:accepted.data.slip.id}))).status,403)
assert.equal((await api('/admin/slip?'+new URLSearchParams({orderId:first.id,id:accepted.data.slip.id}),undefined,adm)).data.image,firstImage)
assert.equal((await api('/admin/check-slip',{id:first.id})).status,403)
const second=await order(),before=calls,duplicateImage=await upload(second,firstImage)
assert.equal(duplicateImage.data.status,'review');assert.equal(duplicateImage.data.slip.status,'duplicate');assert.equal(calls,before)
providerReply=()=>reply(successful({rawSlip:{...successful().rawSlip,transRef:accepted.data.slip.reference}}))
const duplicateTransaction=await upload(second)
assert.equal(duplicateTransaction.data.slip.status,'duplicate');assert.equal(duplicateTransaction.data.status,'review')
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM payment').get().n,1)
const checks=[
 ['amount_mismatch',()=>successful({amountInSlip:539.99})],
 ['amount_mismatch',()=>successful({isAmountMatched:false})],
 ['receiver_mismatch',()=>successful({matchedAccount:{bank:{code:'014'},bankNumber:'0000008848'}})],
 ['receiver_mismatch',()=>successful({matchedAccount:null})],
 ['receiver_mismatch',()=>{const value=successful();value.rawSlip.receiver.bank.id='004';return value}],
 ['receiver_mismatch',()=>{const value=successful();value.rawSlip.amount.local.currency='USD';return value}],
 ['stale',()=>{const value=successful();value.rawSlip.date=new Date(Date.now()-3600000).toISOString();return value}],
 ['stale',()=>{const value=successful();value.rawSlip.date=new Date(Date.now()+3600000).toISOString();return value}],
 ['duplicate',()=>successful({isDuplicate:true})],
 ['service_error',()=>{const value=successful();delete value.isAmountMatched;return value}],
]
for(const [expected,build] of checks){const o=await order();providerReply=()=>reply(build());const result=await upload(o);assert.equal(result.status,200);assert.equal(result.data.status,'review');assert.equal(result.data.slip.status,expected)}
const invalid=await order();providerReply=()=>new Response(JSON.stringify({success:false,error:{code:'SLIP_NOT_FOUND',message:'internal diagnostic'}}),{status:404})
assert.equal((await upload(invalid)).data.slip.status,'invalid')
const outage=await order();providerReply=()=>{throw Error('upstream-key-should-not-leak')}
const unavailable=await upload(outage)
assert.equal(unavailable.data.slip.status,'service_error');assert.equal(unavailable.data.status,'review');assert.equal(JSON.stringify(unavailable).includes('upstream-key'),false)
providerReply=()=>reply(successful())
assert.equal((await api('/admin/check-slip',{id:outage.id},adm)).data.status,'paid')
const malformed=await order();const oldCalls=calls
assert.equal((await upload(malformed,'data:image/png;base64,aGVsbG8=')).status,400);assert.equal(calls,oldCalls)
const oversized=Buffer.alloc(2*1024*1024+1);png.copy(oversized)
assert.equal((await upload(malformed,'data:image/png;base64,'+oversized.toString('base64'))).status,400)
// A provider configuration without a full receiving account never auto-confirms.
assert.equal(slipConfiguration({...env,SLIP_RECEIVER_ACCOUNT:'8848'}).ready,false)
env.SLIP_PROVIDER='manual'
const manual=await order(),manualImage=image(),manualCalls=calls,manualResult=await upload(manual,manualImage)
assert.equal(manualResult.data.slip.status,'manual');assert.equal(manualResult.data.status,'review');assert.equal(calls,manualCalls)
assert.equal((await api('/admin/order',{id:manual.id,status:'paid',reference:'MANUAL-REAL-BANK-123'},adm)).status,200)
const pending=await order();await api('/order-status',{...pending,action:'cancel'})
assert.equal((await upload(pending)).status,409)
const expired=await order();sql.prepare('UPDATE orders SET expires=0 WHERE id=?').run(expired.id)
assert.equal((await upload(expired)).status,409)
env.SLIP_PROVIDER='easyslip';env.SLIP_AUTO_CONFIRM='false'
const assisted=await order();providerReply=()=>reply(successful());const assistance=await upload(assisted)
assert.equal(assistance.data.slip.status,'verified');assert.equal(assistance.data.status,'review')
assert.equal((await api('/admin/order',{id:assisted.id,status:'paid',reference:'NOT-THE-VERIFIED-REFERENCE'},adm)).status,409)
assert.equal((await api('/admin/order',{id:assisted.id,status:'paid',reference:assistance.data.slip.reference},adm)).status,200)
// Two concurrent provider results cannot consume the same bank transaction twice.
env.SLIP_AUTO_CONFIRM='true'
const raceA=await order(),raceB=await order(),sharedReference='SHARED-'+crypto.randomUUID()
providerReply=()=>reply(successful({rawSlip:{...successful().rawSlip,transRef:sharedReference}}))
const raced=await Promise.all([upload(raceA),upload(raceB)])
assert.ok(raced.every(r=>r.status===200||r.status===409))
const raceStates=await Promise.all([view(raceA),view(raceB)])
assert.equal(raceStates.filter(r=>r.data.status==='paid').length,1)
// Upload retries during an in-flight request don't invoke the provider again.
const slow=await order(),slowImage=image();let release
providerReply=()=>new Promise(resolve=>{release=()=>resolve(reply(successful()))})
const slowRequest=upload(slow,slowImage)
while(!release)await new Promise(resolve=>setTimeout(resolve,1))
const slowCalls=calls
assert.equal((await upload(slow,slowImage)).data.slip.status,'checking');assert.equal(calls,slowCalls)
release();assert.equal((await slowRequest).data.status,'paid')
// Demo never sends images to the external provider or auto-confirms payments.
env.DEMO='true';const demo=await order(),demoCalls=calls
assert.equal((await upload(demo)).data.slip.status,'manual');assert.equal(calls,demoCalls)
env.DEMO='false'
// SlipOK multipart adapter: bank account and currency are checked locally as well.
env.SLIP_PROVIDER='slipok';env.SLIPOK_API_KEY='slipok-test-secret';env.SLIPOK_BRANCH_ID='12345'
env.SLIP_FETCH=async(url,options)=>{assert.equal(url,'https://api.slipok.com/api/line/apikey/12345');assert.equal(options.headers['x-authorization'],'slipok-test-secret');assert.equal(options.body.get('log'),'true');assert.equal(options.body.get('amount'),'540');assert.ok(options.body.get('files') instanceof Blob);return reply({success:true,transRef:'SLIPOK-'+crypto.randomUUID(),transTimestamp:new Date().toISOString(),amount:540,receivingBank:'014',receiver:{account:{value:'xxxxxx8848'}},countryCode:'TH',paidLocalCurrency:'764'})}
const slipok=await order();assert.equal((await upload(slipok)).data.status,'paid')
assert.equal(sql.prepare('PRAGMA integrity_check').get().integrity_check,'ok')
console.log('PASS: slip ownership/privacy, image validation, manual mode, EasySlip/SlipOK contracts, exact amount/full-account checks, time/currency checks, duplicate images/transactions, retries, outage fallback, concurrent confirmation, demo isolation, manual approval and expired/cancelled orders')
sql.close()

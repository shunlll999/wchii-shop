import assert from 'node:assert/strict'
import sharp from 'sharp'
import {extractReferences} from '../lib/slip-reference.js'
import {readSlipReference,closeOCR} from '../lib/slip-ocr.js'
import shop from '../lib/shop.js'
import {openDatabase} from '../lib/database.js'
assert.equal(extractReferences('Reference No: 202612011234567890')[0].reference,'202612011234567890')
assert.equal(extractReferences('เลขที่รายการ\n๒๐๒๖๑๒๐๑๑๒๓๔๕๖๗๘๙๐')[0].reference,'202612011234567890')
assert.equal(extractReferences('Transaction ID: ABC2026120112345678')[0].reference,'ABC2026120112345678')
assert.deepEqual(extractReferences('Phone 0890000000\nAccount xxxxxx8848\nDate 2026-12-01\nAmount 650.00'),[])
assert.equal(extractReferences('9999999999999999\nเลขอ้างอิง: 123456789012345678')[0].reference,'123456789012345678')
const {DB,sql}=openDatabase(':memory:');let ocrCalls=0
const env={DB,ADMIN_PASSWORD:crypto.randomUUID(),SLIP_PROVIDER:'manual',SLIP_OCR:async image=>{ocrCalls++;return readSlipReference(image)}}
async function api(path,body,cookie){const response=await shop.fetch(new Request('https://shop.test/api'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://shop.test','content-type':'application/json',...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}}
try{
 const adm=(await api('/admin/login',{password:env.ADMIN_PASSWORD})).cookie
 await api('/admin/settings',{enabled:true,shipping:40,paymentUrl:'https://example.invalid/qr.png',confirmation:'SCB 8848'},adm)
 await api('/admin/stock',{id:'01',size:'S',price:650,stock:5},adm)
 const key=crypto.randomUUID(),order=await api('/orders',{key,items:[{id:'01',size:'S',qty:1}],shipping:{name:'OCR Customer',phone:'0890000000',address:'123 Bangkok Thailand',postcode:'10110'}})
 const credentials={id:order.data.id,key}
 const svg='<svg width="1000" height="700" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><g fill="black" font-family="Arial" font-size="38"><text x="50" y="100">TRANSFER RECEIPT TEST</text><text x="50" y="220">Reference No: 202612011234567890</text><text x="50" y="340">Amount: THB 690.00</text><text x="50" y="460">For local OCR testing only</text></g></svg>'
 const buffer=await sharp(Buffer.from(svg)).png().toBuffer(),image='data:image/png;base64,'+buffer.toString('base64')
 assert.equal((await api('/order-status',{...credentials,key:'wrong',action:'read-slip',slip:image})).status,404);assert.equal(ocrCalls,0)
 const read=await api('/order-status',{...credentials,action:'read-slip',slip:image})
 assert.equal(read.status,200);assert.equal(read.data.ocr.reference,'202612011234567890');assert.equal(read.data.ocr.status,'read')
 assert.equal((await api('/order-status',{...credentials,action:'view'})).data.status,'pending')
 const sent=await api('/order-status',{...credentials,action:'upload-slip',slip:image,reference:'202612011234567890'})
 assert.equal(sent.status,200);assert.equal(sent.data.status,'review');assert.equal(sent.data.slip.status,'manual');assert.equal(sent.data.slip.ocr.reference,'202612011234567890')
 assert.equal(sent.data.slip.reference,null) // OCR text is never marked as a bank-verified reference.
 const adminOrder=(await api('/admin/order?id='+credentials.id,undefined,adm)).data
 assert.equal(adminOrder.slip.ocr.reference,'202612011234567890')
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM payment').get().n,0)
 const blank=await sharp({create:{width:300,height:300,channels:3,background:'#fff'}}).png().toBuffer()
 const noText=await readSlipReference('data:image/png;base64,'+blank.toString('base64'))
 assert.equal(noText.reference,null);assert.equal(noText.status,'not_found')
 console.log('PASS: local Thai/English OCR models read a real test image, reference extraction excludes common phone/date/account noise, owner checks precede OCR, preview keeps order pending, upload stores OCR separately, no payment auto-confirmed from OCR, blank-image fallback')
}finally{await closeOCR();sql.close()}

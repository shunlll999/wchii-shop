import assert from 'node:assert/strict'
import QRCode from 'qrcode'
import sharp from 'sharp'
import {crc16,parseSlipQR,readMiniQR} from '../lib/slip-qr.js'
import {readSlipReference,closeOCR} from '../lib/slip-ocr.js'
import shop from '../lib/shop.js'
import {openDatabase} from '../lib/database.js'
const tlv=(tag,value)=>tag+String(value.length).padStart(2,'0')+value
const reference='202612011234567890',nested=tlv('00','000001')+tlv('01','014')+tlv('02',reference),base=tlv('00',nested)+tlv('51','TH')+'9104',payload=base+crc16(base)
assert.equal(crc16('123456789'),'29B1')
assert.deepEqual(parseSlipQR(payload),{reference,sendingBank:'014'})
assert.equal(parseSlipQR(payload.slice(0,-1)+(payload.endsWith('0')?'1':'0')),null)
assert.equal(parseSlipQR('https://example.invalid/?transRef='+reference),null)
assert.equal(parseSlipQR(''),null)
assert.equal(parseSlipQR(payload+'5102TH'),null)
const badNested=tlv('00','000001')+tlv('01','014')+tlv('02',reference)+tlv('02','BAD12345'),badBase=tlv('00',badNested)+tlv('51','TH')+'9104'
assert.equal(parseSlipQR(badBase+crc16(badBase)),null)
const qr=await QRCode.toBuffer(payload,{width:300,margin:4,errorCorrectionLevel:'M'})
const source=await readMiniQR(qr)
assert.equal(source.source,'qr');assert.equal(source.reference,reference)
assert.equal((await readMiniQR(await sharp(qr).rotate(90).toBuffer())).reference,reference)
// A small mini-QR in the bottom corner of a portrait slip is also found.
const slip=await sharp({create:{width:800,height:1200,channels:3,background:'#fff'}}).composite([{input:qr,left:450,top:850}]).png().toBuffer()
const result=await readSlipReference('data:image/png;base64,'+slip.toString('base64'))
assert.equal(result.status,'qr_read');assert.equal(result.reference,reference);assert.equal(result.confidence,null)
const paymentBase=tlv('00','01')+tlv('29','0016A000000677010111')+tlv('53','764')+tlv('58','TH')+'6304',payment=paymentBase+crc16(paymentBase)
assert.equal(parseSlipQR(payment),null)
const paymentQR=await QRCode.toBuffer(payment,{width:300,margin:4})
assert.equal((await readMiniQR(paymentQR)).reference,null)
assert.match((await readSlipReference('data:image/png;base64,'+paymentQR.toString('base64'))).message,/QR รับเงิน/)
const {DB,sql}=openDatabase(':memory:'),env={DB,ADMIN_PASSWORD:crypto.randomUUID(),SLIP_PROVIDER:'manual',SLIP_OCR:readSlipReference}
async function api(path,body,cookie){const response=await shop.fetch(new Request('https://shop.test/api'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://shop.test','content-type':'application/json',...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:response.status,data:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]}}
try{
 const adm=(await api('/admin/login',{password:env.ADMIN_PASSWORD})).cookie
 await api('/admin/settings',{enabled:true,shipping:40,paymentUrl:'https://example.invalid/qr.png',confirmation:'SCB 8848'},adm)
 await api('/admin/stock',{id:'01',size:'S',price:650,stock:5},adm)
 const key=crypto.randomUUID(),created=await api('/orders',{key,items:[{id:'01',size:'S',qty:1}],shipping:{name:'QR Customer',phone:'0890000000',address:'123 Bangkok Thailand',postcode:'10110'}}),credentials={id:created.data.id,key},image='data:image/png;base64,'+slip.toString('base64')
 const preview=await api('/order-status',{...credentials,action:'read-slip',slip:image})
 assert.equal(preview.data.ocr.source,'qr');assert.equal(preview.data.ocr.reference,reference)
 const uploaded=await api('/order-status',{...credentials,action:'upload-slip',slip:image,reference})
 assert.equal(uploaded.data.status,'review');assert.equal(uploaded.data.slip.ocr.source,'qr');assert.equal(uploaded.data.slip.ocr.reference,reference)
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM payment').get().n,0)
 console.log('PASS: mini-QR decoding, CRC, rotated/corner images, malformed/duplicate tags, payment-QR rejection, QR-first preview/persistence and no automatic payment from QR data')
}finally{sql.close();await closeOCR()}

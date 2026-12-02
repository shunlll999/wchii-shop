import {validateImageDataUrl} from './image-upload.js'
import {slipConfiguration,verifySlip} from './slip-provider.js'
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})}
const random=()=>crypto.randomUUID()
export async function slipSummary(shop,orderId){
 const row=await shop.first('SELECT id,status,message,provider,reference,amount_cents,transfer_at,receiver_bank,receiver_mask,created,checked,started,ocr_reference,ocr_candidates,ocr_status,ocr_message,ocr_confidence FROM payment_slip WHERE order_id=? ORDER BY rowid DESC LIMIT 1',orderId)
 if(!row)return null
 const expired=row.status==='checking'&&row.started<Date.now()-60000
 return {id:row.id,status:expired?'service_error':row.status,message:expired?'การตรวจใช้เวลานาน กรุณาให้ผู้ดูแลสั่งตรวจซ้ำ':row.message,provider:row.provider,reference:row.reference,amount:row.amount_cents===null?null:row.amount_cents/100,transferAt:row.transfer_at,receiverBank:row.receiver_bank,receiverMask:row.receiver_mask,created:row.created,checked:row.checked,ocr:{source:row.ocr_status==='qr_read'?'qr':'ocr',reference:row.ocr_reference,candidates:JSON.parse(row.ocr_candidates),status:row.ocr_status,message:row.ocr_message,confidence:row.ocr_confidence}}
}
async function hashImage(image){const bytes=Uint8Array.from(atob(image.split(',')[1]),char=>char.charCodeAt(0));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('')}
export async function uploadSlip(shop,order,image,reference=''){
 validateImageDataUrl(image,2*1024*1024)
 const hash=await hashImage(image),config=slipConfiguration(shop.env),id=random(),claim=random(),now=Date.now()
 let existing,shouldVerify=false
 await shop.atomic(async()=>{
  const current=await shop.first('SELECT * FROM orders WHERE id=?',order.id)
  if(!current)fail('ไม่พบออเดอร์',404)
  existing=await shop.first('SELECT id FROM payment_slip WHERE order_id=? AND image_hash=?',order.id,hash)
  if(existing)return // Lost-response retries return the existing result without spending quota twice.
  if(!['pending','review'].includes(current.status)||(current.status==='pending'&&current.expires<=now))fail('ออเดอร์นี้ไม่อยู่ในสถานะรับสลิป',409)
  if(await shop.first("SELECT id FROM payment_slip WHERE order_id=? AND status='checking' AND started>?",order.id,now-60000))fail('กำลังตรวจสลิป กรุณารอผลก่อนส่งใหม่',409)
  const duplicate=await shop.first('SELECT id FROM payment_slip WHERE image_hash=? AND order_id<>? LIMIT 1',hash,order.id)
  shouldVerify=!duplicate&&config.ready&&shop.env.DEMO!=='true'
  const status=duplicate?'duplicate':shouldVerify?'checking':'manual',message=duplicate?'ภาพสลิปนี้ถูกส่งกับออเดอร์อื่นแล้ว กรุณาให้ร้านตรวจสอบ':shouldVerify?'กำลังตรวจธุรกรรมกับผู้ให้บริการ':'ร้านได้รับสลิปแล้ว รอผู้ดูแลตรวจยอดเงินจริง'
  await shop.write('INSERT INTO payment_slip(id,order_id,image_hash,image,status,message,provider,created,claim,attempts,started) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,order.id,hash,image,status,message,config.provider,now,claim,shouldVerify?1:0,shouldVerify?now:null)
  await shop.write('INSERT INTO transfer_notice VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET reference=excluded.reference,reported_at=excluded.reported_at',order.id,reference||'แนบสลิป',now)
  await shop.write("UPDATE orders SET status='review' WHERE id=?",order.id)
 })
 if(!existing){
  let ocr={status:'unavailable',reference:null,candidates:[],confidence:null,message:'กรุณากรอกเลขอ้างอิงเองหรือให้ผู้ดูแลตรวจจากภาพ'}
  try{if(shop.env.SLIP_OCR)ocr=await shop.env.SLIP_OCR(image)}catch{}
  await shop.write('UPDATE payment_slip SET ocr_reference=?,ocr_candidates=?,ocr_status=?,ocr_message=?,ocr_confidence=? WHERE id=?',ocr.reference||null,JSON.stringify(ocr.candidates||[]),ocr.status,ocr.message,ocr.confidence??null,id)
 }
 if(shouldVerify)await completeCheck(shop,order,id,claim,image)
 return existing?.id||id
}
export async function retrySlip(shop,orderId){
 const config=slipConfiguration(shop.env)
 if(!config.ready||shop.env.DEMO==='true')fail('ยังไม่ได้ตั้งค่าบริการตรวจสลิปและบัญชีผู้รับในเซิร์ฟเวอร์',503)
 const claim=random(),now=Date.now();let slip,order
 await shop.atomic(async()=>{
  order=await shop.first('SELECT * FROM orders WHERE id=?',orderId)
  if(!order||order.status!=='review')fail('ออเดอร์นี้ไม่อยู่ในคิวตรวจสลิป',409)
  slip=await shop.first('SELECT * FROM payment_slip WHERE order_id=? ORDER BY rowid DESC LIMIT 1',orderId)
  if(!slip)fail('ยังไม่มีภาพสลิป',404)
  if(slip.status==='verified'||slip.status==='duplicate')fail('รายการนี้มีผลตรวจแล้ว กรุณาตรวจยอดหรือให้ลูกค้าส่งสลิปใหม่',409)
  if(slip.status==='checking'&&slip.started>now-60000)fail('กำลังตรวจสลิป กรุณารอสักครู่',409)
  if(slip.attempts>=5)fail('ตรวจซ้ำครบจำนวนแล้ว กรุณาตรวจยอดด้วยรายการธนาคาร',429)
  await shop.write("UPDATE payment_slip SET status='checking',message='กำลังตรวจธุรกรรมกับผู้ให้บริการ',provider=?,claim=?,attempts=attempts+1,started=? WHERE id=?",config.provider,claim,now,slip.id)
 })
 await completeCheck(shop,order,slip.id,claim,slip.image)
}
async function completeCheck(shop,order,id,claim,image){
 const outcome=await verifySlip(shop.env,order,image)
 // The provider call is deliberately outside the transaction. Commit only our current claim.
 for(let attempt=0;attempt<3;attempt++){
  try{
   await shop.atomic(async()=>{
    const record=await shop.first('SELECT id,claim,status FROM payment_slip WHERE id=?',id)
    if(!record||record.claim!==claim||record.status!=='checking')return
    const latest=await shop.first('SELECT id FROM payment_slip WHERE order_id=? ORDER BY rowid DESC LIMIT 1',order.id),current=await shop.first('SELECT * FROM orders WHERE id=?',order.id)
    let result={...outcome}
    if(latest?.id!==id||!current||!['review','paid','shipped','completed'].includes(current.status))result={status:'superseded',message:'สถานะออเดอร์หรือสลิปเปลี่ยนแล้ว กรุณาให้ร้านตรวจรายการล่าสุด'}
    if(result.status==='verified'){
     const used=await shop.first('SELECT order_id FROM slip_transaction WHERE reference=?',result.reference),paid=await shop.first('SELECT orderId FROM payment WHERE upper(reference)=?',result.reference)
     if((used&&used.order_id!==order.id)||(paid&&paid.orderId!==order.id))result={status:'duplicate',message:'เลขธุรกรรมนี้ถูกใช้กับออเดอร์อื่นแล้ว'}
     else{
      if(!used)await shop.write('INSERT INTO slip_transaction VALUES(?,?,?)',result.reference,order.id,Date.now())
      if(slipConfiguration(shop.env).autoConfirm&&current.status==='review'){
       if(!paid)await shop.write('INSERT INTO payment VALUES(?,?)',result.reference,order.id)
       await shop.write("UPDATE orders SET status='paid' WHERE id=?",order.id)
      }
     }
    }
    await shop.write('UPDATE payment_slip SET status=?,message=?,reference=?,amount_cents=?,transfer_at=?,receiver_bank=?,receiver_mask=?,checked=? WHERE id=?',result.status,result.message,result.reference||null,result.amountCents??null,result.transferAt??null,result.receiverBank||null,result.receiverMask||null,Date.now(),id)
   })
   return
  }catch(error){if(error.status!==409||attempt===2)throw error}
 }
}

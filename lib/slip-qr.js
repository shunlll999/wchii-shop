import sharp from 'sharp'
import jsQR from 'jsqr'
// Slip Verify mini-QR (tag 00 template, API 000001, bank 01, reference 02).
// CRC checks readability/integrity only; it is not bank authentication.
export function crc16(text){
 let crc=0xffff
 for(const byte of new TextEncoder().encode(text)){crc^=byte<<8;for(let bit=0;bit<8;bit++)crc=((crc&0x8000)?(crc<<1)^0x1021:crc<<1)&0xffff}
 return crc.toString(16).toUpperCase().padStart(4,'0')
}
function fields(text,allowShortCRC=false){
 const out=new Map();let offset=0
 while(offset<text.length){
  if(!/^\d{4}$/.test(text.slice(offset,offset+4)))return null
  const tag=text.slice(offset,offset+2),length=Number(text.slice(offset+2,offset+4)),start=offset
  offset+=4
  if(!length||out.has(tag))return null
  let value=text.slice(offset,offset+length)
  const shortened=allowShortCRC&&tag==='91'&&length===4&&value.length>=1&&value.length<4
  if(value.length!==length&&!shortened)return null
  out.set(tag,{value,start});offset+=value.length
  if(tag==='91'&&offset!==text.length)return null
 }
 return out
}
export function parseSlipQR(payload){
 if(typeof payload!=='string'||payload.length>512||!/^[\x20-\x7e]+$/.test(payload))return null
 const root=fields(payload,true),body=root?.get('00')?.value,checksum=root?.get('91')
 if(!body||root.get('51')?.value!=='TH'||!checksum||!/^[0-9a-f]{1,4}$/i.test(checksum.value))return null
 if(crc16(payload.slice(0,checksum.start+4))!==checksum.value.toUpperCase().padStart(4,'0'))return null
 const nested=fields(body),bank=nested?.get('01')?.value,reference=nested?.get('02')?.value
 if(nested?.get('00')?.value!=='000001'||!/^\d{3}$/.test(bank||'')||!/^[A-Za-z0-9_-]{4,25}$/.test(reference||''))return null
 return {reference,sendingBank:bank}
}
function isPaymentQR(payload){const root=fields(payload);return root?.get('00')?.value==='01'&&Boolean(root.get('29')||root.get('30'))}
export async function readMiniQR(buffer){
 const decoded=await sharp(buffer,{limitInputPixels:16000000}).rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).toColourspace('srgb').ensureAlpha().raw().toBuffer({resolveWithObject:true})
 const {width,height}=decoded.info,regions=[null]
 if(width>=250&&height>=250){const w=Math.ceil(width*.65),h=Math.ceil(height*.65);for(const left of [0,width-w])for(const top of [0,height-h])regions.push({left,top,width:w,height:h})}
 let payment=false
 for(const region of regions){
  const frame=region?await sharp(decoded.data,{raw:decoded.info}).extract(region).raw().toBuffer({resolveWithObject:true}):decoded
  const qr=jsQR(new Uint8ClampedArray(frame.data),frame.info.width,frame.info.height,{inversionAttempts:'attemptBoth'})
  if(!qr)continue
  const slip=parseSlipQR(qr.data)
  if(slip)return {status:'qr_read',source:'qr',reference:slip.reference,candidates:[slip.reference],sendingBank:slip.sendingBank,confidence:null,message:'อ่านเลขอ้างอิงจาก QR บนสลิปแล้ว กรุณาตรวจเทียบก่อนส่ง'}
  payment=payment||isPaymentQR(qr.data)
 }
 if(payment)return {status:'not_found',source:'qr',reference:null,candidates:[],confidence:null,message:'QR นี้เป็น QR รับเงิน กรุณาแนบสลิปหลังโอนที่มี QR ตรวจสอบรายการ'}
 return null
}

// Server-only adapters. URLs are fixed; API keys and raw provider responses never reach the browser.
const result=(status,message,extra={})=>({status,message,...extra})
const digits=value=>String(value||'').replace(/[\s-]/g,'')
export function slipConfiguration(env){
 const provider=env.SLIP_PROVIDER||'manual',bank=String(env.SLIP_RECEIVER_BANK||''),account=digits(env.SLIP_RECEIVER_ACCOUNT)
 const credentials=provider==='easyslip'?Boolean(env.EASYSLIP_API_KEY):provider==='slipok'?Boolean(env.SLIPOK_API_KEY&&/^\d+$/.test(env.SLIPOK_BRANCH_ID||'')):false
 const ready=credentials&&/^\d{3}$/.test(bank)&&/^\d{6,20}$/.test(account)
 return {provider:['manual','easyslip','slipok'].includes(provider)?provider:'manual',ready,autoConfirm:ready&&env.SLIP_AUTO_CONFIRM==='true',receiverBank:bank,receiverMask:account?'••••'+account.slice(-4):'',maxImageBytes:2*1024*1024}
}
export function cents(value){
 const text=String(value??'');if(!/^\d+(?:\.\d{1,2})?$/.test(text))return null
 const [whole,fraction='']=text.split('.'),number=Number(whole)*100+Number(fraction.padEnd(2,'0'))
 return Number.isSafeInteger(number)?number:null
}
function accountMatches(mask,account){
 const value=digits(mask).replace(/[xX*•]/g,'?')
 if(!/^[\d?]+$/.test(value)||value.length!==account.length||(value.match(/\d/g)||[]).length<4)return false
 return [...value].every((char,index)=>char==='?'||char===account[index])
}
function rejected(code){
 if(['1012','DUPLICATE_SLIP','SLIP_DUPLICATE'].includes(code))return result('duplicate','สลิปนี้เคยถูกใช้แล้ว กรุณาให้ร้านตรวจรายการ')
 if(['1013','AMOUNT_MISMATCH'].includes(code))return result('amount_mismatch','ยอดเงินในสลิปไม่ตรงกับยอดคำสั่งซื้อ')
 if(['1014','ACCOUNT_MISMATCH','RECEIVER_MISMATCH'].includes(code))return result('receiver_mismatch','บัญชีผู้รับเงินไม่ตรงกับบัญชีของร้าน')
 if(['1005','1006','1007','1008','1011','SLIP_NOT_FOUND','INVALID_IMAGE','INVALID_PAYLOAD','QR_NOT_FOUND'].includes(code))return result('invalid','ไม่พบธุรกรรมที่ตรวจยืนยันได้ กรุณาส่งสลิปธนาคารที่มี QR ชัดเจน')
 return result('service_error','ยังตรวจอัตโนมัติไม่ได้ ร้านจะตรวจยอดให้ หรือผู้ดูแลสามารถสั่งตรวจซ้ำได้')
}
export async function verifySlip(env,order,image){
 const config=slipConfiguration(env)
 if(!config.ready)return result('manual','ร้านได้รับสลิปแล้ว รอผู้ดูแลตรวจยอดเงินจริง')
 if(env.DEMO==='true')return result('manual','โหมดทดลอง: เก็บสลิปให้ผู้ดูแลทดสอบตรวจ โดยไม่เรียกบริการธนาคาร')
 const fetcher=env.SLIP_FETCH||fetch
 try{
  let response
  if(config.provider==='easyslip'){
   response=await fetcher('https://api.easyslip.com/v2/verify/bank',{method:'POST',headers:{Authorization:'Bearer '+env.EASYSLIP_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({base64:image,remark:order.id,matchAccount:true,matchAmount:order.total,checkDuplicate:true}),signal:AbortSignal.timeout(20000),redirect:'error'})
  }else{
   const [header,base64]=image.split(','),mime=header.slice(5,header.indexOf(';')),binary=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),form=new FormData()
   form.append('files',new Blob([binary],{type:mime}),'slip.'+(mime==='image/jpeg'?'jpg':mime.split('/')[1]));form.append('log','true');form.append('amount',String(order.total))
   response=await fetcher('https://api.slipok.com/api/line/apikey/'+env.SLIPOK_BRANCH_ID,{method:'POST',headers:{'x-authorization':env.SLIPOK_API_KEY},body:form,signal:AbortSignal.timeout(20000),redirect:'error'})
  }
  if(!response.ok&&response.status>=500)return rejected('SERVICE_ERROR')
  // Bound the provider response too; it should contain metadata, never an image.
  const raw=await response.text();if(raw.length>100000)return rejected('INVALID_RESPONSE')
  let payload;try{payload=JSON.parse(raw)}catch{return rejected('INVALID_RESPONSE')}
  if(!response.ok||payload.success!==true)return rejected(String(payload.code||payload.error?.code||''))
  const data=payload.data
  if(!data||typeof data!=='object')return rejected('INVALID_RESPONSE')
  let reference,amount,transferAt,bank,receiver,accountOk,currencyOk,duplicate
  const expected=digits(env.SLIP_RECEIVER_ACCOUNT)
  if(config.provider==='easyslip'){
   const slip=data.rawSlip,matched=data.matchedAccount
   if(!slip||typeof data.isDuplicate!=='boolean'||typeof data.isAmountMatched!=='boolean')return rejected('INVALID_RESPONSE')
   reference=slip.transRef;amount=cents(data.amountInSlip);transferAt=slip.date;bank=matched?.bank?.code;receiver=digits(matched?.bankNumber)
   accountOk=Boolean(matched)&&bank===config.receiverBank&&receiver===expected&&slip.receiver?.bank?.id===config.receiverBank
   // Also compare visible account digits when the bank includes them.
   if(slip.receiver?.account?.bank?.account)accountOk=accountOk&&accountMatches(slip.receiver.account.bank.account,expected)
   currencyOk=slip.countryCode==='TH'&&['THB','764'].includes(slip.amount?.local?.currency)
   duplicate=data.isDuplicate
   if(data.isAmountMatched!==true||cents(slip.amount?.amount)!==cents(order.total))return result('amount_mismatch','ยอดเงินในสลิปไม่ตรงกับยอดคำสั่งซื้อ')
  }else{
   if(data.success!==true)return rejected(String(payload.code||''))
   reference=data.transRef;amount=cents(data.amount);transferAt=data.transTimestamp;bank=data.receivingBank;receiver=data.receiver?.account?.value
   // log=true is mandatory: SlipOK checks its registered branch receiver and duplicates.
   accountOk=bank===config.receiverBank&&accountMatches(receiver,expected)
   currencyOk=data.countryCode==='TH'&&['THB','764'].includes(String(data.paidLocalCurrency||''));duplicate=false
  }
  if(duplicate)return result('duplicate','สลิปนี้เคยถูกตรวจใช้แล้ว กรุณาให้ร้านตรวจรายการ')
  if(amount===null||amount!==cents(order.total))return result('amount_mismatch','ยอดเงินในสลิปไม่ตรงกับยอดคำสั่งซื้อ')
  if(!accountOk||!currencyOk)return result('receiver_mismatch','บัญชีผู้รับหรือสกุลเงินไม่ตรงกับข้อมูลของร้าน')
  if(typeof reference!=='string'||reference.trim().length<4||reference.length>100)return rejected('INVALID_RESPONSE')
  const timestamp=typeof transferAt==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(transferAt)?Date.parse(transferAt):NaN
  if(!Number.isFinite(timestamp))return rejected('INVALID_RESPONSE')
  if(timestamp<order.created-5000||timestamp>Date.now()+300000||timestamp<Date.now()-86400000)return result('stale','เวลาโอนไม่อยู่ในช่วงของออเดอร์นี้ กรุณาให้ร้านตรวจสอบ')
  return result('verified','ตรวจธุรกรรม ยอดเงิน ผู้รับ และเวลาโอนผ่านแล้ว',{reference:reference.trim().toUpperCase(),amountCents:amount,transferAt:timestamp,receiverBank:bank,receiverMask:config.receiverMask})
 }catch{return rejected('SERVICE_ERROR')}
}

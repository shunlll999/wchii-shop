const statuses={pending:'รอชำระเงิน',review:'รอตรวจยอดโอน',paid:'รอจัดส่ง',shipped:'จัดส่งแล้ว',completed:'สำเร็จ',expired:'หมดอายุ',cancelled:'ยกเลิก',rejected:'ไม่พบยอดโอน',refunded:'คืนเงินแล้ว'}
const slipStatuses={manual:'รอแอดมินตรวจ',checking:'กำลังตรวจ',verified:'ตรวจธุรกรรมผ่าน',duplicate:'สลิปซ้ำ',amount_mismatch:'ยอดไม่ตรง',receiver_mismatch:'ผู้รับไม่ตรง',invalid:'ตรวจไม่พบธุรกรรม',stale:'เวลาโอนไม่ตรง',service_error:'ตรวจอัตโนมัติไม่ได้',superseded:'มีรายการใหม่กว่า'}
const text=value=>String(value??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'')
const thaiDate=timestamp=>new Date(timestamp+7*3600000)
export function orderFilters(url){
 const status=url.searchParams.get('status')||'',q=(url.searchParams.get('q')||'').trim()
 if((status&&!Object.hasOwn(statuses,status))||q.length>120)throw Object.assign(Error('สถานะหรือคำค้นไม่ถูกต้อง'),{status:400})
 return {status,q,where:" WHERE (?='' OR orders.status=?) AND (?='' OR instr(lower(orders.id),lower(?))>0 OR instr(lower(orders.name),lower(?))>0 OR instr(orders.phone,?)>0)",args:[status,status,q,q,q,q]}
}
function decorate(sheet,headers,widths,title,note,rows){
 sheet.properties.defaultRowHeight=22
 sheet.columns=widths.map(width=>({width}))
 sheet.mergeCells(1,1,1,headers.length);sheet.getCell(1,1).value=title;sheet.getCell(1,1).font={name:'Tahoma',size:17,bold:true,color:{argb:'FF315B40'}};sheet.getRow(1).height=32
 sheet.mergeCells(2,1,2,headers.length);sheet.getCell(2,1).value=text(note);sheet.getCell(2,1).font={name:'Tahoma',size:10,color:{argb:'FF68756C'}};sheet.getRow(2).height=25
 sheet.mergeCells(3,1,3,headers.length);sheet.getCell(3,1).value='ข้อมูล '+rows.length+' แถว · วันที่และเวลาในไฟล์เป็นเวลาไทย (UTC+7)';sheet.getCell(3,1).font={name:'Tahoma',size:10,color:{argb:'FF68756C'}}
 const header=sheet.getRow(5);header.values=headers;header.height=36;header.eachCell(cell=>{cell.font={name:'Tahoma',size:11,bold:true,color:{argb:'FFFFFFFF'}};cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF315B40'}};cell.alignment={vertical:'middle',wrapText:true}})
 for(let index=0;index<rows.length;index++){
  const row=sheet.getRow(index+6);row.values=rows[index];row.alignment={vertical:'top',wrapText:true};row.font={name:'Tahoma',size:11,color:{argb:'FF202722'}}
  if(index%2===1)row.eachCell({includeEmpty:true},cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF1F6F2'}}})
 }
 sheet.views=[{state:'frozen',xSplit:1,ySplit:5,showGridLines:false}]
 sheet.autoFilter={from:{row:5,column:1},to:{row:Math.max(5,rows.length+5),column:headers.length}}
 sheet.pageSetup={orientation:'landscape',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0}
 sheet.printTitlesRow='1:5'
}
function sum(sheet,column,count){
 const row=sheet.getRow(count+6),cell=row.getCell(column),letter=sheet.getColumn(column).letter
 let total=0;for(let index=6;index<count+6;index++)total+=Number(sheet.getCell(index,column).value)||0
 cell.value=count?{formula:`SUM(${letter}6:${letter}${count+5})`,result:total}:0
 cell.numFmt='#,##0.00;[Red](#,##0.00);"—"';cell.font={name:'Tahoma',size:11,bold:true,color:{argb:'FF315B40'}}
 row.getCell(1).value='รวมตามตัวกรอง';row.getCell(1).font={name:'Tahoma',size:11,bold:true};row.height=28
}
export async function buildOrderWorkbook(orders,filters,now=Date.now()){
 // Loaded only for an authorized export; not included in the customer browser bundle.
 const {default:ExcelJS}=await import('exceljs'),workbook=new ExcelJS.Workbook()
 workbook.creator='Wiiwave Supply';workbook.created=new Date(now);workbook.modified=new Date(now);workbook.calcProperties.fullCalcOnLoad=true
 const note='ส่งออก '+new Date(now).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})+' · สถานะ: '+(statuses[filters.status]||'ทั้งหมด')+' · คำค้น: '+(filters.q||'ทั้งหมด')
 const allLines=[]
 const rows=orders.map(order=>{
  const lines=JSON.parse(order.lines)
  if(allLines.length+lines.length>50000)throw Object.assign(Error('รายการสินค้าเกิน 50,000 แถว กรุณาเลือกสถานะหรือคำค้นให้แคบลงก่อนส่งออก'),{status:413})
  for(const line of lines)allLines.push([text(order.id),thaiDate(order.created),statuses[order.status]||text(order.status),text(line.id),text(line.name||line.id),text(line.size),line.qty,line.price,line.qty*line.price])
  return [text(order.id),thaiDate(order.created),statuses[order.status]||text(order.status),text(order.name),text(order.phone),text(order.address),text(order.postcode),lines.reduce((sum,line)=>sum+line.qty,0),order.subtotal,order.discount,order.shippingFee,order.total,text(order.coupon),text(order.tracking),text(order.bankReference),text(order.readReference),order.slipStatus==='manual'&&['paid','shipped','completed','refunded'].includes(order.status)?'ยืนยันโดยแอดมิน':slipStatuses[order.slipStatus]||'ไม่มีสลิป']
 })
 const summary=workbook.addWorksheet('คำสั่งซื้อ'),items=workbook.addWorksheet('รายการสินค้า')
 decorate(summary,['หมายเลขออเดอร์','วันที่ (เวลาไทย)','สถานะ','ชื่อผู้รับ','โทรศัพท์','ที่อยู่จัดส่ง','รหัสไปรษณีย์','จำนวนชิ้น','ค่าสินค้า (บาท)','ส่วนลด (บาท)','ค่าส่ง (บาท)','ยอดออเดอร์ (บาท)','คูปอง','เลขพัสดุ','เลขอ้างอิงที่ยืนยัน','เลขอ้างอิงที่อ่านได้','ผลตรวจสลิป'],[39,22,20,25,19,58,17,14,19,18,18,21,19,24,31,31,25],'WIIWAVE SUPPLY — รายงานคำสั่งซื้อ',note,rows)
 decorate(items,['หมายเลขออเดอร์','วันที่ (เวลาไทย)','สถานะ','รหัสสินค้า','ชื่อสินค้าตอนสั่งซื้อ','ไซซ์','จำนวน','ราคาต่อชิ้น (บาท)','ค่าสินค้า (บาท)'],[39,22,20,23,34,13,14,23,23],'WIIWAVE SUPPLY — รายการสินค้าในออเดอร์',note+' · ค่าสินค้าไม่รวมส่วนลดและค่าจัดส่งระดับออเดอร์',allLines)
 for(const sheet of [summary,items])sheet.getColumn(2).numFmt='dd/mm/yyyy hh:mm'
 for(const column of [1,5,7,13,14,15,16])summary.getColumn(column).numFmt='@'
 for(const column of [1,4,6])items.getColumn(column).numFmt='@'
 for(const column of [9,10,11,12]){summary.getColumn(column).numFmt='#,##0.00';sum(summary,column,rows.length)}
 for(const column of [8,9])items.getColumn(column).numFmt='#,##0.00'
 sum(items,7,allLines.length);items.getCell(allLines.length+6,7).numFmt='#,##0';sum(items,9,allLines.length)
 for(let index=0;index<orders.length;index++)summary.getRow(index+6).height=Math.min(250,Math.max(30,Math.ceil(text(orders[index].address).length/50)*16,Math.ceil(text(orders[index].name).length/22)*16))
 return new Uint8Array(await workbook.xlsx.writeBuffer())
}

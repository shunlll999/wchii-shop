import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import shop from '../lib/shop.js'
import {openDatabase} from '../lib/database.js'
const {DB,sql}=openDatabase(':memory:'),env={DB,ADMIN_PASSWORD:crypto.randomUUID()}
async function api(path,body,cookie){return shop.fetch(new Request('https://shop.test/api'+path,{method:body===undefined?'GET':'POST',headers:{origin:'https://shop.test','content-type':'application/json',...(cookie?{cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)}),env)}
const auth=await api('/admin/login',{password:env.ADMIN_PASSWORD}),adm=auth.headers.get('set-cookie').split(';')[0]
assert.equal((await api('/admin/orders/export')).status,403)
assert.equal((await api('/admin/orders/export?status=bad',undefined,adm)).status,400)
const key='PRIVATE-GUEST-KEY-DO-NOT-EXPORT'
for(let index=0;index<25;index++){
 const id=crypto.randomUUID(),name=index===0?'=HYPERLINK("https://example.invalid")':'Export Customer '+index
 sql.prepare('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,key+index,'secret-member@example.invalid',name,'0890000000','ทดสอบที่อยู่ กรุงเทพมหานคร','00120',JSON.stringify([{id:'01',name:'ชื่อสินค้าตอนสั่งซื้อ',size:'M',qty:2,price:650}]),1300,130,40,1210,'SAVE10','shipped','00123456789',Date.parse('2026-12-01T00:00:00Z')+index,Date.now()+100000)
}
const response=await api('/admin/orders/export',undefined,adm)
assert.equal(response.status,200)
assert.equal(response.headers.get('content-type'),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
assert.match(response.headers.get('content-disposition'),/attachment; filename="wiiwave-orders-\d{14}\.xlsx"/)
assert.equal(response.headers.get('cache-control'),'no-store')
const buffer=Buffer.from(await response.arrayBuffer())
assert.equal(buffer.subarray(0,2).toString(),'PK')
const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer)
assert.deepEqual(workbook.worksheets.map(sheet=>sheet.name),['คำสั่งซื้อ','รายการสินค้า'])
const summary=workbook.getWorksheet('คำสั่งซื้อ'),lines=workbook.getWorksheet('รายการสินค้า')
assert.equal(summary.rowCount,31) // header row 5 + 25 orders + totals
assert.equal(lines.rowCount,31)
assert.equal(summary.getCell('E6').value,'0890000000');assert.equal(summary.getCell('G6').value,'00120');assert.equal(summary.getCell('N6').value,'00123456789')
assert.equal(summary.getCell('E6').numFmt,'@')
assert.equal(summary.getCell('B6').value.getUTCHours(),7)
assert.equal(summary.getCell('L31').result,1210*25)
assert.equal(summary.getCell('I31').result,1300*25)
assert.equal(lines.getCell('I31').result,1300*25)
assert.equal(lines.getCell('G31').result,50)
assert.equal(lines.getCell('E6').value,'ชื่อสินค้าตอนสั่งซื้อ')
const hostile=summary.getColumn(4).values.find(value=>typeof value==='string'&&value.startsWith('='))
assert.equal(hostile,'=HYPERLINK("https://example.invalid")')
let leak=false;for(const sheet of workbook.worksheets)sheet.eachRow(row=>row.eachCell(cell=>{if(typeof cell.value==='string'&&(cell.value.includes(key)||cell.value.includes('secret-member@example.invalid')))leak=true;if(cell.value===hostile)assert.equal(cell.formula,undefined)}))
assert.equal(leak,false)
assert.equal(summary.views[0].ySplit,5)
const filtered=await api('/admin/orders/export?status=shipped&q='+encodeURIComponent('Export Customer 12'),undefined,adm)
const selected=new ExcelJS.Workbook();await selected.xlsx.load(Buffer.from(await filtered.arrayBuffer()))
assert.equal(selected.getWorksheet('คำสั่งซื้อ').getCell('D6').value,'Export Customer 12')
assert.equal(selected.getWorksheet('คำสั่งซื้อ').rowCount,7)
const emptyResponse=await api('/admin/orders/export?status=paid',undefined,adm),empty=new ExcelJS.Workbook();await empty.xlsx.load(Buffer.from(await emptyResponse.arrayBuffer()))
assert.equal(empty.getWorksheet('คำสั่งซื้อ').getCell('L6').value,0)
assert.equal(empty.getWorksheet('รายการสินค้า').getCell('I6').value,0)
console.log('PASS: protected XLSX export, all pages and filters, empty workbook, Thai labels, timezone, numeric totals, original product names, leading zeros, literal formula-like input, freeze/filter and private-key exclusion')
sql.close()

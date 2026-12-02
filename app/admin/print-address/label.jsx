'use client'
import {useEffect,useState} from 'react'
import {api} from '../components/shared'
const formats={label:{name:'สติกเกอร์ 100 × 150 มม.',width:100,page:'100mm 150mm'},roll80:{name:'กระดาษม้วน 80 มม.',width:80,page:'80mm 150mm'},roll58:{name:'กระดาษม้วน 58 มม.',width:58,page:'58mm 150mm'}}
export default function AddressLabel(){
 const [order,setOrder]=useState(null),[error,setError]=useState(''),[format,setFormat]=useState('label')
 useEffect(()=>{const id=new URLSearchParams(window.location.search).get('id');if(!id){setError('ไม่พบหมายเลขคำสั่งซื้อ');return}const controller=new AbortController();api('admin/order?id='+encodeURIComponent(id),undefined,{signal:controller.signal}).then(setOrder).catch(e=>{if(e.name!=='AbortError')setError(e.status===403?'กรุณาเข้าสู่ระบบแอดมินก่อนพิมพ์ที่อยู่':e.message)});return()=>controller.abort()},[])
 const selected=formats[format]
 return <main className="shipping-print" style={{'--label-width':selected.width+'mm'}}>
 <style>{`@page { size: ${selected.page}; margin: 0; }`}</style>
 <section className="shipping-controls"><a href="/admin">← กลับหน้า Admin</a><h1>พิมพ์ที่อยู่จัดส่ง</h1><label>ขนาดกระดาษ<select value={format} onChange={event=>setFormat(event.target.value)}>{Object.entries(formats).map(([key,value])=><option value={key} key={key}>{value.name}</option>)}</select></label><button disabled={!order} onClick={async()=>{await document.fonts.ready;window.print()}}>พิมพ์ที่อยู่</button><p>ตั้งค่าเครื่องพิมพ์ให้ตรงกับขนาดที่เลือก ใช้สเกล 100% ระยะขอบ 0 และปิดหัว/ท้ายกระดาษ กระดาษม้วนใช้ความยาว 150 มม.</p><p>ใบนี้เป็นที่อยู่ผู้รับสำหรับติดพัสดุ ไม่ใช่ใบจ่าหน้าหรือบาร์โค้ดจากบริษัทขนส่ง</p>{error?<p role="alert">{error}</p>:!order?<p role="status">กำลังโหลดที่อยู่…</p>:null}</section>
 {order?<article className={'shipping-label shipping-label-'+format} aria-label="ใบปะหน้าที่อยู่จัดส่ง"><div className="shipping-brand">WIIWAVE SUPPLY</div><div className="shipping-heading">กรุณาส่ง</div><div className="shipping-name">{order.name}</div><div className="shipping-phone">โทร. {order.phone}</div><div className="shipping-address">{order.address}</div><div className="shipping-postcode">{order.postcode}</div><div className="shipping-order">ออเดอร์ #{order.id}<br/>{order.tracking?'เลขพัสดุ '+order.tracking:''}</div></article>:null}
 </main>
}

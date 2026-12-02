'use client'
import {useCallback,useEffect,useMemo,useState} from 'react'
import {AdminContext,api,Button,ErrorMessage,Field,Icon} from './shared'
import {Overview,Orders,OrderDetail,Refunds} from './orders'
import {Products,ProductEditor,ProductDetail,Promotions,PromotionEditor,Settings} from './management'

const navigation=[['overview','ภาพรวม','ภาพรวมร้านค้า'],['orders','คำสั่งซื้อ','คำสั่งซื้อ'],['products','สินค้า','จัดการสินค้า'],['promotions','โปรโมชัน','จัดการโปรโมชัน'],['refunds','คืนเงิน','คำขอคืนเงิน'],['settings','ตั้งค่าร้าน','ตั้งค่าร้านค้า']]
const descriptions={overview:'ติดตามยอดขายและรายการที่ต้องดำเนินการ',orders:'ตรวจยอดชำระเงินและจัดการการจัดส่งในที่เดียว',products:'จัดการข้อมูลสินค้า ราคา และสต็อกพร้อมขาย',promotions:'สร้างและจัดการส่วนลดสำหรับลูกค้าของร้าน',refunds:'ตรวจสอบคำขอและบันทึกการโอนคืนเงินให้ลูกค้า',settings:'จัดการการรับออเดอร์ ค่าจัดส่ง และ QR รับเงิน'}
function routeState(){const p=new URLSearchParams(window.location.search);return {view:navigation.some(n=>n[0]===p.get('view'))?p.get('view'):'overview',filter:p.get('status')||''}}
export default function AdminDashboard(){
 const [data,setData]=useState(null),[initializing,setInitializing]=useState(true),[view,setView]=useState('overview'),[orderFilter,setOrderFilter]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState(''),[loading,setLoading]=useState(false),[editor,setEditor]=useState(null),[orderId,setOrderId]=useState(null),[menuOpen,setMenuOpen]=useState(false)
 const reload=useCallback(async()=>{setLoading(true);try{const value=await api('admin');setData(value);setError('');return value}catch(e){if(e.status===403||e.status===401){setData(null);setEditor(null);setOrderId(null)}setError(e.message);throw e}finally{setLoading(false)}},[])
 useEffect(()=>{
  let active=true
  function updateRoute(){const route=routeState();setView(route.view);setOrderFilter(route.filter)}
  updateRoute();window.addEventListener('popstate',updateRoute)
  api('me').then(async response=>{if(!active)return;if(response.user?.role==='admin')await reload()}).catch(e=>{if(active)setError(e.message)}).finally(()=>{if(active)setInitializing(false)})
  return()=>{active=false;window.removeEventListener('popstate',updateRoute)}
 },[reload])
 useEffect(()=>{if(menuOpen)document.querySelector('.a-nav a')?.focus()},[menuOpen])
 function navigate(next,filter=''){setView(next);setOrderFilter(filter);setMenuOpen(false);setNotice('');const params=new URLSearchParams({view:next});if(filter)params.set('status',filter);window.history.pushState(null,'','/admin?'+params);window.scrollTo({top:0,behavior:'instant'})}
 const mutate=useCallback(async(path,body,message='บันทึกเรียบร้อยแล้ว')=>{
  try{await api(path,body);await reload();setNotice(message)}catch(e){if(e.status===403||e.status===401){setData(null);setEditor(null);setOrderId(null)}throw e}
 },[reload])
 const context=useMemo(()=>({data,reload,mutate,navigate,openOrder:setOrderId}),[data,reload,mutate])
 async function logout(){try{await api('logout',{});setData(null);setEditor(null);setOrderId(null);setError('');setNotice('')}catch(e){setError(e.message)}}
 if(initializing)return <div className="admin-app a-initial" aria-busy="true"><div className="a-skeleton a-skeleton-title"/><div className="a-skeleton a-skeleton-panel"/><p>กำลังโหลดระบบจัดการร้านค้า…</p></div>
 if(!data)return <Login error={error} onLogin={reload}/>
 const current=navigation.find(n=>n[0]===view)||navigation[0]
 return <AdminContext.Provider value={context}><div className="admin-app">
  <a href="#admin-content" className="a-skip">ข้ามไปเนื้อหา</a>
  {menuOpen?<button className="a-menu-backdrop" aria-label="ปิดเมนู" onClick={()=>setMenuOpen(false)}/>:null}
  <aside className={'a-sidebar'+(menuOpen?' a-sidebar-open':'')} onKeyDown={event=>{if(event.key==='Escape'){setMenuOpen(false);document.querySelector('.a-mobile-toggle')?.focus()}}}>
   <a href="/admin" className="a-brand" aria-label="Wiiwave Supply Admin"><strong>WIIWAVE</strong><span>SUPPLY</span></a>
   <nav className="a-nav" aria-label="เมนูผู้ดูแลร้าน">{navigation.map(([key,label])=><a href={'/admin?view='+key} key={key} onClick={event=>{event.preventDefault();navigate(key)}} className={view===key?'a-nav-active':''} aria-current={view===key?'page':undefined}><Icon name={key}/><span>{label}</span>{key==='orders'&&data.metrics.review>0?<b>{data.metrics.review}</b>:null}</a>)}</nav>
   <div className="a-sidebar-bottom"><a href="/" target="_blank" rel="noreferrer"><Icon name="external"/>ดูหน้าร้าน</a><button onClick={logout}><Icon name="logout"/>ออกจากระบบ</button></div>
  </aside>
  <div className="a-workspace">
   <header className="a-topbar"><div className="a-breadcrumb"><Button icon="menu" className="a-mobile-toggle a-button" aria-label="เปิดเมนู" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}/><span>ผู้ดูแลร้าน</span><span aria-hidden="true">/</span><strong>{current[1]}</strong></div><span className="a-account"><span className="a-avatar">A</span>ผู้ดูแลระบบ</span></header>
   <main className="a-main" id="admin-content"><div className="a-page-heading"><div><h1>{current[2]}</h1><p>{descriptions[view]}</p></div><div className="a-heading-actions"><Button icon="refresh" disabled={loading} onClick={()=>reload().then(()=>setNotice('อัปเดตข้อมูลล่าสุดแล้ว')).catch(()=>{})}>{loading?'กำลังโหลด…':'รีเฟรช'}</Button>{view==='overview'||view==='products'?<Button variant="primary" icon="plus" onClick={()=>setEditor({type:'product',record:null})}>เพิ่มสินค้า</Button>:view==='promotions'?<Button variant="primary" icon="plus" onClick={()=>setEditor({type:'promotion',record:null})}>เพิ่มโปรโมชัน</Button>:null}</div></div>
    <ErrorMessage>{error}</ErrorMessage>{notice?<div className="a-notice" role="status"><Icon name="check"/><span>{notice}</span><Button icon="close" aria-label="ปิดข้อความ" onClick={()=>setNotice('')}/></div>:null}
    {view==='overview'?<Overview/>:view==='orders'?<Orders key={orderFilter} initialStatus={orderFilter}/>:view==='products'?<Products onEdit={record=>setEditor({type:'product',record})} onView={record=>setEditor({type:'productView',record})}/>:view==='promotions'?<Promotions onEdit={record=>setEditor({type:'promotion',record})}/>:view==='refunds'?<Refunds/>:<Settings/>}
   </main>
  </div>
  {editor?.type==='product'?<ProductEditor product={editor.record} onClose={()=>setEditor(null)}/>:editor?.type==='promotion'?<PromotionEditor promotion={editor.record} onClose={()=>setEditor(null)}/>:editor?.type==='productView'?<ProductDetail product={editor.record} onClose={()=>setEditor(null)} onEdit={()=>setEditor({...editor,type:'product'})}/>:null}
  {orderId?<OrderDetail id={orderId} onClose={()=>setOrderId(null)}/>:null}
 </div></AdminContext.Provider>
}
function Login({error:initialError,onLogin}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 async function submit(event){event.preventDefault();if(busy)return;setBusy(true);setError('');const form=new FormData(event.currentTarget);try{await api('admin/login',{password:form.get('password')});await onLogin()}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <div className="admin-app a-login"><div className="a-login-brand a-brand"><strong>WIIWAVE</strong><span>SUPPLY</span></div><div className="a-login-panel"><span className="a-login-lock"><Icon name="lock" width="26" height="26"/></span><h1>เข้าสู่ระบบผู้ดูแลร้าน</h1><p className="a-muted">จัดการคำสั่งซื้อ สินค้า และการดำเนินงานของร้าน</p><form onSubmit={submit}><ErrorMessage>{error||initialError}</ErrorMessage><Field label="รหัสผ่านผู้ดูแล" name="password" type="password" autoComplete="current-password" maxLength={128} required autoFocus/><Button variant="primary" type="submit" disabled={busy}>{busy?'กำลังเข้าสู่ระบบ…':'เข้าสู่ระบบ'}</Button></form><a className="a-text-link" href="/">กลับหน้าร้าน</a></div><p className="a-login-footer">Wiiwave Supply · ระบบจัดการร้านค้า</p></div>
}

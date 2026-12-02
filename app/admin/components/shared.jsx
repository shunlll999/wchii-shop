'use client'
import {readImageFile} from '../../../lib/image-upload.js'
import {createContext,useContext,useEffect,useRef,useState} from 'react'
export const AdminContext=createContext(null)
export const useAdmin=()=>useContext(AdminContext)
export const sizes=['XS','S','M','L','XL','2XL','3XL']
export const statusNames={pending:'รอชำระเงิน',review:'รอตรวจยอดโอน',paid:'รอจัดส่ง',shipped:'จัดส่งแล้ว',completed:'สำเร็จ',expired:'หมดอายุ',cancelled:'ยกเลิก',rejected:'ไม่พบยอดโอน',refunded:'คืนเงินแล้ว'}
export const money=value=>new Intl.NumberFormat('th-TH',{style:'currency',currency:'THB'}).format(value||0)
export const dateTime=value=>new Date(value).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'medium',timeStyle:'short'})
export async function api(path,body,options={}){
 const response=await fetch('/api/'+path,{...options,cache:'no-store',method:body===undefined?'GET':'POST',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)})
 let data;try{data=await response.json()}catch{throw Error('เชื่อมต่อร้านค้าไม่สำเร็จ กรุณาลองอีกครั้ง')}
 if(!response.ok)throw Object.assign(Error(data.error||'โหลดข้อมูลไม่สำเร็จ'),{status:response.status})
 return data
}
const iconPaths={
 download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
 overview:<><path d="m3 10 9-7 9 7M5 9v12h14V9"/><path d="M9 21v-7h6v7"/></>,
 orders:<><path d="M3 3h2l3 13h11l2-9H6"/><circle cx="9" cy="21" r="1"/><circle cx="18" cy="21" r="1"/></>,
 products:<><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v9l9 5 9-5V8M12 13v9M7 5.8l9 5"/></>,
 promotions:<><path d="m3 12 9 9 9-9V3h-9L3 12Z"/><circle cx="16" cy="8" r="1"/></>,
 refunds:<><path d="M4 10a8 8 0 1 1 1 9M4 3v7h7"/></>,
 settings:<><path d="m9 3-1 3-3 1-2 4 2 3v4l4 3 3-1 3 1 4-3v-4l2-3-2-4-3-1-1-3H9Z"/><circle cx="12" cy="12" r="3"/></>,
 refresh:<><path d="M20 7a9 9 0 0 0-15-2L2 8M2 2v6h6M4 17a9 9 0 0 0 15 2l3-3M22 22v-6h-6"/></>,
 plus:<path d="M12 4v16M4 12h16"/>,
 external:<><path d="M14 3h7v7M21 3l-9 9M10 3H4v17h17v-6"/></>,
 logout:<><path d="M9 3H3v18h6M9 12h12m-5-5 5 5-5 5"/></>,
 wallet:<><path d="M20 8V4H4v16h17V8H4M16 12h5v4h-5zM5 4l12-2v2"/></>,
 bank:<><path d="m2 8 10-6 10 6H2ZM3 21h18M5 10v8m5-8v8m4-8v8m5-8v8"/></>,
 arrow:<path d="m9 5 7 7-7 7"/>,
 close:<path d="m5 5 14 14M19 5 5 19"/>,
 menu:<path d="M3 6h18M3 12h18M3 18h18"/>,
 search:<><circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/></>,
 edit:<><path d="m15 4 5 5M3 21l2-7L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L10 19l-7 2Z"/></>,
 trash:<><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
 check:<path d="m4 12 5 5L20 6"/>,
 lock:<><rect x="5" y="10" width="14" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 15v3"/></>,
}
export function Icon({name,...props}){return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{iconPaths[name]||iconPaths.products}</svg>}
export function Button({children,variant='secondary',icon,...props}){return <button type="button" className={'a-button a-button-'+variant} {...props}>{icon?<Icon name={icon}/>:null}{children}</button>}
export function Badge({status,children}){return <span className={'a-badge a-badge-'+status}>{children||statusNames[status]||status}</span>}
export function Empty({title='ยังไม่มีรายการ',children}){return <div className="a-empty"><strong>{title}</strong>{children?<p>{children}</p>:null}</div>}
export function Field({label,hint,children,...props}){return <div className="a-field"><label className="a-field-label"><span>{label}</span>{children||<input {...props}/>}</label>{hint?<small>{hint}</small>:null}</div>}
export function ErrorMessage({children}){return children?<div className="a-error" role="alert">{children}</div>:null}
export function Modal({title,children,onClose,wide=false}){
 const ref=useRef(null)
 useEffect(()=>{const dialog=ref.current;if(!dialog.open)dialog.showModal();return()=>{if(dialog.open)dialog.close()}},[])
 return <dialog ref={ref} className={'a-modal'+(wide?' a-modal-wide':'')} onCancel={event=>{event.preventDefault();onClose()}}><div className="a-modal-head"><h2>{title}</h2><Button icon="close" aria-label="ปิดหน้าต่าง" onClick={onClose}/></div><div className="a-modal-content">{children}</div></dialog>
}
export function ConfirmDelete({title,onDelete,onClose}){
 const {mutate}=useAdmin();const busy=useRef(false)
 return <Modal title="ยืนยันการลบ" onClose={onClose}><p>ต้องการลบ <strong>{title}</strong> ออกจากร้านใช่ไหม?</p><p className="a-muted">ประวัติออเดอร์เดิมจะยังอยู่ และรหัสที่ลบแล้วจะนำกลับมาใช้ซ้ำไม่ได้</p><DeleteForm onDelete={onDelete} onClose={onClose} mutate={mutate} busy={busy}/></Modal>
}
function DeleteForm({onDelete,onClose,mutate,busy}){
 const [error,setError]=useState(''),[saving,setSaving]=useState(false)
 async function remove(){if(busy.current)return;busy.current=true;setSaving(true);setError('');try{await mutate(onDelete.path,onDelete.body,'ลบรายการแล้ว');onClose()}catch(e){setError(e.message)}finally{busy.current=false;setSaving(false)}}
 return <><ErrorMessage>{error}</ErrorMessage><div className="a-form-actions"><Button disabled={saving} onClick={onClose}>ยกเลิก</Button><Button variant="danger" disabled={saving} icon="trash" onClick={remove}>{saving?'กำลังลบ…':'ยืนยันลบ'}</Button></div></>
}
export async function imageValue(file,url,previous='',maxBytes=256*1024){
 if(file?.size||file?.name)return readImageFile(file,maxBytes)
 return url.trim()||previous
}

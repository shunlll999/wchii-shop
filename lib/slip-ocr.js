import {createRequire} from 'node:module'
import {copyFileSync,existsSync,mkdirSync} from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {validateImageDataUrl} from './image-upload.js'
import {readMiniQR} from './slip-qr.js'
import {extractReferences} from './slip-reference.js'
const require=createRequire(import.meta.url)
const state=(globalThis.wiiwaveOCR??={worker:null,queue:Promise.resolve(),pending:0,cache:new Map(),idle:null})
const unavailable=message=>({status:'unavailable',reference:null,candidates:[],confidence:null,message})
async function worker(){
 if(!state.worker){
  const directory=path.resolve(process.env.OCR_MODEL_PATH||'./data/ocr-models')
  mkdirSync(directory,{recursive:true})
  for(const code of ['eng','tha']){const destination=path.join(directory,code+'.traineddata.gz');if(!existsSync(destination))copyFileSync(require.resolve('@tesseract.js-data/'+code+'/4.0.0_best_int/'+code+'.traineddata.gz'),destination)}
  const {createWorker}=require('tesseract.js')
  state.worker=createWorker(['eng','tha'],1,{workerPath:require.resolve('tesseract.js/src/worker-script/node/index.js'),langPath:directory,cacheMethod:'none',gzip:true,errorHandler:()=>{}}).catch(error=>{state.worker=null;throw error})
 }
 return state.worker
}
async function recognize(image){
 const sharp=require('sharp'),buffer=Buffer.from(image.split(',')[1],'base64')
 const qr=await readMiniQR(buffer)
 if(qr)return qr
 const prepared=await sharp(buffer,{limitInputPixels:16000000}).rotate().resize({width:1600,height:2200,fit:'inside',withoutEnlargement:false}).grayscale().normalize().sharpen().withMetadata({density:300}).png().toBuffer()
 const instance=await worker()
 let timer
 try{
  const output=await Promise.race([instance.recognize(prepared),new Promise((_,reject)=>{timer=setTimeout(()=>{instance.terminate().catch(()=>{});state.worker=null;reject(Error('OCR timeout'))},30000)})])
  const candidates=extractReferences(output.data.text),reference=candidates[0]?.reference||null
  return {status:reference?'read':'not_found',source:'ocr',reference,candidates:candidates.map(c=>c.reference),confidence:Number.isFinite(output.data.confidence)?Math.round(output.data.confidence):null,message:reference?'อ่านเลขอ้างอิงจากภาพแล้ว กรุณาตรวจเทียบและแก้ไขหากคลาดเคลื่อน':'อ่านเลขอ้างอิงไม่ชัด สามารถกรอกเองหรือแนบสลิปที่ชัดขึ้นได้'}
 }finally{clearTimeout(timer)}
}
export async function readSlipReference(image){
 validateImageDataUrl(image,2*1024*1024)
 const key='qr-v1:'+createHash('sha256').update(Buffer.from(image.split(',')[1],'base64')).digest('hex'),cached=state.cache.get(key)
 if(cached&&cached.expires>Date.now())return cached.promise
 if(state.pending>=3)return unavailable('ระบบกำลังอ่านสลิปหลายรายการ กรุณาลองอีกครั้ง หรือกรอกเลขอ้างอิงเอง')
 clearTimeout(state.idle);state.pending++
 const promise=state.queue.then(()=>recognize(image)).then(result=>{if(result.status==='unavailable')state.cache.delete(key);return result}).catch(()=>unavailable('ยังอ่านข้อความจากภาพไม่ได้ สามารถกรอกเลขอ้างอิงเองและส่งสลิปให้ร้านตรวจได้')).finally(()=>{state.pending--;if(!state.pending){state.idle=setTimeout(()=>closeOCR().catch(()=>{}),30000);state.idle.unref?.()}})
 state.queue=promise.then(()=>{})
 if(state.cache.size>=12)state.cache.delete(state.cache.keys().next().value)
 state.cache.set(key,{promise,expires:Date.now()+5*60000})
 return promise
}
export async function closeOCR(){clearTimeout(state.idle);if(state.worker){const active=await state.worker;state.worker=null;await active.terminate()}}

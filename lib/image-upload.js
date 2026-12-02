// Inspect actual image bytes; extensions and browser MIME labels can be wrong.
function invalid(message){throw Object.assign(new Error(message),{status:400})}
export function imageMime(bytes){
 if(bytes.length>=8&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value))return 'image/png'
 if(bytes.length>=3&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'image/jpeg'
 if(bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP')return 'image/webp'
 return null
}
function checkSize(length,maxBytes){
 if(!length)invalid('ไฟล์รูปภาพว่างเปล่า กรุณาเลือกไฟล์ใหม่')
 if(length>maxBytes)invalid('รูปภาพขนาด '+(length/1024).toFixed(1)+' KiB เกินขนาดสูงสุด '+(maxBytes/1024)+' KiB')
}
export function validateImageDataUrl(value,maxBytes){
 if(typeof value!=='string')invalid('ข้อมูลรูปภาพไม่ถูกต้อง')
 if(value.length>4*Math.ceil(maxBytes/3)+40)invalid('รูปภาพเกินขนาดสูงสุด '+(maxBytes/1024)+' KiB')
 const match=value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/)
 if(!match)invalid('รองรับรูป PNG, JPEG และ WebP เท่านั้น')
 let binary;try{binary=atob(match[2])}catch{invalid('ข้อมูลไฟล์รูปภาพไม่ถูกต้อง')}
 checkSize(binary.length,maxBytes)
 const actual=imageMime(Uint8Array.from(binary,char=>char.charCodeAt(0)))
 if(!actual)invalid('เนื้อหาไฟล์ไม่ใช่ภาพ PNG, JPEG หรือ WebP')
 if(actual!==match[1])invalid('ชนิดภาพไม่ตรงกับข้อมูลไฟล์ กรุณาเลือกไฟล์ใหม่เพื่อให้ระบบตรวจชนิดภาพอีกครั้ง')
 return value
}
export async function readImageFile(file,maxBytes){
 checkSize(file.size,maxBytes)
 const bytes=new Uint8Array(await file.arrayBuffer())
 checkSize(bytes.length,maxBytes)
 const mime=imageMime(bytes)
 if(!mime)invalid('เนื้อหาไฟล์ไม่ใช่ภาพ PNG, JPEG หรือ WebP กรุณาเลือกไฟล์รูปภาพใหม่')
 const chunks=[]
 for(let offset=0;offset<bytes.length;offset+=8192)chunks.push(String.fromCharCode(...bytes.subarray(offset,offset+8192)))
 return 'data:'+mime+';base64,'+btoa(chunks.join(''))
}

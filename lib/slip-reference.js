// Extract suggestions only. Reading a number never proves that a bank transfer exists.
export function extractReferences(input){
 const text=String(input||'').replace(/[๐-๙]/g,char=>String(char.charCodeAt(0)-3664)).replace(/[\u200b-\u200d\ufeff]/g,'').toUpperCase(),lines=text.split(/\r?\n/)
 const label=/(?:เลข(?:ที่)?(?:รายการ|อ้างอิง|ธุรกรรม)|หมายเลข(?:อ้างอิง|รายการ|ธุรกรรม)|รหัส(?:อ้างอิง|รายการ|ธุรกรรม)|TRANSACTION\s*(?:ID|NO\.?|NUMBER|REF(?:ERENCE)?)?|REFERENCE\s*(?:NO\.?|NUMBER|ID)?|REF\.?\s*(?:NO\.?|NUMBER|ID)?)/i
 const candidates=new Map()
 function collect(line,score){
  for(const match of line.matchAll(/[A-Z0-9][A-Z0-9-]{7,59}/g)){
   const value=match[0],count=(value.match(/\d/g)||[]).length
   if(count<6||/^\d{4}-\d{2}-\d{2}$/.test(value)||/^[0-9X*-]*X[0-9X*-]*$/.test(value))continue
   if(score<50&&(count<12||value.length<16))continue
   candidates.set(value,Math.max(candidates.get(value)||0,score))
  }
 }
 for(let index=0;index<lines.length;index++){
  const matched=label.exec(lines[index])
  if(matched){collect(lines[index].slice(matched.index+matched[0].length),100);for(let offset=1;offset<=2&&index+offset<lines.length;offset++)collect(lines[index+offset],90-offset*10)}
  else collect(lines[index],20)
 }
 return [...candidates.entries()].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([reference,score])=>({reference,labelMatched:score>=50}))
}

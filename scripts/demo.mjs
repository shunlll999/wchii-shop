import {createRequire} from 'node:module'
import {openDatabase} from '../lib/database.js'
import {spawn} from 'node:child_process'
const require=createRequire(import.meta.url)
let nextCLI
try{nextCLI=require.resolve('next/dist/bin/next')}catch{
 console.error('Missing Next.js dependencies. Run npm ci first, then npm run demo.')
 process.exit(1)
}
await import('./setup.mjs')
const file='./data/demo.sqlite'
const {sql}=openDatabase(file)
sql.exec('BEGIN IMMEDIATE')
try {
 const first=!sql.prepare('SELECT id FROM revision LIMIT 1').get()
 if(first){
  sql.prepare('INSERT INTO revision VALUES(1,0)').run()
  for(const id of ['01','02','03','04']){
   sql.prepare('INSERT INTO item VALUES(?,590)').run(id)
   for(const size of ['XS','S','M','L','XL','2XL','3XL'])sql.prepare('INSERT INTO stock VALUES(?,?,5)').run(id,size)
  }
  sql.prepare("INSERT INTO promo(code,percent,active,cap,expires) VALUES('DEMO10',10,1,100,'2099-12-31')").run()
  sql.prepare("INSERT INTO checkout_settings VALUES(1,1,40,'')").run()
 }
 sql.exec('COMMIT')
}catch(e){sql.exec('ROLLBACK');throw e}finally{sql.close()}
console.log('LOCAL DEMO · no payment required · use a fictional transfer reference')
const child=spawn(process.execPath,[nextCLI,'dev','--webpack','--hostname','127.0.0.1'],{stdio:'inherit',env:{...process.env,DATABASE_PATH:file,SHOP_DEMO:'true'}})
child.on('exit',code=>process.exitCode=code??0)

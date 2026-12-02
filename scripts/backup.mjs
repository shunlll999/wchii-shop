import {DatabaseSync,backup} from 'node:sqlite'
import {mkdirSync,chmodSync} from 'node:fs'
import path from 'node:path'
const source=path.resolve(process.env.DATABASE_PATH||'./data/shop.sqlite')
const destination=path.resolve(process.argv[2]||`./data/backups/shop-${new Date().toISOString().replaceAll(':','-')}.sqlite`)
if(source===destination)throw new Error('Backup must use a different file')
mkdirSync(path.dirname(destination),{recursive:true,mode:0o700})
const db=new DatabaseSync(source,{readOnly:true})
try{await backup(db,destination);chmodSync(destination,0o600);console.log(`Backup saved: ${destination}`)}finally{db.close()}

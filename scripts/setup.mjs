import {writeFileSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
try { writeFileSync('.env.local','ADMIN_PASSWORD='+randomBytes(24).toString('base64url')+'\nDATABASE_PATH=./data/shop.sqlite\n',{flag:'wx',mode:0o600});console.log('Created .env.local. Read ADMIN_PASSWORD there to access the dashboard.') }
catch(e){if(e.code!=='EEXIST')throw e;console.log('Kept existing .env.local')}

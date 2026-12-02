import {readSlipReference} from '../../../lib/slip-ocr.js'
import shop from '../../../lib/shop.js'
import {getDatabase} from '../../../lib/database.js'
export const runtime='nodejs'
export const dynamic='force-dynamic'
async function handle(request){
 return shop.fetch(request,{DB:getDatabase(),SLIP_OCR:readSlipReference,DEMO:process.env.SHOP_DEMO,ADMIN_PASSWORD:process.env.ADMIN_PASSWORD,APP_ORIGIN:process.env.APP_ORIGIN||new URL(request.url).protocol+'//'+(request.headers.get('host')||new URL(request.url).host),TRUST_PROXY_IP_HEADER:process.env.TRUST_PROXY_IP_HEADER,SLIP_PROVIDER:process.env.SLIP_PROVIDER,EASYSLIP_API_KEY:process.env.EASYSLIP_API_KEY,SLIPOK_API_KEY:process.env.SLIPOK_API_KEY,SLIPOK_BRANCH_ID:process.env.SLIPOK_BRANCH_ID,SLIP_RECEIVER_BANK:process.env.SLIP_RECEIVER_BANK,SLIP_RECEIVER_ACCOUNT:process.env.SLIP_RECEIVER_ACCOUNT,SLIP_AUTO_CONFIRM:process.env.SLIP_AUTO_CONFIRM})
}
export {handle as GET,handle as POST}

/* Isolated LAN test service: in-memory synthetic records; never production. */
import '../assets/pda-session.js';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const p=globalThis.PickPackPda;
const page=readFileSync(new URL('./index.html',import.meta.url));
const localHost=h=>/^(127\.0\.0\.1|10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2[0-9]|3[01])\.\d{1,3}\.\d{1,3})$/.test(h)&&h.split('.').every(n=>+n<=255);
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{8,100}$/.test(v);
const validSerial=v=>typeof v==='string'&&/^[A-Za-z0-9._-]{5,120}$/.test(v);
const failure=message=>({ok:false,message});
export function createLab({token=randomBytes(18).toString('hex')}={}){
 const db={assets:[],pda:[],shifts:[],people:['TEST101','TEST102','TEST103'].map((id,i)=>({id,name:'Nhân viên kiểm thử '+(i+1)}))},seen=new Map();
 function identity(b){
  if(!validId(b.client)||!['SERIAL','VENDOR_SERIAL','MANUAL','UNAVAILABLE'].includes(b.source))return failure('Định danh thiết bị không hợp lệ.');
  if(b.source!=='UNAVAILABLE'&&!validSerial(b.serial))return failure('Serial không hợp lệ.');
  if(!seen.has(b.client)&&seen.size>=20)return failure('Đã đạt giới hạn 20 máy thử.');
  const old=seen.get(b.client),serial=b.source==='UNAVAILABLE'?'':p.norm(b.serial);
  if(old?.assetId&&old.serial!==serial)return failure('Thiết bị đã ghép với serial khác; khởi tạo lại phiên lab nếu cần.');
  const row={client:b.client,serial,source:b.source,model:String(b.model||'').slice(0,80),assetId:old?.assetId||'',seenAt:new Date().toISOString()};
  seen.set(b.client,row);return {ok:true,device:row,message:row.assetId?'Đã ghép CCDC':'Đã nhận định danh, chờ Web ghép CCDC'};
 }
 function register(b){
  const dev=seen.get(b.client);
  if(!dev||!validSerial(dev.serial)||dev.source==='UNAVAILABLE')return failure('Chưa có serial hợp lệ.');
  if(dev.assetId)return {ok:true,device:dev};
  if(db.assets.some(a=>p.norm(a.serial)===dev.serial))return failure('Serial đã ghép với một thiết bị khác.');
  const id='TEST-PDA-'+String(db.assets.length+1).padStart(2,'0');
  db.assets.push({id,type:'PDA',serial:dev.serial,condition:'Tốt',state:'Có sử dụng',history:[]});
  dev.assetId=id;return {ok:true,device:dev};
 }
 function bound(b){const d=seen.get(b.client);return d?.assetId&&d.serial===p.norm(b.serial)?d:null}
 function claim(b){
  const d=bound(b);if(!d)return failure('Thiết bị chưa ghép CCDC đúng serial.');
  if(!validId(b.requestId))return failure('Thiếu mã yêu cầu.');
  return p.claim(db,{serial:d.serial,staff:b.staff,client:d.client,source:'Launcher',requestId:b.requestId,id:randomUUID(),actor:'APK kiểm thử'});
 }
 function status(b){
  const d=bound(b);if(!d)return failure('Thiết bị chưa ghép CCDC.');
  const row=db.pda.find(r=>r.id===b.sessionId&&r.assetId===d.assetId&&r.client===d.client);
  return row?{ok:true,row}:{ok:false,message:'Không tìm thấy phiên của thiết bị.'};
 }
 function ack(b){
  const r=status(b);if(!r.ok)return r;
  if(r.row.state!=='Đã trả')return failure('Phiên vẫn đang mượn.');
  if(r.row.launcherAckAt)return {ok:true,returned:true};
  return p.sync(db,{serial:b.serial,client:b.client,sessionId:b.sessionId,online:true});
 }
 const handlers={'/api/identity':identity,'/api/register':register,'/api/claim':claim,'/api/status':status,'/api/ack':ack,'/api/return':b=>b.sessionId?p.giveBack(db,{assetId:b.assetId,sessionId:b.sessionId,actor:'Web kiểm thử'}):failure('Thiếu mã phiên cần trả.')};
 const auth=req=>{const a=Buffer.from(req.headers.authorization||''),b=Buffer.from('Bearer '+token);return a.length===b.length&&timingSafeEqual(a,b)};
 const json=(res,status,obj)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(obj))};
 const server=createServer(async(req,res)=>{
  const path=(req.url||'').split('?')[0];
  if(req.method==='GET'&&path==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});return res.end(page)}
  if(!auth(req))return json(res,401,failure('Mã phòng kiểm thử không đúng.'));
  if(req.method==='GET'&&path==='/api/snapshot')return json(res,200,{ok:true,devices:[...seen.values()],assets:db.assets,loans:db.pda});
  if(req.method!=='POST'||!Object.hasOwn(handlers,path))return json(res,404,failure('Endpoint không tồn tại.'));
  try{
   let raw='',n=0;for await(const part of req){n+=part.length;if(n>8192)return json(res,413,failure('Dữ liệu vượt giới hạn.'));raw+=part.toString('utf8')}
   const body=JSON.parse(raw);if(!body||typeof body!=='object'||Array.isArray(body))return json(res,400,failure('JSON không hợp lệ.'));
   const r=handlers[path](body);return json(res,r.ok?200:409,r);
  }catch{return json(res,400,failure('Yêu cầu kiểm thử không hợp lệ.'))}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;
 return {server,token};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1]};
 const host=arg('--host','127.0.0.1'),port=Number(arg('--port','8787'));
 if(!localHost(host)||!Number.isInteger(port)||port<1024||port>65535)throw Error('Chỉ cho phép bind địa chỉ IPv4 LAN cụ thể hoặc 127.0.0.1, cổng 1024–65535.');
 const {server,token}=createLab();server.listen(port,host,()=>{console.log('PickPack MT90 LAB (RAM only)');console.log('URL: http://'+host+':'+port);console.log('Mã phòng thử nghiệm: '+token);console.log('Chỉ dùng dữ liệu giả lập và mạng LAN được phép. Ctrl+C để xóa toàn bộ trạng thái.');});
}

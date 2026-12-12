import test from 'node:test';
import assert from 'node:assert/strict';
import '../assets/pda-session.js';
import {createLab} from '../lan/server.mjs';
const p=globalThis.PickPackPda;
const a=(id,serial,condition='Tốt')=>({id,serial,type:'PDA',condition,state:'Có sử dụng'});
const fixture=()=>({assets:[a('P1','MT90-TEST001'),a('P2','MT90-TEST002'),a('P3','MT90-TEST003','Hư hỏng')],people:[{id:'101',name:'Test 1'},{id:'102',name:'Test 2'}],shifts:[],pda:[]});
const now=new Date('2026-12-12T06:00:00Z');
const request={source:'Launcher',id:'S1',requestId:'R1',staff:'101',serial:'MT90-TEST001',client:'mock:P1'};
test('claim full serial, validate employee, availability, duplicate and exact retry',()=>{
 const d=fixture();assert.equal(p.claim(d,{...request,serial:'ST001'},now).ok,false);
 assert.equal(p.claim(d,{...request,staff:'bad'},now).ok,false);
 assert.equal(p.claim(d,{...request,serial:'MT90-TEST003'},now).ok,false);
 const r=p.claim(d,request,now);assert.equal(r.ok,true);assert.equal(r.row.borrow,'13:00:00');assert.equal(r.row.date,'12/12/2026');assert.equal(r.row.source,'Launcher');
 assert.equal(p.claim(d,{...request,id:'S2'},now).reused,true);
 assert.equal(p.claim(d,{...request,staff:'102',requestId:'R2'},now).ok,false);
 assert.equal(p.claim(d,{...request,requestId:'R3',client:'other'},now).ok,false);
 assert.equal(d.pda.length,1);assert.equal(d.assets[0].history.length,1);
});
test('return fences the session and requires correct acknowledgment',()=>{
 const d=fixture();p.claim(d,request,now);
 assert.equal(p.sync(d,{serial:request.serial,client:request.client,sessionId:'S1',online:false},now).row.launcherOnline,false);
 assert.equal(p.giveBack(d,{assetId:'P1',sessionId:'wrong'},now).ok,false);
 assert.equal(p.giveBack(d,{assetId:'P1',sessionId:'S1',actor:'operator'},now).ok,true);
 assert.ok(p.pending(d,'P1'));
 assert.equal(p.claim(d,{...request,requestId:'R2',id:'S2'},now).ok,false);
 assert.equal(p.sync(d,{serial:request.serial,client:'other',sessionId:'S1'},now).changed,false);
 assert.equal(p.sync(d,{serial:request.serial,client:request.client},now).changed,false);
 assert.equal(p.sync(d,{serial:request.serial,client:request.client,sessionId:'S1'},now).returned,true);
 assert.equal(p.pending(d,'P1'),undefined);
 assert.equal(p.claim(d,request,now).ok,false);
 assert.equal(p.claim(d,{...request,id:'S2',requestId:'R2'},now).ok,true);
 assert.equal(d.pda.length,2);
});
test('manual borrow and return preserve operator and history',()=>{
 const d=fixture();const r=p.claim(d,{assetId:'P2',staff:'101',id:'M1',source:'Thủ công',actor:'admin'},now);assert.ok(r.ok);
 assert.equal(p.giveBack(d,{assetId:'P2',staff:'102',actor:'admin'},now).row.returnStaff,'102');
 assert.equal(p.pending(d,'P2'),undefined);assert.equal(d.assets[1].history.length,2);
});
test('LAN HTTP contract: register identity, claim/retry, return/ack, invalid token and collision',async()=>{
 const {server,token}=createLab();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 async function post(path,body,auth=token){const r=await fetch(base+path,{method:'POST',headers:{Authorization:'Bearer '+auth,'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,...await r.json()}}
 try{
  const dev={client:'test-client-001',serial:'MT90-TEST001',source:'VENDOR_SERIAL',model:'MT90'};
  assert.equal((await post('/api/identity',dev,'wrong')).status,401);
  assert.equal((await post('/api/claim',{...dev,staff:'TEST101',requestId:'request-001'})).ok,false);
  assert.equal((await post('/api/identity',dev)).ok,true);
  const reg=await post('/api/register',{client:dev.client});assert.equal(reg.device.assetId,'TEST-PDA-01');
  await post('/api/identity',{...dev,client:'test-client-002'});assert.equal((await post('/api/register',{client:'test-client-002'})).ok,false);
  await post('/api/identity',{client:'test-client-003',serial:'',source:'UNAVAILABLE'});assert.equal((await post('/api/register',{client:'test-client-003'})).ok,false);
  const input={...dev,staff:'TEST101',requestId:'request-001'};
  const result=await post('/api/claim',input);assert.ok(result.ok);const id=result.row.id;
  assert.equal((await post('/api/claim',input)).row.id,id);
  assert.equal((await post('/api/claim',{...input,requestId:'request-002',staff:'TEST102'})).ok,false);
  assert.equal((await post('/api/return',{assetId:reg.device.assetId,sessionId:'wrong'})).ok,false);
  assert.equal((await post('/api/return',{assetId:reg.device.assetId,sessionId:id})).ok,true);
  const returned=await post('/api/status',{...dev,sessionId:id});assert.equal(returned.row.state,'Đã trả');assert.equal(returned.row.launcherAckAt,'');
  assert.equal((await post('/api/claim',{...input,requestId:'request-002'})).ok,false);
  assert.equal((await post('/api/ack',{...dev,client:'test-client-002',sessionId:id})).ok,false);
  assert.equal((await post('/api/ack',{...dev,sessionId:id})).returned,true);
  assert.equal((await post('/api/ack',{...dev,sessionId:id})).returned,true);
  assert.equal((await post('/api/claim',{...input,requestId:'request-002'})).ok,true);
  const snapshot=await (await fetch(base+'/api/snapshot',{headers:{Authorization:'Bearer '+token}})).json();assert.equal(snapshot.loans.length,2);assert.equal(snapshot.assets.length,1);
 }finally{await new Promise(r=>server.close(r))}
});

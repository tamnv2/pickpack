/* Shared synthetic PDA transaction model. No production authentication or network calls. */
(function(g){
'use strict';
const norm=v=>String(v??'').trim().toUpperCase();
const fail=message=>({ok:false,message});
const active=(db,id)=>db.pda.find(r=>(r.assetId||r.name)===id&&r.state==='Đang mượn');
const pending=(db,id)=>db.pda.find(r=>(r.assetId||r.name)===id&&r.source==='Launcher'&&r.state==='Đã trả'&&!r.launcherAckAt);
const devices=db=>db.assets.filter(a=>norm(a.type)==='PDA'&&!(Number(a.qty)>1));
const serial=(db,value)=>{const m=devices(db).filter(a=>norm(a.serial)&&norm(a.serial)===norm(value));return m.length===1?m[0]:null};
const allowed=a=>a&&a.state!=='Không sử dụng'&&a.state!=='Ngừng sử dụng'&&a.condition==='Tốt'&&!a.activeTransfer;
const stamp=now=>({date:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',year:'numeric'}).format(now),time:new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(now),iso:now.toISOString()});
const day=v=>/^\d{2}\/\d{2}\/\d{4}/.test(String(v))?String(v).slice(0,10).split('/').reverse().join('-'):String(v||'').slice(0,10);
function history(a,action,person,at,actor,kind){if(!Array.isArray(a.history))a.history=[];a.history.unshift({at,action,detail:person.id+' · '+person.name,by:actor||'Launcher',kind,contact:person.name});a.history.length=Math.min(a.history.length,200)}
function claim(db,input,now=new Date()){
 const a=input.source==='Launcher'?serial(db,input.serial):devices(db).find(x=>x.id===input.assetId);
 const person=db.people.find(x=>x.id===String(input.staff||'').trim());
 if(!person)return fail('Không tìm thấy mã nhân viên.');
 if(!a)return fail('Không tìm thấy PDA theo serial đầy đủ trong CCDC.');
 if(input.source==='Launcher'&&(!input.requestId||!input.client))return fail('Thiếu định danh phiên kiểm thử.');
 const prior=input.requestId&&db.pda.find(r=>r.requestId===input.requestId);
 if(prior){if(prior.state==='Đang mượn'&&prior.staff===person.id&&prior.assetId===a.id&&prior.client===input.client)return {ok:true,row:prior,reused:true,message:'Đã khôi phục phiên '+a.id+' · '+person.name};return fail('Yêu cầu cũ đã kết thúc hoặc không khớp. Quét lại để tạo phiên mới.')}
 const open=active(db,a.id);
 if(open)return fail(a.id+' đang được mượn bởi '+open.holder+'. Không được mượn trùng.');
 if(pending(db,a.id))return fail('PDA đã trả nhưng Launcher chưa xác nhận kết thúc phiên.');
 if(a.activeTransfer)return fail('CCDC '+a.id+' đang bàn giao cho '+a.activeTransfer.target+'; không thể cấp cho Picker.');
 if(!allowed(a))return fail('CCDC '+a.id+' không đủ điều kiện sử dụng: '+(a.condition||'Chưa rõ')+'.');
 if(db.pda.length>=499)return fail('Danh sách mượn/trả đã đạt giới hạn kiểm thử.');
 const t=stamp(now),shift=db.shifts.find(r=>r.staff===person.id&&r.state==='Trong ca'&&day(r.date)===day(t.date)&&(!r.checkout||r.checkout==='—'));
 const row={id:input.id,name:a.id,assetId:a.id,serial:a.serial,staff:person.id,holder:person.name,user:shift?.user||'—',shiftId:shift?.id||'',date:t.date,borrow:t.time,borrowAt:t.iso,return:'—',returner:'—',state:'Đang mượn',source:input.source||'Thủ công'};
 if(input.source==='Launcher')Object.assign(row,{requestId:input.requestId,client:input.client,launcherOnline:true,launcherAckAt:''});
 db.pda.unshift(row);history(a,'Picker mượn PDA',person,t.iso,input.actor,'picker-borrow');
 return {ok:true,row,message:'Đã mượn '+a.id+' · '+person.name+' · '+t.date+' '+t.time};
}
function giveBack(db,input,now=new Date()){
 const a=devices(db).find(x=>x.id===input.assetId);
 if(!a)return fail('Không tìm thấy PDA trong CCDC.');
 const row=active(db,a.id);
 if(!row)return fail(a.id+' chưa có lượt mượn đang mở.');
 if(input.sessionId&&input.sessionId!==row.id)return fail('Phiên mượn đã thay đổi. Quét lại PDA.');
 const staff=String(input.staff||'').trim(),person=staff?db.people.find(p=>p.id===staff):{id:'',name:input.actor||'Người vận hành'};
 if(!person)return fail('Không tìm thấy mã nhân viên.');
 const t=stamp(now);
 Object.assign(row,{return:t.time,returnAt:t.iso,returnDate:t.date,returner:person.name,returnStaff:person.id,state:'Đã trả',returnedBy:input.actor||''});
 history(a,'Picker trả PDA',person,t.iso,input.actor,'picker-return');
 return {ok:true,row,message:'Đã trả '+a.id+' · '+person.name+' · '+t.date+' '+t.time};
}
function sync(db,{serial:code,client,online=true,sessionId},now=new Date()){
 const a=serial(db,code);if(!a)return fail('Serial chưa đăng ký trong CCDC.');
 const row=(active(db,a.id)||pending(db,a.id));
 if(!row||row.source!=='Launcher'||row.client!==client||!sessionId||sessionId!==row.id)return {ok:true,row:null,changed:false};
 if(row.state==='Đã trả'&&online){row.launcherAckAt=now.toISOString();row.launcherOnline=true;return {ok:true,row:null,changed:true,returned:true}}
 const changed=row.launcherOnline!==online;row.launcherOnline=online;return {ok:true,row,changed};
}
g.PickPackPda=Object.freeze({norm,active,pending,devices,serial,allowed,claim,giveBack,sync});
})(globalThis);

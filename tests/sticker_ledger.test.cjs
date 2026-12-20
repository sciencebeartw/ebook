'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{merge}=require('../sticker_ledger.js');
const id='a'.repeat(64),key='b'.repeat(64);
const transfer={id,kind:'entry',delta:310,reason:'補登棒卡：存入',at:1797840000000,before:1,after:311};
const app={kind:'application',id:key,reason:'小考高分',status:'approved',submittedAt:1797830000000,reviewedAt:1797840000000,delta:5};
test('未連結的原存入可以撤銷，非正規項目不提供撤銷',()=>{
 assert(merge([transfer],[])[0].undo);
 for(const extra of [{applicationId:key},{withdrawn:true},{withdrawal:true},{reason:'教師獎勵'},{delta:-3},{id:'legacy'}])assert(!merge([{...transfer,...extra}],[])[0].undo);
});
test('跨頁可先標出已撤銷，再顯示更正，兩筆均禁止重複撤銷',()=>{
 assert.equal(merge([transfer],[[id,key]])[0].status,'已撤銷');
 const all=merge([transfer,{id:key,kind:'entry',reason:'補登棒卡：撤銷存入（老師更正）',reversalOf:id,originalAt:transfer.at,delta:-310,at:transfer.at+8000}],[[id,key]]);
 assert.equal(all.length,2);assert.deepEqual(all.map(x=>x.status),['老師更正','已撤銷']);
 assert.equal(all.filter(x=>x.undo).length,0);assert.equal(all[0].delta,-310);
});
test('高分申請、老師核准與同一筆已同步回填只顯示一次',()=>{
 const rows=merge([app,{...transfer,reason:app.reason,delta:5,applicationId:key}],[],[{type:'棒卡申請',fbKey:'fw_s_'+key,content:'{"count":5,"reason":"小考高分","status":"通過"}'}]);
 assert.equal(rows.length,1);assert.equal(rows[0].category,'reviews');assert.equal(rows[0].status,'通過');assert.equal(rows[0].posted,true);
});
test('待審核與退回不列為已入帳，保留退回原因',()=>{
 for(const status of ['pending','rejected']){
  const [row]=merge([{...app,status,reviewReason:'已登記'}],[]);
  assert(!row.posted);if(status==='rejected')assert.match(row.details.join(''),/已登記/);
 }
});
test('早期聯絡簿仍有的高分申請保留，非棒卡留言不要列出',()=>{
 const h={type:'棒卡申請',fbKey:'a',content:'{"count":5,"reason":"期中考高分","status":"通過"}'};
 const rows=merge([],[],[h,{...h,fbKey:'b',type:'學生留言'}]);
 assert.equal(rows.length,1);assert.equal(rows[0].reason,'期中考高分');assert(!rows[0].undo);
});

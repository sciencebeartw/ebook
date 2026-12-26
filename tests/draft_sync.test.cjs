const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../gifted/draft-sync');
const {create:outbox}=require('../gifted/answer-outbox');
function setup(opts={}){
 let ticks=0,next=0;const states=[],timers=new Map(),writes=[];
 const sync=create({save:async()=>{writes.push(ticks);},report:s=>states.push(s),now:()=>ticks,
  later:(fn,ms)=>{timers.set(++next,{fn,at:ticks+ms});return next;},cancel:id=>timers.delete(id),...opts});
 async function tick(ms){
  ticks+=ms;
  for(const [id,{at,fn}] of timers)if(at<=ticks){timers.delete(id);fn();}
  await new Promise(setImmediate);
 }
 return {sync,tick,writes,states,timers};
}
test('連續填答從第一鍵起合併，儲存後不空轉',async()=>{
 const f=setup();f.sync.changed();await f.tick(300);f.sync.changed();await f.tick(300);
 assert.deepEqual(f.writes,[600]);assert.equal(f.states.at(-1),'saved');
 f.sync.changed();await f.tick(600);assert.equal(f.writes.length,1);
 await f.tick(600);assert.equal(f.writes.length,2);assert.equal(f.timers.size,0);
});
test('等待雲端時新答案接續儲存，離開與背景事件不重複送',async()=>{
 let release,count=0;const f=setup({save:async()=>{if(++count===1)await new Promise(r=>release=r)}});
 f.sync.changed();await f.tick(600);f.sync.changed();
 const a=f.sync.flush(),b=f.sync.flush();release();
 assert.ok(await a);assert.ok(await b);assert.equal(count,2);assert.equal(f.states.at(-1),'saved');
});
test('斷線不送，連線恢復時補存，網路錯誤退避重試',async()=>{
 let online=false,n=0;const f=setup({online:()=>online,save:async()=>{if(++n===1)throw new TypeError('offline')}});
 f.sync.changed();assert.equal(await f.sync.flush(),false);assert.equal(n,0);online=true;f.sync.resume();
 await f.tick(0);assert.equal(f.states.at(-1),'retry');await f.tick(2000);assert.equal(n,2);assert.equal(f.states.at(-1),'saved');
});
test('學生視角撤銷、唯讀衝突及換卷後不自動寫入',async()=>{
 let ok=false;const f=setup({allow:async()=>ok});f.sync.changed();await f.tick(600);
 f.sync.changed();await f.tick(6000);assert.equal(f.writes.length,0);ok=true;await f.sync.retry();assert.equal(f.writes.length,1);
 f.sync.changed();f.sync.dispose();await f.tick(2000);assert.equal(f.writes.length,1);
 let attempts=0;const g=setup({save:async()=>{attempts++;throw Error('DRAFT_CONFLICT')}});
 g.sync.changed();await g.sync.flush();g.sync.resume();g.sync.changed();await g.tick(80000);assert.equal(attempts,1);
});
test('草稿背景重試不能送出任何待確認的交卷',async()=>{
 let value,requests=0;
 const box=outbox({storage:{getItem:()=>value,setItem:(k,v)=>{value=v}},scope:{sessionUid:'test',tabId:'tab',planId:'p',segmentId:'s',scopeRevision:'v'},transport:async()=>requests++});
 box.enqueue('submit',{a:'x'},0);
 await assert.rejects(box.flush('draft'),/PENDING_REQUEST_EXISTS/);assert.equal(requests,0);
});
test('課本作業收據只清除已備份的副本，同步途中輸入的答案須保留至下一次確認',async()=>{
 let value,release;
 const box=outbox({storage:{getItem:()=>value,setItem:(k,v)=>{value=v}},scope:{sessionUid:'test',tabId:'tab',planId:'p',segmentId:'s',scopeRevision:'v'},transport:()=>new Promise(r=>release=r)});
 box.enqueue('draft',{q:'a'},0);
 const first=box.flush('draft');box.saveLocalDraft({q:'b'},0);
 release({revision:1});await first;
 assert.deepEqual(box.snapshot().draft,{answers:{q:'b'},expectedRevision:1});
 box.enqueue('draft',{q:'b'},1);const second=box.flush('draft');
 release({revision:2});await second;assert.equal(box.snapshot().draft,null);
});

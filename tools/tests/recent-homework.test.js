'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {create}=require('../../gifted_homework_status');
const className='測試班',planId='old',segmentId='week-1',key=planId+'|'+segmentId;
const post={className,date:'2026/10/11',hw1:'https://example.org/old'};
const old={className,date:post.date+'作業',exam:'常見的力｜概念一、二',score:'15',scoreNum:15,average:'13.00',examId:'legacy'};
const current={className,date:'2026/12/26小考',exam:'神經系統',score:90,examId:'quiz'};
const response=(examId='legacy',title=old.exam)=>({planId,classId:className,grades:[{
 targetId:segmentId,lessonDate:post.date,title,submission:{status:'submitted',submittedAt:10,score:0,maxScore:19},
 classScore:{examId,average:12,count:3,distribution:[1,0,0,0,2]}
}]});
function setup(grades,read=async()=>response(),posts=[post]){
 let time=0;
 const api=create({parseAssignment:url=>({planId:url.split('/').pop(),segmentId}),readSummary:read,now:()=>time});
 api.activate('test');api.observe(posts,grades,className);
 return {api,rows:()=>api.recentGrades(grades),refresh:()=>{time+=31000;api.refresh();}};
}
test('舊作業沿用單一原卡，查詢前後及重新進入保留手登分數',async()=>{
 const {api,rows,refresh}=setup([current,old]);
 for(let n=0;n<2;n++){
  const before=rows();
  assert.equal(before.length,2);assert.equal(before[0],current);
  assert.equal(before[1].nativeHomeworkSummaryKey,key);assert.equal(before[1].score,'15');
  assert(!before.some(e=>e.nativeHomeworkChecking));
  await api.load(key);
  assert.equal(rows().length,2);assert.equal(rows()[1].score,'15');assert.equal(rows()[1].average,'12.00');
  refresh();
 }
 assert.equal(old.average,'13.00');
});
test('查詢失敗仍保留舊卡原分數及平均，無永久等待',async()=>{
 const {api,rows}=setup([old],async()=>{throw Error('offline');});
 await api.load(key);assert.equal(rows().length,1);assert.equal(rows()[0].average,old.average);
 assert.equal(rows()[0].score,old.score);assert(!rows()[0].nativeHomeworkChecking);
});
test('缺少 ID 時只合併唯一同名舊作業，0 分是有效成績',async()=>{
 const {api,rows}=setup([{...old,score:'',scoreNum:null}],async()=>response(''));
 await api.load(key);assert.equal(rows().length,1);assert.equal(rows()[0].scoreNum,0);
});
test('永久 ID 衝突或缺 ID 且標題不同，不套用原生作業成績',async()=>{
 for(const result of [response('other'),response('','另一份')]){
  const {api,rows}=setup([{...old,score:'',scoreNum:null}],async()=>result);
  await api.load(key);assert.equal(rows().length,2);assert.equal(rows()[0].score,'');
  assert.equal(rows()[0].average,old.average);assert.equal(rows()[1].scoreNum,0);
  assert.equal(api.display(rows()[0]).score,null);
  assert.equal(api.pendingForExam(rows()[0]).status,'unconfirmed');
 }
});
test('跨班、轉班、同日多份或不同分堂不得借用現有卡片',()=>{
 for(const grades of [[{...old,className:'別班'}],[{...old,isTransferFormerClass:true}],[old,{...old,examId:'second'}],[{...old,giftedPlanId:planId,giftedSegmentId:'week-2'}]]){
  const {rows}=setup(grades);assert.equal(rows().length,grades.length+1);
  assert(rows().at(-1).nativeHomeworkChecking);
 }
});
test('獨立卡依日期插入，失敗後移除、查到成績欄後合併',async()=>{
 const early={...current,date:'2026/09/01小考',examId:'early'};
 const grades=[current,early];
 const {api,rows}=setup(grades,async a=>{if(a.planId!=='old')throw Error('offline');return response();},
  [post,{...post,date:'2026/11/07',hw1:'https://example.org/nov'}]);
 assert.deepEqual(rows().map(x=>x.date),[current.date,'2026/11/07作業',old.date,early.date]);
 await api.load('nov|week-1');await api.load(key);
 assert.equal(rows().length,3);assert.equal(rows()[1].score,0);assert(!rows()[1].nativeHomeworkChecking);
 grades.splice(1,0,old);api.observe([post],grades,className);
 assert.equal(rows().length,3);assert.equal(rows()[1].score,'15');assert(!rows()[1].nativeHomeworkStandalone);
});

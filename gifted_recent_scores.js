(function(root){
 'use strict';
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;
 };
 const label={regular:'平時成績',review:'複習題本',mock:'模擬試題'};
 const menus=['regular','review','mock'];
 let order='date';
 let active='regular',shown=false,source=null,version=0,opened=null,cache=null;
 const host=()=>document.getElementById('giftedRecentScores');
 const regular=()=>document.getElementById('tab-content-1');
 function sync(){
  const enable=!!source&&shown;
  host().hidden=!enable;
  regular().classList.toggle('grs-inactive',enable&&active!=='regular');
  for(const btn of host().querySelectorAll('[data-score-kind]'))btn.setAttribute('aria-pressed',String(btn.dataset.scoreKind===active));
 }
 function reset(api=null){
  version++;order='date';source=api;active='regular';cache=opened=null;
  const box=host();box.replaceChildren();
  if(api){
   const group=el('div','grs-menu');group.setAttribute('role','group');group.setAttribute('aria-label','成績類別');
   menus.forEach(key=>{
    const button=el('button','',label[key]);button.type='button';button.dataset.scoreKind=key;
    button.onclick=()=>{if(active!==key)choose(key);};group.append(button);
   });
   const pane=el('div','grs-pane');pane.setAttribute('aria-live','polite');
   box.append(group,pane);
  }
  sync();
 }
 function show(on){
  shown=on;
  // 點選主分頁或從推播導覽時，既有平時成績卡必須可見。
  active='regular';cache=opened=null;version++;host().querySelector('.grs-pane')?.replaceChildren();
  sync();
 }
 function sortPicker(){
  const picker=el('div','grs-sort');
  picker.setAttribute('role','group');picker.setAttribute('aria-label','章節排序');
  for(const [key,title] of [['date','按派發日期'],['chapter','按章節']]){
   const btn=el('button','',title);btn.type='button';btn.dataset.order=key;
   btn.setAttribute('aria-pressed',String(order===key));
   btn.onclick=()=>{
    if(order===key)return;
    order=key;choose('review');
    host().querySelector('[data-order="'+key+'"]')?.focus({preventScroll:true});
   };
   picker.append(btn);
  }
  return picker;
 }
 function planKey(item,plan){
  return plan?[item.id,plan.date,plan.assigned].join('/'):item.id;
 }
 function chapterTitle(item){
  if(item.kind==='mock')return '第 '+Number(item.id.split('-').pop())+' 回';
  return item.label.replace(/^第1([0-5])章/,(_,n)=>'第十'+['','一','二','三','四','五'][n]+'章')
   .replace(/^(第[^章]+章)\s*[-－]\s*/,'$1　');
 }
 function row(item,api,plan=item.kind==='review'?api.plan(item):null){
  const p=item.progress,stamp=p?.submittedAt||item.receipt?.submittedAt;
  const ready=!!(p||item.receipt);
  const early=plan&&!plan.assigned;
  const draft=!ready&&item.hasDraft;
  const unknown=!ready&&cache.draftStatusUnavailable&&item.hasDraft==null;
  const line=el('button','grs-row');
  line.dataset.plan=planKey(item,plan);
  line.type='button';
  line.dataset.scoreChapter=item.id;
  const body=el('span','grs-info');
  body.append(el('strong','',chapterTitle(item)));
  const meta=el('small','grs-meta');
  if(plan?.date){
   const [,m,d]=plan.date.split('-');
   const date=Number(m)+'/'+Number(d);
   meta.append(el('span','',early?'預計進度 '+date:date+' 派發'));
  }
  if(stamp)meta.append(el('span','',new Date(stamp).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei',month:'numeric',day:'numeric'})+' 交卷'));
  if(draft)meta.append(el('span','grs-saved','已存草稿'));
  else if(!ready&&!unknown&&!plan)meta.append(el('span','','尚未交卷'));
  if(meta.childElementCount)body.append(meta);
  line.append(body);
  if(p&&Number.isFinite(p.score)&&p.maxScore>0){
   const score=el('span','grs-points');
   if(p.manualCount&&p.gradingVersion)score.append(el('span','grs-temp','暫計'));
   score.append(el('strong','',p.score),el('small','',' / '+p.maxScore+(item.kind==='review'?' 題':' 分')));
   line.append(score);
  }else if(ready)line.append(el('span','grs-state',p?'自行對答':'成績待核對'));
  else if(draft)line.append(el('span','grs-answer grs-resume','繼續作答'));
  else if(unknown)line.append(el('span','grs-answer','開啟作答'));
  else if(early)line.append(el('span','grs-answer grs-ahead','提前作答'));
  else line.append(el('span','grs-answer','前往作答'));
  const arrow=el('span','grs-next');arrow.setAttribute('aria-hidden','true');line.append(arrow);
  line.onclick=()=>{if(source===api&&active===item.kind&&shown&&line.isConnected)api.open(item,line);};
  return line;
 }
 async function choose(kind){
  const api=source,stamp=++version,pane=host().querySelector('.grs-pane');
  active=kind;sync();pane.replaceChildren();
  if(kind==='regular')return;
  pane.append(el('p','grs-info-text','正在讀取成績…'));
  try{
   const data=cache||await (opened||=api.list());
   if(stamp!==version||source!==api)return;
   if(!Array.isArray(data?.entries))throw Error('INVALID_SCORE_LIST');
   cache=data;
   const rows=data.entries.filter(x=>x.kind===kind&&api.visible(x));
   const done=rows.filter(x=>x.progress||x.receipt).length;
   pane.replaceChildren();
   if(!rows.length){pane.append(el('p','grs-info-text','目前還沒有開放的'+label[kind]+'。'));return;}
   const byNumber=(a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true});
   const plans=new Map();
   if(kind==='review')rows.forEach(r=>plans.set(r,api.plan(r)));
   if(kind==='review'&&order==='date'){
    rows.sort((a,b)=>{
     const x=plans.get(a),y=plans.get(b);
     return Number(y.assigned)-Number(x.assigned)||
      (x.assigned?y.date.localeCompare(x.date):x.date.localeCompare(y.date))||byNumber(a,b);
    });
   }else rows.sort(byNumber);
   const top=el('div','grs-head');
   top.append(el('h2','',label[kind]),el('span','','已完成 '+done+' / '+rows.length+(kind==='review'?' 章':' 回')));
   pane.append(top);
   if(kind==='review')pane.append(sortPicker());
   if(data.draftStatusUnavailable){
    const retry=el('button','grs-retry','重試');retry.type='button';retry.onclick=refresh;
    const note=el('p','grs-info-text','草稿狀態暫時無法確認。');note.append(retry);pane.append(note);
   }
   const upcoming=rows.some(r=>r.planDate&&!plans.get(r)?.assigned);
   const hint=upcoming?'可提前作答，交卷後會計入成績並顯示解答。':'交卷後可點選成績，查看錯題與解答。';
   pane.append(el('p','grs-info-text',hint));
   let list;
   const firstPlanned=order==='date'&&rows.find(r=>plans.get(r)?.assigned===false);
   for(const item of rows){
    const startPlan=item===firstPlanned;
    if(startPlan)pane.append(el('h3','grs-upcoming','預計進度'));
    if(!list||startPlan){list=el('div','grs-list');pane.append(list);}
    list.append(row(item,api,plans.get(item)));
   }
  }catch{
   if(stamp!==version||source!==api)return;
   cache=opened=null;const retry=el('button','grs-retry','重新讀取');retry.type='button';retry.onclick=()=>choose(kind);
   pane.replaceChildren(el('p','grs-info-text','暫時無法讀取成績。'),retry);
  }
 }
 function syncCalendar(){
  if(!source||!cache||!shown||active==='regular')return;
  const visible=cache.entries.filter(x=>x.kind===active&&source.visible(x)).map(x=>planKey(x,x.kind==='review'?source.plan(x):null)).sort();
  const displayed=Array.from(host().querySelectorAll('.grs-row'),n=>n.dataset.plan).sort();
  if(visible.join('|')!==displayed.join('|'))choose(active);
 }
 function redraw(item){
  const old=Array.from(host().querySelectorAll('button.grs-row')).find(b=>b.dataset.scoreChapter===item.id);
  if(old)old.replaceChildren(...row(item,source).childNodes);
 }
 function updateDraft(id,hasDraft){
  const item=cache?.entries.find(x=>x.id===id);
  if(!item||item.progress||item.receipt||item.hasDraft===hasDraft)return;
  item.hasDraft=hasDraft;
  redraw(item);
 }
 function updateScore(id,result){
  if(!result||!cache)return;
  const item=cache.entries.find(x=>x.id===id);
  if(!item)return;
  // 另一台裝置可能已交卷，依原卷更新清單，避免仍顯示作答入口。
  if(!item.progress){refresh();return;}
  if(!Number.isFinite(result.earnedPoints))return;
  const p=item.progress;
  if(p.score===result.earnedPoints&&p.manualCount===(result.pending??p.manualCount))return;
  p.score=result.earnedPoints;p.manualCount=result.pending??p.manualCount;
  redraw(item);
 }
 function refresh(){
  cache=opened=null;
  if(source&&shown&&active!=='regular')choose(active);
 }
 root.GiftedRecentScores={show,reset,refresh,syncCalendar,updateDraft,updateScore};
})(window);

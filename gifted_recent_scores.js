(function(root){
 'use strict';
 const el=(tag,cls,text)=>{
  const node=document.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;
 };
 const label={regular:'平時成績',review:'複習題本',mock:'模擬試題'};
 const menus=['regular','review','mock'];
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
  version++;source=api;active='regular';cache=opened=null;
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
 function row(item,api){
  const p=item.progress,stamp=p?.submittedAt||item.receipt?.submittedAt;
  const ready=!!(p||item.receipt);
  const title=item.kind==='mock'?'第 '+Number(item.id.split('-').pop())+' 回':item.label.replace(/^(第[^章]+章)\s*[-－]\s*/,'$1　');
  const line=el('button','grs-row');
  line.type='button';
  line.dataset.scoreChapter=item.id;
  const body=el('span','grs-info');
  body.append(el('strong','',title));
  if(stamp)body.append(el('small','',new Date(stamp).toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei'})+' 交卷'));
  if(!ready)body.append(el('small','','尚未交卷'));
  line.append(body);
  if(p&&Number.isFinite(p.score)&&p.maxScore>0){
   const score=el('span','grs-points');
   if(p.manualCount&&p.gradingVersion)score.append(el('span','grs-temp','暫計'));
   score.append(el('strong','',p.score),el('small','',' / '+p.maxScore+(item.kind==='review'?' 題':' 分')));
   line.append(score);
  }else if(ready)line.append(el('span','grs-state',p?'自行對答':'成績待核對'));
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
   if(kind==='review')rows.sort((a,b)=>api.date(b.id).localeCompare(api.date(a.id))||b.id.localeCompare(a.id));
   else rows.sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}));
   const top=el('div','grs-head');
   top.append(el('h2','',label[kind]),el('span','','已完成 '+done+' / '+rows.length+(kind==='review'?' 章':' 回')));
   const unit=kind==='review'?'章節':'回次';
   pane.append(top,el('p','grs-info-text',done===rows.length?'點選'+unit+'，查看解答與訂正。':'點選'+unit+'即可作答，交卷後可查看錯題與解答。'));
   const list=el('div','grs-list');rows.forEach(item=>list.append(row(item,api)));pane.append(list);
  }catch{
   if(stamp!==version||source!==api)return;
   cache=opened=null;const retry=el('button','grs-retry','重新讀取');retry.type='button';retry.onclick=()=>choose(kind);
   pane.replaceChildren(el('p','grs-info-text','暫時無法讀取成績。'),retry);
  }
 }
 function syncCalendar(){
  if(!source||!cache||!shown||active==='regular')return;
  const visible=cache.entries.filter(x=>x.kind===active&&source.visible(x)).map(x=>x.id).sort();
  const displayed=Array.from(host().querySelectorAll('.grs-row'),n=>n.dataset.scoreChapter).sort();
  if(visible.join('|')!==displayed.join('|'))choose(active);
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
  const old=Array.from(host().querySelectorAll('button.grs-row')).find(b=>b.dataset.scoreChapter===id);
  if(old)old.replaceChildren(...row(item,source).childNodes);
 }
 function refresh(){
  cache=opened=null;
  if(source&&shown&&active!=='regular')choose(active);
 }
 root.GiftedRecentScores={show,reset,refresh,syncCalendar,updateScore};
})(window);

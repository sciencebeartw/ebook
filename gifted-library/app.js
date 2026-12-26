(function(){'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const inputs=window.GiftedLibraryAnswerInputs;
 const params=new URLSearchParams(location.search),target=params.get('target');
 const recent=params.get('via')==='recent',mock=target==='mock'||(recent&&/^grb-mock-\d{1,2}$/.test(target));
 // 既有成績及僅有收據的入口都只可查卷。
 const recentAnswer=recent&&params.get('intent')==='answer';
 const canAnswerRecent=task=>recentAnswer&&task.chapterId===target&&task.status==='draft'&&content?.status!=='submitted';
 let transport,content=null,busy=false,changed=false,epoch=0,pending=null;
 let renderedEpoch,mediaQueue,sync,conflict=false;
 function refreshImage(image){
  if(!content||renderedEpoch!==epoch)return null;
  const {chapterId,revision}=content,generation=epoch;
  const questionId=image.closest('.student-question').dataset.id,sha256=image.dataset.mediaSha;
  const key=JSON.stringify([questionId,sha256]);
  if(!mediaQueue||mediaQueue.generation!==generation){
   mediaQueue={generation,items:new Map()};
   const queue=mediaQueue;
   setTimeout(()=>flushMedia(queue,chapterId,revision),50);
  }
  if(!mediaQueue.items.has(key)){
   const item={questionId,sha256};
   item.promise=new Promise((resolve,reject)=>Object.assign(item,{resolve,reject}));
   mediaQueue.items.set(key,item);
  }
  return mediaQueue.items.get(key).promise;
 }
 async function flushMedia(queue,chapterId,revision){
  if(mediaQueue===queue)mediaQueue=null;
  const entries=[...queue.items.values()];
  for(let offset=0;offset<entries.length;offset+=16){
   const batch=entries.slice(offset,offset+16);
   if(queue.generation!==epoch){batch.forEach(item=>item.resolve(null));continue;}
   try{
    const items=batch.map(({questionId,sha256})=>({questionId,sha256}));
    const response=await transport.request({action:'refreshMedia',chapterId,revision,items});
    const urls=new Map(response.items.map(({questionId,sha256,url})=>[JSON.stringify([questionId,sha256]),url]));
    for(const item of batch){
     const url=urls.get(JSON.stringify([item.questionId,item.sha256]));
     if(queue.generation!==epoch)item.resolve(null);
     else if(url)item.resolve(url);
     else item.reject(Error('QUESTION_MEDIA_UNAVAILABLE'));
    }
   }catch(error){batch.forEach(item=>queue.generation===epoch?item.reject(error):item.resolve(null));}
  }
 }
 const messages={RECEIPT_EXISTS:'已有交卷紀錄，請老師核對收據，不用重寫。',RECEIPT_CONFLICT:'交卷紀錄需要老師核對，請先不要重新送出。',ASSIGNMENT_NOT_OPEN:'這份教材尚未到開放日期。',LOGIN_REQUIRED:'登入已失效，請返回聯絡簿重新登入。',DRAFT_CONFLICT:'另一個裝置已更新答案，請重新載入最新紀錄。',FORMAL_ALREADY_SUBMITTED:'這份題本已送出，請重新載入查看結果。',ASSIGNMENT_VERSION_CHANGED:'教材版本已更新，請重新載入。',BLANKS_REQUIRE_CONFIRMATION:'尚有未填題目，請完成作答或勾選空白確認。',TEACHER_VIEW_READ_ONLY:'目前是老師唯讀檢視。',TRY_LATER:'操作較頻繁，請稍後再試。'};
 const message=e=>messages[e.message]||'連線暫時未完成，答案已保留，請重試。';
 const key=()=> 'gifted-library-draft-v1:'+transport.sessionUid+':'+content.chapterId;
 function collect(){return Object.fromEntries(content.questions.map(q=>{const el=$('questions').querySelector('[data-id="'+CSS.escape(q.id)+'"]');return [q.id,q.type==='manual'?inputs.read(q,el):q.type==='multiple'?[...el.querySelectorAll('input:checked')].map(x=>x.value):el.querySelector('input:checked')?.value||null];}));}
 function stopSync(){sync?.dispose();sync=null;conflict=false;GiftedDraftSync.status('');}
 function writable(){return content&&content.status==='draft'&&!transport.readOnly&&(!recent||canAnswerRecent(content));}
 // 儲存回覆到達前關頁，只有雲端內容與原請求一致時才接續傳送新編輯。
 function ackMatches(saved,next){
  const req=saved.pending;
  if(req?.action!=='draft'||req.chapterId!==next.chapterId||req.expectedRevision+1!==next.draftRevision)return false;
  const normalize=a=>Object.entries(a||{}).filter(([,v])=>v!=null&&(!Array.isArray(v)||v.length)).sort(([x],[y])=>x.localeCompare(y));
  return JSON.stringify(normalize(req.answers))===JSON.stringify(normalize(next.answers));
 }
 function startSync(){
  if(!writable()||pending?.action==='submit')return;
  sync=GiftedDraftSync.create({
   allow:()=>transport.confirmWrite('autoDraft'),
   report(state,e){
    if(e?.message==='DRAFT_CONFLICT'||e?.message==='FORMAL_ALREADY_SUBMITTED'){
     conflict=true;controls();
     $('status').textContent=message(e);
    }
    GiftedDraftSync.status(state,conflict?'其他裝置已更新，請重新載入核對。':e&&state==='error'?message(e):'');
   },
   async save(){
    if(!writable()||conflict||pending&&pending.action!=='draft')throw Error('DRAFT_CONFLICT');
    const id=content.chapterId;
    if(!pending){
     pending={action:'draft',chapterId:id,revision:content.revision,expectedRevision:content.draftRevision,
      requestId:crypto.randomUUID(),answers:collect(),confirmBlanks:false};
     stash();
    }
    const sent=pending;
    if(sent.action!=='draft'||sent.chapterId!==id||sent.revision!==content.revision||sent.expectedRevision!==content.draftRevision)throw Error('DRAFT_CONFLICT');
    let r;
    try{r=await transport.request(sent);}catch(e){
     if(['INVALID_ANSWERS','INVALID_CHOICE','INVALID_FILL_SLOT'].includes(e.message)){pending=null;stash();}
     throw e;
    }
    if(r.status!=='draft'||r.draftRevision!==sent.expectedRevision+1)throw Error('DRAFT_CONFLICT');
    content.draftRevision=r.draftRevision;content.answers=sent.answers;
    pending=null;changed=JSON.stringify(collect())!==JSON.stringify(sent.answers);
    stash();
    if(!changed)$('status').textContent='交卷後才能查看成績與解答。';
    return changed;
   }
  });
  if(changed)sync.changed();
 }
 async function beforeLeave(){
  if(busy)return 'busy';
  if(!sync)return !changed;
  return await sync.flush()&&!changed;
 }
 GiftedDraftSync.connect(()=>sync);
 window.GiftedDraftPage={beforeLeave};
 function stash(){if(!content||content.status==='submitted'||transport.readOnly)return;try{if(!changed&&!pending){localStorage.removeItem(key());return;}localStorage.setItem(key(),JSON.stringify({revision:content.revision,draftRevision:content.draftRevision,answers:collect(),pending}));}catch{$('status').textContent='無法暫存到這台裝置，請等雲端儲存完成再離開。';}}
 function setAnswers(answers){for(const q of content.questions){const el=$('questions').querySelector('[data-id="'+CSS.escape(q.id)+'"]');if(q.type==='manual')inputs.restore(q,el,answers[q.id]);else{const chosen=Array.isArray(answers[q.id])?answers[q.id]:[answers[q.id]];el.querySelectorAll('input').forEach(i=>i.checked=chosen.includes(i.value));}}}
 function controls(){ $('save').disabled=$('submit').disabled=busy||transport.readOnly;$('reload').disabled=busy;$('rounds').disabled=busy;$('questions').querySelectorAll('input,textarea').forEach(el=>{if(!el.closest('.fill-appeal'))el.disabled=busy||transport.readOnly||content?.status==='submitted'||pending?.action==='submit'||conflict;});}
 function addTeacherReview(line,context,feedback){
  const ask=document.createElement('button'),form=document.createElement('form'),reason=document.createElement('textarea');
  const title=document.createElement('label'),send=document.createElement('button'),notice=document.createElement('span');
  ask.type='button';ask.textContent='申請老師覆判';ask.setAttribute('aria-expanded','false');
  title.textContent='請說明你認為原答符合題意的原因';reason.required=true;reason.maxLength=500;
  title.append(reason);send.type='submit';send.textContent='送給這堂課的老師';notice.setAttribute('role','status');
  form.className='fill-appeal';form.hidden=true;form.append(title,send,notice);line.append(ask,form);
  ask.onclick=()=>{form.hidden=!form.hidden;ask.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)reason.focus();};
  form.onsubmit=async event=>{
   event.preventDefault();const why=reason.value.trim();if(!why){notice.textContent='請填寫申請理由。';reason.focus();return;}
   if(send.disabled)return;send.disabled=true;reason.readOnly=true;ask.disabled=true;notice.textContent='正在送出…';
   try{
    const sent=await transport.requestTeacherReview({...context,message:feedback+'\n申請理由：'+why});
    if(sent){title.hidden=true;send.hidden=true;notice.textContent='老師覆判申請已送出。裁定後可在交卷結果查看。';return;}
    notice.textContent='已取消送出。';
   }catch(e){notice.textContent=e.message||'暫時無法送出，可用原理由重試。';}
   send.disabled=false;ask.disabled=false;reason.readOnly=false;
  };
 }
 function appendPaperCorrection(container, item, question) {
  if(transport.readOnly||!(mock?['single','multiple'].includes(question.type):['blanks','mixed'].includes(question.answerInputs?.mode)))return;
  const {chapterId,revision}=content, questionId=question.id, generation=epoch;
  const raw=item.answer??content.answers?.[question.id];
  const labels=mock?['整題']:question.answerInputs.labels;
  const selected=mock&&Array.isArray(raw)?question.options.map(option=>option.id).filter(id=>raw.includes(id)):raw;
  const original=mock?[GiftedLibraryResultGrid.choiceText(question,selected)]:inputs.submittedValues(question,raw);
  if(!original)return;
  const paperStatuses=item.paperStatuses||{};
  const eligible=labels.map((label,slot)=>({label,slot})).filter(({slot})=>!paperStatuses[slot]&&
   (mock?['wrong','blank'].includes(item.outcome):
    typeof original[slot]==='string'&&typeof item.referencePositions?.[slot]==='string'&&item.scoredSlots?.[slot]!=='correct'));
  for(const [slot,status] of Object.entries(paperStatuses)){
   const line=document.createElement('p');
   line.textContent=(mock?'':labels[slot]+' · ')+(status==='approved'?'老師已核准更正，依紙本計分':'老師未核准這次更正');
   container.append(line);
  }
  if(!eligible.length)return;
  const form=document.createElement('form'),open=document.createElement('button'),field=document.createElement('label');
  const select=document.createElement('select'),reasonLabel=document.createElement('label'),reason=document.createElement('textarea');
  const send=document.createElement('button'),status=document.createElement('p');
  open.type='button';open.textContent='申請更正誤填答案';open.setAttribute('aria-expanded','false');
  field.textContent='誤填的小題';for(const {label,slot} of eligible)select.add(new Option(label,slot));
  field.append(select);field.hidden=mock;reasonLabel.textContent='紙本原答與更正原因';reason.required=true;reason.maxLength=500;
  reason.placeholder=mock?'例如：紙本原先選④，線上誤選③。':'例如：紙本原先寫 △，線上誤填 ○。';reasonLabel.append(reason);
  send.type='submit';send.textContent='送出誤填更正申請';status.setAttribute('role','status');
  form.className='fill-appeal';form.hidden=true;form.append(field,reasonLabel,send,status);container.append(open,form);
  open.onclick=()=>{form.hidden=!form.hidden;open.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)reason.focus();};
  form.onsubmit=async event=>{
   event.preventDefault();if(send.disabled)return;
   const why=reason.value.trim();if(!why){reason.focus();return;}
   const selected=eligible.find(entry=>String(entry.slot)===select.value);
   if(generation!==epoch||!selected||selected.label!==select.selectedOptions[0]?.text){
    status.textContent='無法確認這一格，請重新開啟題本再申請。';
    return;
   }
   const {slot}=selected;
   const label=question.sourceTitle?.split('｜').at(-1)?.trim()||question.label;
   const marker='[book-copy:'+chapterId+':'+revision+':'+questionId+':'+slot+']';
   const book=mock?'模擬試題':'複習題本';
   const message=['【'+book+'誤填答案更正】'+content.label+'｜'+label+(mock?'':'｜'+labels[slot]),marker,
    '原答：'+(original[slot]||'（留白）'),'申請理由：'+why].join('\n');
   send.disabled=true;reason.readOnly=true;select.disabled=true;open.disabled=true;status.textContent='正在送出…';
   try{
    if(await transport.requestTeacherReview({chapterId,revision,questionId,slot,message,kind:'paperCorrection'})){
     field.hidden=true;reasonLabel.hidden=true;send.hidden=true;status.textContent='更正申請已送出，等待老師核准。';return;
    }
    status.textContent='已取消送出。';
   }catch(error){status.textContent=error.message||'暫時無法送出，可用原理由重試。';}
   send.disabled=false;reason.readOnly=false;select.disabled=false;open.disabled=false;
  };
 }
 function appendFillReviews(container, item, markReviewed, q) {
  const chapterId=content.chapterId, revision=content.revision, generation=epoch;
  if(transport.readOnly)return;
  for(const {slot,label} of item.reviewSlots||[]){
   if(item.paperStatuses?.[slot]==='approved'||item.teacherStatuses?.[slot])continue;
   const original=inputs.submittedValues(q,item.answer??content.answers?.[q.id])?.[slot];
   const reference=item.referencePositions?.[slot];
   if(typeof original==='string' && typeof reference==='string' && window.GiftedLibraryFillState(original,reference,q.id,label)==='correct')continue;
   const line=document.createElement('div'),button=document.createElement('button'),status=document.createElement('span');
   button.type='button';button.textContent='申請 AI 複判 · '+label;
   status.setAttribute('role','status');line.className='fill-review';line.append(button,status);container.append(line);
   button.onclick=async()=>{
    if(button.disabled||generation!==epoch)return;
    button.disabled=true;status.textContent='複判中…';
    try{
     const result=await transport.request({action:'reviewFill',chapterId,revision,questionId:item.questionId,slot});
     if(generation!==epoch)return;
     if(result.status==='done'){
      markReviewed(item.questionId,slot,result.conclusion);
      if(result.score){
       const current=content.result;
       const {scoredSlots,outcome,...totals}=result.score;
       content.result={...current,...totals,results:current.results.map(row=>row.questionId===item.questionId?{...row,scoredSlots,outcome}:row)};
       showScore(content.result);
      }
      status.textContent=({equivalent:'答案等義',different:'答案不同',uncertain:'需老師確認'}[result.conclusion]||'需老師確認')+'。'+result.explanation;
      button.textContent=label+' · 已複判';
      if(result.conclusion!=='equivalent' && !mock){
       const question=q.sourceTitle?.split('｜').pop().trim()||q.label;
       const text=['【複習題本填充題覆判】'+content.label+'｜'+question+'｜'+label,
        '[book-review:'+chapterId+':'+revision+':'+item.questionId+':'+slot+']',
        '原答：'+(typeof original==='string'?original:(item.answer||'舊版合併作答')),
        '參考：'+(typeof reference==='string'?reference:item.expected||'見題本'),
        'AI 複判：'+status.textContent].join('\n');
       addTeacherReview(line,{chapterId,revision,questionId:item.questionId,slot},text);
      }
     }else{
      button.disabled=false;button.textContent='查看複判結果';status.textContent='這一格已受理，稍後可查看。';
     }
    }catch(e){if(generation!==epoch)return;button.disabled=false;status.textContent='暫時無法取得結果，可再試一次。';}
   };
  }
 }
 function showScore(result){
  const pending=result.pending?(result.gradingVersion?'；'+result.pending+' 題待複核，分數可能更新':'；另有 '+result.pending+' 題請自行對照解答'):'';
  $('result').textContent='已完成作答。'+(result.gradingVersion&&result.pending?'暫計分數':'得分')+'：'+result.earnedPoints+'／'+result.autoMaxPoints+pending+'。\n請核對答案，並在題本上訂正。';
 }
 function showReceipt(ticket){
  const box=$('receipt');
  if(!box)return;
  box.hidden=!ticket;
  box.replaceChildren();
  if(!ticket)return;
  const title=document.createElement('strong'),number=document.createElement('span'),hint=document.createElement('span');
  title.textContent='交卷收據 · '+new Date(ticket.submittedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
  number.textContent=ticket.code;
  hint.textContent=!ticket.backedUp?'已收到答卷，備份待確認。請稍後重開這份題本，不用重寫。':
   !ticket.scoreSaved?'已備份，成績還沒登記。請稍後重開這份題本，不用重寫。':'成績有疑問時，把編號告訴老師即可。';
  box.append(title,number,hint);
  box.classList.toggle('pending',!ticket.backedUp||!ticket.scoreSaved);
 }
 function showResult(result){$('actions').hidden=true;showScore(result);
  const articles=new Map(Array.from($('questions').children,article=>[article.dataset.id,article]));
  const markReviewed=GiftedLibraryResultGrid.render($('resultGrid'),content.questions,result,content.answers,id=>{
   const article=articles.get(id);
   article.focus({preventScroll:true});
   article.scrollIntoView({block:'start'});
  });
  const byId=new Map(content.questions.map(q=>[q.id,q]));
  const outcomes={correct:'答對',wrong:'答錯',blank:'未作答',pending:result.gradingVersion?'待複核':'請自行核對'};
  for(const item of result.results){
   const q=byId.get(item.questionId);
   if(!q)continue;
   const detail=articles.get(q.id).querySelector('.question-result');
   const answer=item.acceptedAnswers?.length?item.expected:GiftedTypedQuestion.answerText(q,item.correctAnswers||[]);
   detail.hidden=false;
   detail.dataset.outcome=item.outcome;
   const outcome=item.answerKeyUpdated?'原判答錯，依修訂答案可給分，原成績保留':outcomes[item.outcome]||'尚無判定';
   detail.textContent=outcome+'\n參考答案：'+(inputs.reference(q,item)||answer||item.expected||'請參考題本解答');
   for(const [slot, review] of Object.entries(item.teacherStatuses||{})){
    const line=document.createElement('p');
    const label=q.answerInputs?.labels[slot]||'本題填答';
    const verdict=review.status==='approved'?'老師覆判：答對，按整題計分':'老師覆判：維持原判';
    line.textContent=label+' · '+verdict+(review.note?'。'+review.note:'');
    detail.append(line);
   }
   appendPaperCorrection(detail,item,q);
   appendFillReviews(detail,item,markReviewed,q);
  }
  $('questionResults').hidden=false;
 }
 const retryRead=$('retryRead');
 function clearRetry(){if(retryRead){retryRead.hidden=true;retryRead.onclick=null;}}
 function readFailed(error,again){
  $('status').textContent=message(error);
  if(error.message?.startsWith('RECEIPT_')||!transport?.retryInitialLoad || !retryRead || ['LOGIN_REQUIRED','ASSIGNMENT_NOT_OPEN','CLASS_NOT_AUTHORIZED','ENROLLMENT_INACTIVE'].includes(error.message))return;
  $('status').textContent=error.message==='TRY_LATER'?'操作較頻繁，請稍後再試。':'暫時無法載入，連線恢復後可以重試。';
  retryRead.hidden=false;
  retryRead.onclick=()=>{clearRetry();again();};
 }
 async function list(){stopSync();clearRetry();const mine=++epoch;content=null;pending=null;changed=false;$('title').textContent='模擬試題';$('paper').hidden=true;$('list').hidden=true;$('rounds').hidden=true;$('status').textContent='正在讀取回次…';
  try{const r=await transport.request({action:'list'});if(mine!==epoch)return;const rows=r.entries.filter(e=>e.kind==='mock');$('status').textContent=rows.length?'自行選擇要練習的回次；已完成的回次可以查看答案。':'目前還沒有開放的模擬試題。';$('list').hidden=false;$('list').innerHTML=rows.map(e=>'<button type="button" data-chapter="'+esc(e.id)+'"><strong>'+esc(e.label)+'</strong><small>'+ (e.progress?'已完成 · '+e.progress.score+'／'+e.progress.maxScore:e.receipt?'已交卷 · 成績待核對':e.hasDraft?'繼續作答 · 已儲存草稿':(r.draftStatusUnavailable?'開啟試題':'尚未作答')+' · '+e.questionCount+' 題')+'</small></button>').join('');$('list').querySelectorAll('button').forEach(b=>b.onclick=()=>load(b.dataset.chapter));}catch(e){if(mine===epoch)readFailed(e,list);}
 }
 async function loadTask(chapterId){
  try{return await transport.request({action:'task',chapterId,deferMedia:true});}
  catch(error){if(error.message!=='SERVER_OWNED_FIELD')throw error;return transport.request({action:'task',chapterId});}
 }
 async function load(chapterId){stopSync();clearRetry();showReceipt(null);const mine=++epoch;busy=true;if(content)stash();pending=null;$('status').textContent='正在載入題目…';controls();
  try{const next=await loadTask(chapterId);if(mine!==epoch)return;
   if(recent&&(next.chapterId!==target||(next.status!=='submitted'&&!canAnswerRecent(next)))){
    $('paper').hidden=true;$('title').textContent='交卷紀錄待核對';
    $('status').textContent='請先返回近期成績重新查看，不用重寫。';return;
   }
   content=next;changed=false;BearStudentMedia.reset();$('title').textContent=mock?'模擬試題':'複習題本';$('list').hidden=true;$('paper').hidden=false;$('rounds').hidden=!mock||recent;$('summary').textContent=next.label+' · '+next.questionCount+' 題';$('result').textContent='';$('questionResults').hidden=true;$('resultGrid').replaceChildren();$('blanks').checked=false;$('actions').hidden=next.status==='submitted';
   renderedEpoch=mine;
   $('questions').innerHTML=next.questions.map(q=>'<article class="student-question" tabindex="-1" data-id="'+esc(q.id)+'">'+GiftedTypedQuestion.question(q)+(q.type==='manual'?inputs.fields(q):'')+'<div class="question-result" hidden></div></article>').join('');
   let answers=next.answers||{},notice=next.hasDraft?'已載入儲存的草稿，請繼續作答。':'先作答，送出後即可核對答案。';
   try{const saved=JSON.parse(localStorage.getItem(key())||'null');if(saved&&saved.revision===next.revision&&writable()&&(saved.draftRevision===next.draftRevision||ackMatches(saved,next))){answers=saved.answers;pending=saved.draftRevision===next.draftRevision?saved.pending||null:null;changed=true;notice=pending?'上次送出結果尚待確認，請按原按鈕重試。':'已恢復此裝置尚未送出的答案。';}}catch{}
   setAnswers(answers);$('status').textContent=notice;startSync();BearStudentMedia.observe($('questions'));
   if(next.status==='submitted'){
    if(recent){
     $('receipt').before($('result'));
     $('questions').before($('questionResults'));
     $('questionResults').querySelector('p').textContent='點題號查看原題與解答，紅底是需要訂正的答案。';
     $('questions').before($('reload'));
     $('summary').textContent=next.label.replace(/^(第[^章]+章)\s*[-－]\s*/,'$1 ')+' · '+next.questionCount+' 題';
    }
    showResult(next.result);showReceipt(next.receipt);try{localStorage.removeItem(key());}catch{}$('status').textContent='已收到作答紀錄。';}
  }catch(e){if(mine===epoch)readFailed(e,()=>load(chapterId));}finally{if(mine===epoch){busy=false;controls();}}
 }
 async function write(action){if(busy||!content||transport.readOnly||content.status==='submitted'||(recent&&!canAnswerRecent(content)))return;
  busy=true;controls();
  try{
   if(action==='draft'){
    if(!sync||conflict){$('status').textContent=conflict?messages.DRAFT_CONFLICT:'上次交卷尚待確認，請重新載入查詢。';return;}
    if(!sync.pending())sync.changed();
    await sync.retry();return;
   }
   if(action!=='submit'||conflict||sync&&!await sync.flush())return;
   if(!await transport.confirmWrite('submit'))return;
   if(!pending){pending={action:'submit',chapterId:content.chapterId,revision:content.revision,expectedRevision:content.draftRevision,requestId:crypto.randomUUID(),answers:collect(),confirmBlanks:$('blanks').checked};stash();}
   if(pending.action!==action){$('status').textContent='上次'+(pending.action==='submit'?'送出':'儲存')+'結果待確認，請先重試原按鈕。';return;}
   $('status').textContent=action==='submit'?'正在送出並核對…':'正在儲存…';
   if(pending.action!=='submit'||pending.chapterId!==content.chapterId||pending.revision!==content.revision)return;
   const r=await transport.request(pending);
   if(r.status!=='submitted')throw Error('RETRY_OR_CHECK_RECEIPT');
   pending=null;content={...content,...r};changed=false;
   if(r.status==='submitted'){
    stopSync();
    try{localStorage.removeItem(key());}catch{}
    $('actions').hidden=true;
    $('status').textContent='已收到你的作答。';
    // 通知失敗仍須顯示已收件的原始結果，不重送。
    if(action==='submit'&&r.receipt){
     try{await transport.showSubmissionNotice?.(content.label,content.chapterId,r.receipt);}catch{}
    }
    showResult(r.result);showReceipt(r.receipt);
    const score=$('result');
    score.tabIndex=-1;
    score.focus({preventScroll:true});
    score.scrollIntoView({block:'start'});
   }
  }catch(e){$('status').textContent=message(e);if(['BLANKS_REQUIRE_CONFIRMATION','INVALID_ANSWERS','INVALID_CHOICE'].includes(e.message)){
    pending=null;if(!sync)startSync();
   }else if(e.message==='DRAFT_CONFLICT'){conflict=true;}
   stash();}
  finally{busy=false;controls();}
 }
 $('questions').addEventListener('input',event=>{if(!writable()||!sync||busy||conflict||pending?.action==='submit'||!inputs.acceptEdit(event.target))return;changed=true;stash();sync.changed();});$('save').onclick=()=>write('draft');$('submit').onclick=()=>write('submit');$('reload').onclick=async()=>{
  if(!content||busy)return;
  if(conflict){
   if(!await transport.confirmReload())return;
   pending=null;changed=false;try{localStorage.removeItem(key());}catch{}
  }else if((await beforeLeave())!==true&&pending?.action!=='submit')return;
  load(content.chapterId);
 };
 $('rounds').onclick=async()=>{if(await beforeLeave()===true)list();};
 BearStudentMedia.bind($('questions'),refreshImage);
 window.GiftedLibraryPage={dirty:()=>changed};
 try{
  if(parent===window)throw Error('LOGIN_REQUIRED');
  transport=parent.GiftedLibraryEbook.getTransport(window);
  parent.GiftedLibraryEbook.pageReady?.(window);
  $('name').textContent=transport.studentName;
  if(target==='mock'&&!recent)list();
  else if(/^grb-chapter-\d{2}$/.test(target||'')||(recent&&/^grb-mock-\d{1,2}$/.test(target||'')))load(target);
  else $('status').textContent='請從聯絡簿的教材按鈕進入。';
 }catch(e){$('status').textContent=message(e);}
})();

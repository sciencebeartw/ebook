(function(root){'use strict';
 const API='https://asia-east1-sciencebear-quizbank.cloudfunctions.net/giftedLibraryStudentApi';
 let session=null,overlay=null,frame=null,generation=0,unsubscribe=null,opener=null,scrollY=0;
 const policy=root.GIFTED_LIBRARY_POLICY;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let boundaryTimer=null,frameTimer=null,frameStatus=null;
 const pilotRoot=()=>document.getElementById('giftedLibraryPilotEntry');
 function clearPilot(){const entry=pilotRoot();if(entry){entry.hidden=true;entry.replaceChildren();}}
 function close(clear=false){clearTimeout(frameTimer);frameStatus=null;generation++;unsubscribe?.();unsubscribe=null;frame?.remove();overlay?.remove();frame=overlay=null;document.documentElement.classList.remove('gl-open');document.body.style.removeProperty('--gl-scroll');if(opener){root.scrollTo(0,scrollY);if(opener.isConnected)opener.focus({preventScroll:true});opener=null;}if(clear){session?.stopScoreAuth?.();root.GiftedRecentScores?.reset();clearTimeout(boundaryTimer);session=null;clearPilot();refreshPostSlots();}}
 function ready(context){close(true);const user=context.auth?.currentUser;const teacherView=context.teacherView===true&&['god_session','student_preview'].includes(context.mode);if(!user||context.preview||(!teacherView&&(context.result?.isAdmin||['admin_view','god_session','student_preview'].includes(context.mode))))return;
  if(!policy.classIds.includes(context.result.className))return;
  session={auth:context.auth,uid:user.uid,className:context.result.className,name:context.result.studentName||'',readOnly:teacherView&&context.mode==='god_session',studentPreview:context.mode==='student_preview'};
  session.useCalendar=!teacherView || session.studentPreview;
  if(session.useCalendar)fetchCalendar(session);
  if(session.useCalendar&&root.GiftedRecentScores){
   const owner=session;
   const current=()=>owner===session&&owner.auth.currentUser?.uid===owner.uid;
   owner.stopScoreAuth=owner.auth.onAuthStateChanged(user=>{
    if(owner===session&&user?.uid!==owner.uid)close(true);
   });
   root.GiftedRecentScores.reset({
    list:()=>request(owner,{action:'list'},current),
    plan(entry){
     const c=owner.calendar;
     const date=(entry.planDate&&(!c||entry.scheduleRevision>c.scheduleRevision)?entry.planDate:
      c?.reviews.find(r=>r.chapterId===entry.id)?.date||entry.planDate)||'';
     const assigned=!!c&&!!date&&Array.from(document.querySelectorAll('.gl-calendar-post')).some(({dataset:d})=>
      d.glClass===owner.className&&d.glDate===date&&Number(d.glPublishAt??opening(date))<=serverTime(c));
     return {date,assigned};
    },
    // 僅新版服務核准的複習章節可提前作答。模擬試題仍依本班貼文及開放時刻。
    visible:entry=>{
     if(!current())return false;
     if(entry.progress||entry.receipt)return true;
     if(entry.kind==='review'&&entry.planDate)return true;
     const calendar=owner.calendar;
     if(!calendar)return false;
     const now=serverTime(calendar);
     return Array.from(document.querySelectorAll('.gl-calendar-post')).some(({dataset:d})=>
      d.glClass===owner.className&&Number(d.glPublishAt??opening(d.glDate))<=now&&
      (entry.kind==='mock'?mockPostIsOpen(d.glDate,calendar.mockOpensAt,now):
       calendar.reviews.some(r=>r.chapterId===entry.id&&r.date===d.glDate)));
    },
    open(item,button){
     if(!this.visible(item))return false;
     return open(item.id,button,item.progress||item.receipt?'result':'answer');
    }
   });
  }
  const target=new URLSearchParams(location.search).get('giftedLibrary');
  if(target==='mock'||/^grb-chapter-\d{2}$/.test(target||'')){
   if(session.useCalendar)session.requestedTarget=target;
   else open(target);
  }
 }
 function buttons(post,className,preview=false,studentName){
  if(!policy.classIds.includes(className))return '';
  const date=String(post?.date||'').replace(/\//g,'-').split(' ')[0].split('-').map((p,i)=>i?p.padStart(2,'0'):p).join('-');
  const publishAt=postPublicationTime(date,post?.reserveTime);
  if(!preview && (studentName || session?.useCalendar)){
   return '<div class="gl-calendar-post" data-gl-class="'+esc(className)+'" data-gl-date="'+esc(date)+'" data-gl-publish-at="'+publishAt+'"></div>';
  }
  const row=policy.reviews.find(r=>r.dates[className.includes('週六')?'sat':'sun']===date);
  const mockRelease=policy.mockOpensAtByClass?.[className] ?? policy.mockOpensAt;
  if(!preview && !(publishAt<=Date.now()))return '';
  const items=(row && (preview || opening(date)<=Date.now())?link(row.chapterId,'複習題本',preview):'')+
   (mockPostIsOpen(date,mockRelease,preview?Infinity:Date.now())?link('mock','模擬試題',preview):'');
  return items?'<div class="gl-entry-buttons">'+items+'</div>':'';
 }
 function link(id,label,preview=false){
  const url=new URL(location.href);url.search='';url.hash='';url.searchParams.set('giftedLibrary',id);
  return preview?'<button type="button" disabled>'+label+'</button>':'<a href="'+esc(url.href)+'" data-gifted-library="'+esc(id)+'">'+label+'</a>';
 }
 // 同一登入共用一次課表查詢，切回前景時依時間更新。
 function serverTime(c){return c.serverNow+(performance.now()-c.received);}
 function opening(date){return Date.parse(date+'T00:00:00+08:00');}
 // 聯絡簿的日期只有年月日；開放日當篇還要等到該班的開放時刻。
 function mockPostIsOpen(postDate,release,now){
  const postDay=opening(postDate),start=Date.parse(release);
  return now>=start && now>=postDay && start<postDay+86400000;
 }
 function postPublicationTime(date,reservation){
  const start=opening(date);
  if(!reservation)return start;
  const raw=String(reservation).trim();
  const local=/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(raw);
  const time=local ? Date.parse(local[1]+'-'+local[2].padStart(2,'0')+'-'+local[3].padStart(2,'0')+'T'+(local[4]||'00').padStart(2,'0')+':'+(local[5]||'00')+':'+(local[6]||'00')+'+08:00') :
   (/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(raw)?Date.parse(raw):NaN);
  return Math.max(start,time);
 }
 function refreshPostSlots(){
  const slots=Array.from(document.querySelectorAll('.gl-calendar-post'));
  const c=session?.calendar,valid=c && session.auth.currentUser?.uid===session.uid;
  const now=valid?serverTime(c):0;
  let canOpenRequested=false;
  let next=Infinity;
  for(const slot of slots){
   const date=slot.dataset.glDate;
   const publishAt=Number(slot.dataset.glPublishAt ?? opening(date));
   if(valid && slot.dataset.glClass===session.className && publishAt>now)next=Math.min(next,publishAt);
   if(!valid || slot.dataset.glClass!==session.className || !(publishAt<=now)){slot.replaceChildren();continue;}
   // 題本依老師的每週課表，只配對本班同一天已發布的聯絡簿。
   const rows=c.reviews.filter(row=>row.date===date);
   const items=rows.map(row=>link(row.chapterId,rows.length===1?'複習題本':'複習題本｜'+row.label));
   const mockOpen=mockPostIsOpen(date,c.mockOpensAt,now);
   if(mockOpen)items.push(link('mock','模擬試題'));
   if(rows.some(row=>row.chapterId===session.requestedTarget) || (mockOpen && session.requestedTarget==='mock'))canOpenRequested=true;
   const html=items.length?'<div class="gl-entry-buttons">'+items.join('')+'</div>':'';
   if(slot.innerHTML!==html)slot.innerHTML=html;
  }
  if(valid){
   refreshTopEntry(c,now,!!session.requestedTarget && !canOpenRequested);
   root.GiftedRecentScores?.syncCalendar();
   const own=session;
   clearTimeout(boundaryTimer);
   const boundary=Math.min(...[next,Date.parse(c.mockOpensAt),c.earlyAccess?.expiresAt].filter(t=>Number.isFinite(t)&&t>now));
   if(Number.isFinite(boundary))boundaryTimer=setTimeout(()=>{if(session===own)refreshPostSlots();},Math.min(boundary-now+50,2147483647));
   if(canOpenRequested){
    const target=own.requestedTarget;own.requestedTarget=null;open(target);
   }
  }
 }
 function refreshTopEntry(calendar,now,waitingForPost){
  const entry=pilotRoot(),early=calendar.earlyAccess;
  if(!entry)return;
  let html=waitingForPost?'<span role="status">目前可見的聯絡簿還沒有這份教材，請查看老師本週指派的作業。</span>':'';
  if(early && now<early.expiresAt){
   const review=calendar.reviews.find(r=>r.chapterId===early.reviewId);
   html='<strong>測試學生專用</strong><div class="gl-entry-buttons">'+
    (review?link(review.chapterId,'複習題本｜'+review.label):'')+(early.mock?link('mock','模擬試題｜16 回'):'')+'</div>';
  }
  if(entry.innerHTML!==html)entry.innerHTML=html;
  entry.hidden=!html;
 }
 async function fetchCalendar(own){
  if(own.loading || session!==own)return;
  own.loading=true;
  const valid=()=>session===own && own.auth.currentUser?.uid===own.uid;
  try{
   const c=await request(own,{action:'entryCalendar'},valid);
   if(!valid()||c.classId!==own.className||!Array.isArray(c.reviews)||!Number.isFinite(c.serverNow))return;
   own.calendar={...c,received:performance.now()};
   refreshPostSlots();
  }catch(error){
   if(!valid())return;
   own.calendar=null;clearTimeout(boundaryTimer);refreshPostSlots();clearPilot();
   const entry=pilotRoot();
   if(entry && error.message!=='CLASS_NOT_AUTHORIZED'){
    entry.innerHTML='<span role="status">題本課表暫時無法載入。</span> <button type="button">重試載入課表</button>';
    entry.hidden=false;
    entry.querySelector('button').onclick=event=>{event.currentTarget.disabled=true;fetchCalendar(own);};
   }
  }finally{own.loading=false;}
 }
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden && session?.useCalendar && (!session.calendar || performance.now()-session.calendar.received>60000))fetchCalendar(session);
 });
 async function request(own,body,valid){
  if(!valid())throw Error('LOGIN_REQUIRED');
  const token=await own.auth.currentUser.getIdToken();
  if(!valid())throw Error('LOGIN_REQUIRED');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
  try{
   const response=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:controller.signal});
   const result=await response.json();
   if(!valid())throw Error('LOGIN_REQUIRED');
   if(!response.ok)throw Error(result.error||'RETRY_OR_CHECK_RECEIPT');
   return result;
  }finally{clearTimeout(timer);}
 }
 function open(target,trigger,scoreView=null){const saved=session;if(!saved||saved.auth.currentUser?.uid!==saved.uid)return false;
  saved.requestedTarget=null;close();session=saved;opener=trigger||document.activeElement;scrollY=root.scrollY||0;document.body.style.setProperty('--gl-scroll',-scrollY+'px');document.documentElement.classList.add('gl-open');
  const isMock=target==='mock'||target.startsWith('grb-mock-');
  overlay=document.createElement('section');overlay.className='gl-overlay';overlay.setAttribute('aria-label',isMock?'模擬試題':'複習題本');
  const back=document.createElement('button');back.type='button';back.textContent=scoreView?'‹ 返回近期成績':'返回聯絡簿';back.onclick=async()=>{
   const current=frame,page=current?.contentWindow?.GiftedDraftPage;
   if(back.disabled)return;
   back.disabled=true;
   try{
    if(page){
     const saved=await page.beforeLeave();
     if(frame!==current||saved==='busy')return;
     if(!saved&&!await root.swalConfirm(scoreView?'返回近期成績':'返回聯絡簿','雲端還沒確認最新答案。現在離開，換裝置可能看不到最新進度。仍要離開嗎？'))return;
    }else if(current?.contentWindow?.GiftedLibraryPage?.dirty()&&!await root.swalConfirm('離開作答頁','尚未儲存到雲端，仍要離開嗎？'))return;
    if(frame===current)close(false);
   }finally{back.disabled=false;}
  };
  frame=document.createElement('iframe');frame.title=isMock?'模擬試題':'複習題本';const url=new URL('gifted-library/index.html',location.href);url.searchParams.set('target',target);if(scoreView)url.searchParams.set('via','recent');
  if(scoreView==='answer')url.searchParams.set('intent','answer');
  url.searchParams.set('v','20261226-cloud-draft');overlay.append(back,frame);document.body.append(overlay);
  if(saved.useCalendar)watchFrame(frame,url);
  frame.src=url.href;back.focus();unsubscribe=saved.auth.onAuthStateChanged(u=>{if(u?.uid!==saved.uid)close(true);});return true;
 }
 function watchFrame(element,url){
  const notice=document.createElement('div'),message=document.createElement('span'),retry=document.createElement('button');
  notice.className='gl-frame-notice';notice.hidden=true;notice.setAttribute('role','status');
  message.textContent='作答頁暫時無法載入。';retry.type='button';retry.textContent='重試';
  notice.append(message,retry);element.before(notice);frameStatus=notice;
  const failed=()=>{if(frame===element && frameStatus===notice)notice.hidden=false;};
  const arm=()=>{clearTimeout(frameTimer);notice.hidden=true;frameTimer=setTimeout(failed,12000);};
  let attempts=0;
  retry.onclick=()=>{arm();url.searchParams.set('retry',String(++attempts));element.src=url.href;};
  element.onerror=failed;arm();
 }
 function pageReady(caller){
  if(!frameStatus || frame?.contentWindow!==caller)return;
  clearTimeout(frameTimer);frame.onerror=null;frameStatus.remove();frameStatus=null;
 }
 function submissionNotice(label,chapterId,ticket){
  const round=/^grb-mock-(\d+)$/.exec(chapterId);
  const book=round?'模擬試題':'複習題本';
  const title=round?'第 '+Number(round[1])+' 回':String(label).replace(/^(第[^章]+章)\s*[-－]\s*/, '$1 ');
  const time=new Date(ticket.submittedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
  const message=!ticket.backedUp?'已收到答卷，備份待確認。請稍後重開題本，不用重寫。':
   !ticket.scoreSaved?'已備份，成績還沒登記。請稍後重開題本，不用重寫。':'系統已保存您的作答紀錄。';
  const html='<div class="gl-subject">'+book+'｜'+esc(title)+'</div>'+
   '<div class="gl-slip"><div>交卷時間 <time>'+esc(time)+'</time></div>'+
   '<div>交卷編號<code>'+esc(ticket.code)+'</code></div></div>'+
   '<p class="gl-saved">'+message+'</p>';
  return root.swalAlert('作業已成功送出！','','success','查看成績與解答',{
   html,iconHtml:'<svg width="38" height="38" viewBox="0 0 40 40" aria-hidden="true"><path d="M8 20l8 8 16-17" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
   customClass:{popup:'gl-submission',container:'gl-submission-layer'},confirmButtonColor:'#19634f',
   allowOutsideClick:false,allowEscapeKey:false,returnFocus:false,heightAuto:false
  });
 }
 function getTransport(caller){if(!frame||frame.contentWindow!==caller||!session)throw Error('LOGIN_REQUIRED');const own=session,epoch=generation;
  function valid(){if(epoch!==generation||session!==own||own.auth.currentUser?.uid!==own.uid)throw Error('LOGIN_REQUIRED');}
  return {sessionUid:own.uid,studentName:own.name,readOnly:own.readOnly,get retryInitialLoad(){return own.useCalendar;},
   async request(body){
    if(own.readOnly&&['draft','submit','reviewFill'].includes(body.action))throw Error('TEACHER_VIEW_READ_ONLY');
    const result=await request(own,body,()=>epoch===generation&&session===own&&own.auth.currentUser?.uid===own.uid);
    if((body.action==='draft'||body.action==='task')&&result.status==='draft'&&
       (body.action==='draft'||result.chapterId===body.chapterId)&&typeof result.hasDraft==='boolean'){
     root.GiftedRecentScores?.updateDraft(body.chapterId,result.hasDraft);
    }
    if(body.action==='submit'&&result.status==='submitted')root.GiftedRecentScores?.refresh();
    if((body.action==='task'&&result.status==='submitted')||body.action==='reviewFill'){
     root.GiftedRecentScores?.updateScore(body.chapterId,result.result||result.score);
    }
    return result;
   },
   async requestTeacherReview({chapterId,revision,questionId,slot,message,kind}){
    valid();
    if(own.readOnly||frame?.contentWindow!==caller)throw Error('TEACHER_VIEW_READ_ONLY');
    const paperCorrection=kind==='paperCorrection';
    const mockCorrection=paperCorrection && /^grb-mock-\d{1,2}$/.test(chapterId);
    const openedDate=opener?.closest?.('.gl-calendar-post')?.dataset.glDate;
    let targetDate;
    if(own.calendar){
     const now=serverTime(own.calendar);
     if(mockCorrection){
      const posts=Array.from(document.querySelectorAll('.gl-calendar-post')).filter(({dataset})=>
       dataset.glClass===own.className && Number(dataset.glPublishAt)<=now &&
       mockPostIsOpen(dataset.glDate,own.calendar.mockOpensAt,now));
      targetDate=posts.find(post=>post.dataset.glDate===openedDate)?.dataset.glDate||posts[0]?.dataset.glDate;
     }else{
      const dates=own.calendar.reviews.filter(r=>r.chapterId===chapterId && opening(r.date)<=now&&
       Array.from(document.querySelectorAll('.gl-calendar-post')).some(({dataset:d})=>
        d.glClass===own.className&&d.glDate===r.date&&Number(d.glPublishAt??opening(r.date))<=now));
      if(!dates.length&&own.calendar.reviews.some(r=>r.chapterId===chapterId))throw Error('這章還沒派發，請等當週聯絡簿發布後再申請。');
      targetDate=(dates.find(r=>r.date===openedDate)||dates.at(-1))?.date;
     }
    }
    if(!targetDate)throw Error('聯絡簿日期暫時無法確認，請從聯絡簿重新開啟。');
    const marker='['+(paperCorrection?'book-copy':'book-review')+':'+chapterId+':'+revision+':'+questionId+':'+slot+']';
    if(!Number.isSafeInteger(slot)||slot<0||String(message).split('\n')[1]!==marker)throw Error('無法確認這一格，請重新開啟題本再申請。');
    if(own.studentPreview && !await root.confirmStudentPreviewAction(paperCorrection?'送出誤填更正申請':'送出填充題老師覆判申請'))return false;
    const identity=[own.className,own.name,chapterId,revision,questionId,slot];
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(identity)));
    const clientRequestId=(paperCorrection?'book_copy_':'book_review_')+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    valid();
    await new Promise((resolve,reject)=>root.sendFeedback('',targetDate.replaceAll('-','/'),'學生留言',message,resolve,
     ()=>reject(Error('送出結果待確認，請用原理由重試。')),true,{sourceClassName:own.className,clientRequestId}));
    return true;
   },
   showSubmissionNotice(label,chapterId,ticket){
    valid();
    if(frame?.contentWindow===caller&&ticket?.code&&Number.isFinite(ticket.submittedAt)){
     return submissionNotice(label,chapterId,ticket);
    }
   },
   async confirmReload(){valid();return root.swalConfirm('重新載入雲端答案？','這台裝置尚未同步的答案將由雲端版本取代。');},
   async confirmWrite(action){valid();if(!own.studentPreview)return true;const ok=await root.confirmStudentPreviewAction(action==='autoDraft'?'啟用本次作答的草稿自動儲存（每次修改都會寫入雲端，不會交卷）':action==='draft'?'儲存題本草稿':'提交題本答案並登記成績');valid();return ok;}
  };
 }
 document.addEventListener('click',event=>{if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;const a=event.target.closest?.('a[data-gifted-library]');if(a&&open(a.dataset.giftedLibrary,a))event.preventDefault();});
 root.GiftedLibraryEbook={ready,close,buttons,getTransport,pageReady,refreshPostSlots};
})(window);

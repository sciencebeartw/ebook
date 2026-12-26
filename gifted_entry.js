/* 沿用聯絡簿登入。預設關閉；不儲存／轉送登入 token 至 URL、iframe 或 localStorage。 */
(function(root){'use strict';
 let frame,overlay,owner,lastOwner,auth,unsubscribe,studentSession,activeAssignment,pageState,studentName='',generation=0;
 let recentFirstImage;
 const config=root.GIFTED_HOMEWORK_RELEASE,query=new URLSearchParams(location.search);
 function erase(uid){if(!uid)return;const prefix='gifted-answer-outbox-v1:'+encodeURIComponent(uid)+'|',correctionPrefix='gifted-correction-request:'+uid+':';try{for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key?.startsWith(prefix)||key?.startsWith(correctionPrefix))localStorage.removeItem(key);}}catch{}}
 function lockPage(opener){
  pageState={x:root.scrollX||0,y:root.scrollY||0,focus:opener||document.activeElement};
  document.body.style.setProperty('--gifted-entry-page-top',-pageState.y+'px');
  document.documentElement.classList.add('gifted-entry-open');document.body.classList.add('gifted-entry-open');
 }
 function unlockPage(){
  if(!pageState)return;
  const saved=pageState;pageState=null;
  document.body.classList.remove('gifted-entry-open');document.body.style.removeProperty('--gifted-entry-page-top');
  root.scrollTo(saved.x,saved.y);
  document.documentElement.classList.remove('gifted-entry-open');
  if(saved.focus?.isConnected)saved.focus.focus({preventScroll:true});
 }
 function close(clear=false){generation++;if(clear){recentFirstImage=null;erase(owner||lastOwner);lastOwner=null;studentSession=null;root.GiftedHomeworkStatus?.clear();}frame?.remove();overlay?.remove();frame=overlay=null;activeAssignment=null;unsubscribe?.();unsubscribe=null;owner=null;auth=null;unlockPage();}
 function assignmentFromHref(href){
  try{
   const here=new URL(location.href),url=new URL(href,here),path=p=>p.replace(/\/index\.html$/,'/').replace(/\/$/,'');
   const ownPage=url.origin===here.origin&&path(url.pathname)===path(here.pathname);
   const publicPage=['https://www.sciencebear.com.tw','https://sciencebear.com.tw','https://sciencebeartw.github.io'].includes(url.origin)&&path(url.pathname)==='/ebook';
   const planId=url.searchParams.get('gifted'),segmentId=url.searchParams.get('segment')||'week-1';
   if((!ownPage&&!publicPage)||url.username||url.password||!/^hw_[a-f0-9]{64}$/.test(planId||'')||!/^week-[1-9]\d*$/.test(segmentId))return null;
   return {planId,segmentId};
  }catch{return null;}
 }
 function ready(context){
  if(config?.enabled!==true)return;
  const user=context.auth?.currentUser;
  const teacherView=context.teacherView===true&&['god_session','student_preview'].includes(context.mode);
  if(!user||context.preview||(!teacherView&&(context.result?.isAdmin||['admin_view','god_session','student_preview','dashboard_draft_preview'].includes(context.mode)))){close(true);return;}
  studentSession={auth:context.auth,uid:user.uid,readOnly:teacherView&&context.mode==='god_session',studentPreview:teacherView&&context.mode==='student_preview',studentName:String(context.result.studentName||'')};
  root.GiftedHomeworkStatus?.activate(JSON.stringify([user.uid,context.mode,context.result.className,context.result.foundUserKey,context.result.studentName]));
  root.refreshNativeHomeworkDisplays?.();
  if(query.get('gifted')){const assignment=assignmentFromHref(location.href);if(assignment)openAssignment(assignment);}
 }
 function openAssignment(assignment,opener){
  const session=studentSession,user=session?.auth.currentUser;
  if(!session||!user||user.uid!==session.uid)return false;
  const endpoint=new URL(config.studentApi);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error('作業服務網址尚未核定');
  if(owner===user.uid&&frame&&activeAssignment?.planId===assignment.planId&&activeAssignment?.segmentId===assignment.segmentId)return true;
  close(!!lastOwner&&lastOwner!==user.uid);studentSession=session;owner=lastOwner=user.uid;auth=session.auth;studentName=session.studentName;activeAssignment=assignment;
  overlay=document.createElement('section');overlay.className='gifted-entry';overlay.setAttribute('aria-label','資優自然課本作業');
  const back=document.createElement('button');back.type='button';back.textContent='返回聯絡簿';
  back.onclick=async()=>{
   const current=frame,page=current?.contentWindow?.GiftedDraftPage;
   if(back.disabled)return;
   back.disabled=true;
   try{
    if(page){
     const saved=await page.beforeLeave();
     if(frame!==current||saved==='busy')return;
     if(!saved&&!await root.swalConfirm('返回聯絡簿','雲端還沒確認最新答案。現在離開，換裝置可能看不到最新進度。仍要離開嗎？'))return;
    }else if(current?.contentWindow?.GiftedLibraryPage?.dirty()&&!await root.swalConfirm('離開作答頁','尚未儲存到雲端，仍要離開嗎？'))return;
    if(frame===current)close(false);
   }finally{back.disabled=false;}
  };
  frame=document.createElement('iframe');frame.title='資優自然課本作業';
  const url=new URL('gifted/index.html',location.href);url.searchParams.set('v','20261226-cloud-draft');url.searchParams.set('plan',assignment.planId);url.searchParams.set('segment',assignment.segmentId);
  overlay.append(back,frame);lockPage(opener);document.body.append(overlay);frame.src=url.href;back.focus({preventScroll:true});
  unsubscribe=auth.onAuthStateChanged(next=>{if(next?.uid!==owner)close(true);});
  return true;
 }
 // 不記住裝置時，登入僅存在此頁；原生作業在同頁開啟，避免新分頁要求重登。
 document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest?.('a[href]');if(!link||link.hasAttribute('download'))return;
  const assignment=assignmentFromHref(link.href);
  if(assignment&&openAssignment(assignment,link))event.preventDefault();
 });
 function getTransport(caller){
  if(!frame||frame.contentWindow!==caller||!owner||auth.currentUser?.uid!==owner)throw Error('LOGIN_REQUIRED');
  const uid=owner,epoch=generation,endpoint=config.studentApi;
  function valid(){if(epoch!==generation||owner!==uid||auth?.currentUser?.uid!==uid)throw Error('LOGIN_REQUIRED');}
  const preview=studentSession.studentPreview;
  return Object.freeze({sessionUid:uid,studentName,readOnly:studentSession.readOnly,studentPreview:preview,
   activity(){valid();root.markEbookGodSessionActivity?.();},
   async confirmWrite(action){valid();if(!preview)return true;const ok=await root.confirmStudentPreviewAction(action==='autoDraft'?'啟用本次作答的草稿自動儲存（每次修改都會寫入雲端，不會交卷）':action==='requestCorrection'?'送出正式答案更正申請':action==='draft'?'儲存作業草稿':'提交本週作業並登記正式成績');valid();return ok;},
   async request(body){
    if(body.action!=='task'||body.deferMedia!==true)return send(body);
    const session=studentSession;
    const recent=recentFirstImage?.session===session&&recentFirstImage.planId===body.planId&&
     recentFirstImage.segmentId===body.segmentId&&recentFirstImage.until>Date.now()?recentFirstImage:null;
    let task;
    const inline=!recent&&typeof Response.prototype.formData==='function';
    try{task=await send(inline?{...body,inlineFirstImage:true}:body);}
    catch(error){
     if(!inline||!['SERVER_OWNED_FIELD','FIRST_IMAGE_RESPONSE_UNAVAILABLE'].includes(error.message))throw error;
     task=await send(body);
    }
    const {firstImage,...content}=task;
    const question=content.questions?.[0];
    const image=question&&[...(question.media||[]),...(question.options||[]).flatMap(o=>o.media||[])][0];
    if(!image?.deferred)return content;
    const candidate=firstImage||recent;
    if(!candidate||candidate.revision!==content.scopeRevision||candidate.questionId!==question.id||
     candidate.sha256!==image.sha256)return content;
    if(firstImage)recentFirstImage={...candidate,session,planId:content.planId,segmentId:content.segmentId,until:Date.now()+600000};
    let url;
    return {...content,firstImage:{questionId:question.id,sha256:image.sha256,load:async()=>{
     valid();
     return url??=caller.URL.createObjectURL(candidate.blob);
    }}};
   }
  });
  async function send(body){
   if(studentSession?.readOnly&&!['task','receipt','result','summary','refreshMedia'].includes(body.action))throw Error('TEACHER_VIEW_READ_ONLY');
   valid();const token=await auth.currentUser.getIdToken();valid();
   // 部分 iPad Safari 沒有 AbortSignal.timeout；保留原本 30 秒逾時。
   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),30000);
   try{
    const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body),signal:controller.signal});
    const multipart=body.inlineFirstImage&&response.ok&&response.headers.get('Content-Type')?.startsWith('multipart/form-data;');
    let value;
    if(multipart){
     try{
      const form=await response.formData();
      const task=JSON.parse(form.get('task'));
      const blob=form.get('firstImage');
      const firstImage=blob?.type==='image/png'&&blob.size>0&&blob.size<=256*1024
       ? {...task.firstImage,revision:task.scopeRevision,blob} : null;
      value={...task,firstImage};
     }catch{throw Error('FIRST_IMAGE_RESPONSE_UNAVAILABLE');}
    }else value=await response.json();
    valid();
    if(!response.ok)throw Error(value.error||'連線失敗');
    if(activeAssignment&&body.planId===activeAssignment.planId&&body.segmentId===activeAssignment.segmentId){
     const receipt=body.action==='task'?value.submission:value;
     if(['submit','receipt','task'].includes(body.action)&&receipt?.status==='submitted'){
      root.GiftedHomeworkStatus?.submitted(activeAssignment,receipt);
     }
    }
    return value;
   }finally{clearTimeout(timeout);}
  }
 }
 async function readSummary(assignment){
  const session=studentSession;
  function valid(){if(!session||studentSession!==session||session.auth.currentUser?.uid!==session.uid)throw Error('LOGIN_REQUIRED');}
  valid();const token=await session.auth.currentUser.getIdToken();valid();
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{const response=await fetch(config.studentApi,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action:'summary',planId:assignment.planId,segmentId:assignment.segmentId}),signal:controller.signal});
   const value=await response.json();valid();if(!response.ok)throw Error(value.error||'連線失敗');return value;
  }finally{clearTimeout(timer);}
 }
 root.GiftedEbook={ready,close,getTransport,readSummary,assignmentFromHref};
})(window);

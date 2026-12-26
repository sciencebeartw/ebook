// 每份作答只允許一個草稿請求在途。送出按鈕和重試交卷完全獨立。
(function(root){
 'use strict';
 function create({save,allow=async()=>true,report,online=()=>navigator.onLine!==false,
                  now=Date.now,later=setTimeout,cancel=clearTimeout}){
  let dirty=false,running=null,timer=null,disposed=false,blocked=false,granted=false;
  let edit=0,last=-Infinity,failures=0,retryAt=0;
  const notify=(state,e)=>{if(!disposed)report(state,e);};
  function clear(){if(timer!==null)cancel(timer);timer=null;}
  function schedule(delay=600){
   if(disposed||blocked||running||timer!==null||!dirty)return;
   if(!online()){notify('offline');return;}
   // 不重設首鍵計時。連續修改時保留 API 查卷及重試額度。
   timer=later(()=>{timer=null;drain(false);},Math.max(delay,last+1200-now(),retryAt-now()));
  }
  async function send(){
   try{
    if(!granted){
     granted=await allow();
     if(!granted){blocked=true;notify('paused');return false;}
    }
    if(disposed)return false;
    const version=edit;last=now();notify('saving');
    const more=await save();
    if(disposed)return false;
    failures=retryAt=0;
    dirty=more===true||edit!==version;
    notify(dirty?'waiting':'saved');
    return true;
   }catch(e){
    if(disposed)return false;
    const retryable=['TypeError','NetworkError','TimeoutError','AbortError'].includes(e.name)||
     ['RETRY_OR_CHECK_RECEIPT','TRY_LATER','NETWORK_UNAVAILABLE','CLIENT_BUSY','連線失敗'].includes(e.message)||
     e.code==='auth/network-request-failed';
    blocked=!retryable;
    retryAt=now()+Math.min(60000,2000*2**Math.min(failures++,5));
    notify(blocked?'error':online()?'retry':'offline',e);
    return false;
   }
  }
  async function drain(all){
   clear();
   while(dirty&&!disposed&&!blocked){
    if(!running){
     if(!online()){notify('offline');return false;}
     running=send().finally(()=>{running=null;schedule(0);});
    }
    if(!await running)return false;
    if(!all)break;
    clear();
   }
   return !dirty&&!disposed;
  }
  return {
   changed(){if(disposed)return;edit++;dirty=true;if(!blocked&&!failures)notify(online()?'waiting':'offline');schedule();},
   flush(){return drain(true);},
   retry(){blocked=false;retryAt=0;return drain(true);},
   resume(){if(!blocked&&dirty){clear();schedule(0);}},
   pending:()=>dirty||!!running,
   dispose(){disposed=true;clear();}
  };
 }
 function status(state,reason){
  const node=document.getElementById('draftSync');
  const messages={waiting:'等待儲存到雲端…',saving:'正在儲存到雲端…',saved:'已自動儲存到雲端',offline:'目前離線，連線後會自動儲存',
   retry:'尚未存到雲端，將自動重試',paused:'尚未啟用自動儲存，請按「儲存草稿」',error:'草稿尚未同步，請按「儲存草稿」重試'};
  node.hidden=!state;node.dataset.state=state||'';
  node.textContent=reason||messages[state]||'';
 }
 function connect(getSync){
  const resume=()=>getSync()?.resume();
  const flush=()=>getSync()?.flush();
  window.addEventListener('online',resume);
  window.addEventListener('pageshow',resume);
  window.addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>document.hidden?flush():resume());
 }
 const api={create,status,connect};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.GiftedDraftSync=api;
})(globalThis);

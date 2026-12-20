(function(root){
 'use strict';
 const valid=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
 const time=ms=>Number.isSafeInteger(ms)&&ms>0&&ms<4102444800000?new Date(ms+28800000).toISOString().slice(0,19).replace(/-/g,'/').replace('T',' '):'';
 const signed=n=>(n>0?'+':'')+n+' 棒';
 const transfer=x=>x.kind==='entry'&&!x.applicationId&&!x.withdrawal&&!x.reversalOf&&valid(x.id)&&
  ((x.reason==='補登棒卡：存入'&&x.delta>0)||(x.reason==='補登棒卡：提領'&&x.delta<0));
 function merge(items,links,legacy=[]){
  const rows=new Map(),seen=new Set(),reversed=new Map(links),events=new Map();
  for(const x of items){
   if(!x.id||!Number.isSafeInteger(x.delta)||typeof x.reason!=='string')throw Error('帳本明細不完整');
   const app=x.kind==='application',id=app?x.id:x.applicationId&&!x.withdrawal?x.applicationId:x.id;
   seen.add(x.sourceFeedbackKey||'fw_s_'+id);
   if(!app)events.set(x.id,x);
   if(x.reversalOf)reversed.set(x.reversalOf,x.id);
   if(x.withdrawal)reversed.set(x.applicationId,x.id);
   const old=rows.get(id)||{};
   rows.set(id,app?{...old,app:x}:{...old,entry:x});
  }
  // 已在聯絡簿載入的早期申請若未匯入帳本，保留原狀態。以永久留言鍵排除重複。
  for(const h of legacy){
   if(h.type!=='棒卡申請'||!h.fbKey||seen.has(h.fbKey)||h.fastWriteSticker||rows.has(h.fbKey))continue;
   let a;try{a=JSON.parse(h.content);}catch(_){continue;}
   if(!a||!Number.isSafeInteger(Number(a.count))||!a.reason)continue;
   const status=String(a.status||'待審核');
   rows.set(h.fbKey,{app:{id:h.fbKey,reason:String(a.reason),delta:Number(a.count),date:h.targetDate,
    legacyTime:h.time,status:status==='通過'?'approved':status.startsWith('退回')?'rejected':'pending',reviewReason:status.replace(/^退回[：:]?/,'')},legacy:true});
  }
  const list=[];
  for(const [id,{app,entry,legacy}] of rows){
   const x=entry||app,cancelled=x.withdrawn||app?.status==='withdrawn'||reversed.has(id);
   const correction=!!(entry?.reversalOf||entry?.withdrawal);
   const request=!correction&&!!(app||entry?.applicationId);
   const status=cancelled?'已撤銷':correction?'老師更正':app?.status==='rejected'?'退回':app?.status==='pending'?'待審核':request?'通過':'已入帳';
   const at=entry?.at||app?.reviewedAt||app?.submittedAt||0,other=events.get(reversed.get(id));
   const stamp=time(at)||app?.legacyTime||x.date;
   const details=[stamp];
   if(request&&app?.submittedAt&&app.reviewedAt)details.push('申請 '+time(app.submittedAt));
   if(x.date)details.push('紀錄日 '+String(x.date).replace(/-/g,'/'));
   if(correction&&x.originalAt)details.push('原交易 '+time(x.originalAt));
   if(cancelled&&other)details.push('更正 '+time(other.at));
   if(app?.status==='rejected'&&app.reviewReason)details.push('退回原因 '+app.reviewReason);
   if(Number.isSafeInteger(x.before)&&Number.isSafeInteger(x.after))details.push('餘額 '+x.before+' → '+x.after+' 棒');
   list.push({id,at,stamp,rev:entry?.revision||0,delta:x.delta,reason:x.reason,status,details,
    category:correction||transfer(x)?'transfers':request?'reviews':'other',
    undo:!legacy&&!cancelled&&transfer(x),posted:!!entry||app?.status==='approved'});
  }
  return list.sort((a,b)=>b.at-a.at||b.rev-a.rev||String(b.stamp).localeCompare(String(a.stamp)));
 }
 function el(tag,text,cls){
  const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className='sb-ledger-'+cls;
  if(tag==='button')n.type='button';return n;
 }
 async function open({label,load,live,modal,admin=false,legacy=[]}){
  let chosen=null,balance,revision,links=[],items=[],page=null,closed=false,loading=false,timer;
  const host=el('div',null,'host'),title=el('div',label,'title'),total=el('strong','正在讀取…','total');
  const status=el('div','','status'),list=el('div',null,'list'),more=el('button','載入較早紀錄','more');
  const select=el('select');select.setAttribute('aria-label','篩選棒卡紀錄');
  for(const [value,name] of [['all','全部紀錄'],['transfers','存提與更正'],['reviews','申請與審核'],['other','其他調整']])select.add(new Option(name,value));
  if(admin)select.value='transfers';
  more.hidden=true;status.setAttribute('role','status');host.append(title,total,select,list,status,more);
  const active=()=>!closed&&host.isConnected&&live();
  function render(){
   list.replaceChildren();
   const all=merge(items,links,page?[]:legacy);
   for(const row of all){
    if(select.value!=='all'&&row.category!==select.value)continue;
    const card=el('article',null,'card'),top=el('div',null,'top');
    const amount=el('strong',(row.posted?'':'申請 ')+signed(row.delta),row.posted?(row.delta<0?'minus':'plus'):'muted');
    top.append(el('strong',row.reason),amount);card.append(top);
    const meta=el('div',null,'meta');meta.append(el('b',row.status),el('span',row.details[0]));card.append(meta);
    if(row.details.length>1)card.append(el('div',row.details.slice(1).join(' ｜ '),'detail'));
    if(admin&&row.undo){
     const button=el('button',row.delta>0?'撤銷這筆存入':'撤銷這筆提領','undo');
     button.onclick=()=>{if(!active()||loading||chosen)return;chosen={...row,balance,revision};root.Swal.close();};
     card.append(button);
    }
    list.append(card);
   }
   if(!list.childElementCount)list.append(el('p',page?'本批沒有符合的紀錄，可繼續載入。':'沒有符合的紀錄。'));
  }
  async function read(){
   if(loading||!active())return;
   loading=true;more.disabled=true;status.textContent='正在核對棒卡紀錄…';
   try{
    const result=await load(page);
    if(!active())return;
    if(!result||!Number.isSafeInteger(result.revision)||!Array.isArray(result.items)||page&&result.revision!==revision)throw Error();
    if(!page){
     if(!Number.isSafeInteger(result.balance)||!Array.isArray(result.links))throw Error();
     balance=result.balance;revision=result.revision;links=result.links;
     total.textContent='目前餘額 '+balance+' 棒';
    }
    items=items.concat(result.items);page=result.next;render();
    more.hidden=!page;status.textContent=page?'尚有較早的紀錄':'已顯示全部可查紀錄';
   }catch(e){
    if(!active())return;
    list.replaceChildren();select.disabled=true;more.hidden=true;total.textContent='無法核對';
    status.textContent='帳本可能有更新，請關閉後重新查詢。';
   }finally{loading=false;more.disabled=false;}
  }
  more.onclick=read;select.onchange=render;
  await modal({title:'棒卡明細',html:host,showCloseButton:true,confirmButtonText:'關閉',focusConfirm:false,
   didOpen(){timer=setInterval(()=>{if(!live()&&host.isConnected)root.Swal.close();},300);read();},
   willClose(){closed=true;clearInterval(timer);}});
  closed=true;clearInterval(timer);
  return live()?chosen:null;
 }
 root.StickerLedger={merge,open,time,signed};
 if(typeof module!=='undefined')module.exports=root.StickerLedger;
})(typeof window==='undefined'?globalThis:window);

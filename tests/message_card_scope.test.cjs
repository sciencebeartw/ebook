'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('index.html');
const between = (from, to) => {
    const start = html.indexOf(from), end = html.indexOf(to, start);
    assert.ok(start >= 0 && end > start); return html.slice(start, end);
};
const resolve = between('function productionEbookMessageStudentKey(', 'function mergeProductionMessageFeedback(');
function setupIdentity() {
    const scope = {
        gData: {
            className: '目前班', foundUserKey: 'current',
            studentKeysByClassKey: { 未核對班: ['current'] },
            messageStudentKeysByClass: { 舊班: ['former'], 雙身分班: ['one','two'] }
        },
        safeKey: s => s, BEAR_SUBJECT: '/science', productionMessageDate: s => s
    };
    vm.createContext(scope); vm.runInContext(resolve, scope); return scope;
}
test('留言只採用核對過的班與學生配對，保留目前班與確定的歷史身分', () => {
    const s = setupIdentity();
    const get = (className, key) => s.productionEbookMessageInput({className,storedStudentKey:key}).studentKey;
    assert.equal(get('目前班'), 'current');
    assert.equal(get('舊班'), 'former');
    assert.equal(get('雙身分班','two'), 'two');
    for (const input of [['雙身分班'],['未核對班'],['未核對班','current'],['舊班','current'],['目前班','former']]) {
        assert.throws(() => get(...input), /找不到這個班級的學生對應/);
    }
});
test('歷史班以簽回的換班配對與獲准的別名建表，不繼承成績班的推定', () => {
    const s = {
        currentClassKey:'甲班',studentKey:'a',promotionContext:{edges:[{fromClassKey:'舊班',sourceStudentKey:'b',toClassKey:'甲班',studentKey:'a'}]},
        chainResult:{},studentKeysByClassKey:{未核對班:['a']},
        EbookLifecycleApp:{getTrackedClassKeys:()=>['甲班','舊班','未核對班']},
        getEbookSessionAllowedClassKeySet:()=>({已准別名:true}),
        getHomeworkDoneRelatedClassKeyCandidates:c=>c==='甲班'?[c,'已准別名','未准別名']:[c],
        getStudentKeysForClass:(map,c,k)=>map[c]||[k]
    };
    vm.createContext(s); vm.runInContext(between('function addStudentKeyForClass(', 'async function loadStudentLifecycleIndexes('),s);
    vm.runInContext(between('var messageStudentKeysByClass = {};','trackedClassKeys = uniqueClassKeys(trackedClassKeys);'),s);
    assert.deepEqual(JSON.parse(JSON.stringify(s.messageStudentKeysByClass)),{甲班:['a'],舊班:['b'],已准別名:['a']});
});
class Element {
    constructor(){this.children=[];this.isConnected=true;}
    appendChild(el){this.children.push(el);el.parent=this;}
    replaceChildren(...els){this.children=els;els.forEach(el=>el.parent=this);}
    querySelector(sel){
        if(sel==='.feedback-section')return this;
        return this.children.find(n=>'.'+n.className===sel);
    }
    setAttribute(){} addEventListener(name,handler){this[name]=handler;}
    remove(){this.parent.children=this.parent.children.filter(el=>el!==this);}
}
test('目前班、缺對照班與伺服器拒絕的歷史卡同時可見，重繪不重試，按鈕只重查原堂', async () => {
    const s = setupIdentity(), events={}, cards=[], attempts=[], active=new Set();
    const makeCard = name => {
        const card=new Element();card.dataset={sourceClassKey:name,postDate:'2026/12/01'};cards.push(card);
        return card;
    };
    makeCard('目前班'); const former=makeCard('舊班'), unknown=makeCard('未核對班');
    s.gData.dailyPost=cards.map(c=>({sourceClassKey:c.dataset.sourceClassKey,sourceClassName:c.dataset.sourceClassKey,date:c.dataset.postDate}));
    let entries, allowFormer=false;
    const bridge={
        accepts:()=>true,clearRemote(){},checkReceipts:async()=>[],
        watchTarget:async(_mode,p)=>({id:p.className,clear(){},historyState(){return null;}})
    };
    Object.assign(s,{
        window:{addEventListener:(k,fn)=>events[k]=fn,ProductionFastWriteRealtime:{create:()=>({
            clear:()=>active.clear(),keepOnly:ids=>{for(const id of active)if(!ids.includes(id))active.delete(id);},
            open(id,handlers){if(active.has(id))return;attempts.push(id);
                if(id==='舊班'&&!allowFormer)handlers.onState('blocked',Error('internal'));
                else {active.add(id);handlers.onState('connected');}
            }
        })}},
        document:{hidden:false,addEventListener(){},getElementById(){return null;},createElement:()=>new Element(),querySelectorAll:()=>cards},
        ebookFirebaseApp:{auth:()=>({currentUser:{uid:'me'}})},db:{},getProductionMessageBridge:()=>bridge,
        isDashboardDraftPreviewMode:false,isAdminMode:false,
        buildFeedbackHistoryList:()=>[],renderDailyPosts(){},
        IntersectionObserver:class{constructor(fn){entries=fn;}disconnect(){}observe(){}}
    });
    vm.runInContext(read('fastwrite_ebook_realtime.js'),s);
    const view=async()=>{
        s.window.syncProductionVisibleMessageWatches();
        entries(cards.map(target=>({target,isIntersecting:true})));
        await new Promise(r=>setImmediate(r));
    };
    await view(); await view();
    assert.deepEqual(attempts,['目前班','舊班']);
    assert.match(unknown.querySelector('.fastwrite-watch-status').children[0].textContent,/身分待核對/);
    const retry=former.querySelector('.fastwrite-watch-status').children[1]; assert.match(retry.textContent,/重新讀取/);
    allowFormer=true;retry.click();await new Promise(r=>setImmediate(r));
    assert.deepEqual(attempts,['目前班','舊班','舊班']);assert.equal(active.has('目前班'),true);assert.equal(active.has('舊班'),true);
});

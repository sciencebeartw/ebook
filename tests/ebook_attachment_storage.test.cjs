'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {create,canonicalClass} = require('../ebook_attachment_storage');
const classes = {
    science: ['115國一自然超前班', '115國二自然超前班', '115小六資優自然週六上午班', '115小六資優自然週日下午班', '115小六資優自然週日晚上班'],
    math: ['115數學超前', '115資優數學']
};
function fixture() {
    const apps = [], calls = [], observers = [];
    const primaryAuth = {currentUser:{uid:'synthetic'},onAuthStateChanged:fn=>observers.push(fn)};
    let issue = data => ({uid:'synthetic',classKey:data.classKey,expiresAt:Date.now()+90000,customToken:'synthetic-only'});
    const primary = {name:'fixture',options:{projectId:'fixture'},auth:()=>primaryAuth,
        functions(region) {
            assert.equal(region,'asia-southeast1');
            return {httpsCallable(name) {
                assert.equal(name,'runEbookStudentAction');
                return async ({action,data}) => {
                    assert.equal(action,'authorizeEbookAttachmentUpload'); calls.push(data);
                    return {data:await issue(data)};
                };
            }};
        }};
    const firebase = {auth:{Auth:{Persistence:{NONE:'none'}}},
        initializeApp(options, name) {
            assert.equal(options.storageBucket,'sciencebear-admin-ebook-attachments-sg');
            const app = {name,deleted:false,
                auth:()=>({setPersistence:async p=>assert.equal(p,'none'),signInWithCustomToken:async t=>{
                    assert.equal(t,'synthetic-only');return {user:{uid:'synthetic'}};
                }}),
                storage:uri=>({ref:fullPath=>({fullPath,uri})}),
                delete:async()=>{app.deleted=true;}};
            apps.push(app);
            return app;
        }};
    const target = create(firebase,primary);
    const request = {uid:'synthetic',subject:'math',className:'115數學超前',scope:'homework',date:'2026/12/2'};
    return {apps,calls,changeUser(uid){primaryAuth.currentUser=uid?{uid}:null;observers.forEach(fn=>fn());},
        issue(fn){issue=fn;},get:(extra={})=>target.getRef({...request,...extra},{name:'練習.png'})};
}
for(const [subject,names] of Object.entries(classes)) for(const className of names){
    test(className+' 作業、留言、原串回覆與兩種老師留言的新物件',async()=>{
        const f=fixture();
        for(const scope of ['homework','student-feedback','student-feedback-thread','god-direct-message','god-reply']){
            const ref=await f.get({subject,className,scope});
            assert.equal(ref.uri,'gs://sciencebear-admin-ebook-attachments-sg');
            assert.deepEqual(ref.fullPath.split('/').slice(0,-1),['uploads','student','synthetic',subject,className,scope,'2026-12-02']);
            assert.match(ref.fullPath.split('/').at(-1),/^[a-f0-9]{32}\.png$/);
        }
        assert.equal(f.calls.length,1);
    });
}
test('其他班與不同科沿舊路徑，別名只對應本班',async()=>{
    const f=fixture();
    assert.equal(await f.get({subject:'science',className:'115國一生物'}),null);
    assert.equal(await f.get({subject:'science',className:'115數學超前'}),null);
    assert.equal(await f.get({className:'115國二數學超前班'}),null);
    assert.equal(f.calls.length,0);
    assert.equal(canonicalClass('math','115國一數學超前班'),'115數學超前');
});
test('合併並行授權，分開舊班對照，登出清除及拒絕延遲回來的授權',async()=>{
    const f=fixture();
    const [a,b]=await Promise.all([f.get(),f.get()]);
    assert.equal(f.apps.length,1);
    assert.notEqual(a.fullPath,b.fullPath);
    await f.get({sourceStudentKey:'synthetic-old'});
    assert.equal(f.calls.at(-1).sourceStudentKey,'synthetic-old');
    f.changeUser(null);
    assert.ok(f.apps.every(app=>app.deleted));
    await assert.rejects(f.get(),/登入已失效/);
    let resolve;
    f.changeUser('synthetic');
    f.issue(data=>new Promise(done=>{resolve=()=>done({uid:'synthetic',classKey:data.classKey,customToken:'expired',expiresAt:Date.now()+20000});}));
    const late=f.get();
    f.changeUser('other');
    resolve();
    await assert.rejects(late,/附件授權已失效/);
});
test('拒絕過期、錯班、錯人及無效日期，可於同一班重新授權',async()=>{
    const f=fixture();
    for(const opt of [{expiresAt:0},{uid:'other'},{classKey:'other'}]) {
        f.issue(({classKey})=>({customToken:'synthetic-only',expiresAt:Date.now()+90000,uid:'synthetic',classKey,...opt}));
        await assert.rejects(f.get(),/附件授權已失效/);
    }
    f.issue(({classKey})=>({uid:'synthetic',classKey,expiresAt:Date.now()+2500,customToken:'synthetic-only'}));
    await f.get(); await f.get();
    assert.equal(f.calls.length,5);
    await assert.rejects(f.get({date:'2026/2/30'}),/課次日期/);
    await assert.rejects(f.get({scope:'survey-private'}),/課次日期/);
    assert.equal(f.calls.length,5);
});
test('新照片以檔頭確認 HEIC 或實際已轉為 JPEG，舊連結無須改寫',async()=>{
    const {contentType}=require('../ebook_attachment_storage');
    const heic=new File(['\0\0\0\x18ftypheic\0\0\0\0mif1'],'test.jpg',{type:'image/jpeg'});
    assert.equal(await contentType(heic),'image/heic');
    const jpeg=new File([Uint8Array.from([255,216,255,224])],'test.heic',{type:'image/heic'});
    assert.equal(await contentType(jpeg),'image/jpeg');
    assert.equal(await contentType(new File(['文'],'test.txt',{type:'text/plain'})),'text/plain');
});

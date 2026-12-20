const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ctx=vm.createContext({window:{},parseBtn:s=>s.replaceAll('<','&lt;')});
const html=fs.readFileSync(__dirname+'/../../index.html','utf8');
vm.runInContext(fs.readFileSync(__dirname+'/../../lesson_notes_viewer.js','utf8'),ctx);
vm.runInContext(html.slice(html.indexOf('        function renderGiftedFeedback('),html.indexOf('        const APP_LOGO')),ctx);
const viewer=ctx.window.LessonNoteViewer;
const eventId='p000000000001_'+'a'.repeat(64);
const item={actorRole:'teacher',replyToFeedbackKey:'student',clientRequestId:'fw_'+eventId,fbKey:'remote-row',type:'老師回覆'};
for(const cls of Object.values(viewer.courses)) test(cls+' 原留言開圖、轉貼與一般附件隔離',()=>{
    const content='筆記\n📎 12/20 課堂筆記（2 張）\n[附件]'+viewer.urlFor(cls,'2026-12-20',['a'.repeat(32),'b'.repeat(32)]);
    const body=ctx.renderGiftedFeedback(item,content);
    assert.ok(body.includes('查看課堂筆記（2 張）'));
    assert.ok(body.includes('data-event="'+eventId+'"') && body.includes('data-fb="remote-row"'));
    assert.ok(!body.includes('href=')&&!body.includes('token='));
    for (const extra of [{actorRole:'student'},{replyWithdrawn:true},{replyToFeedbackKey:''}]) {
        const html=ctx.renderGiftedFeedback({...item,...extra},content);
        assert.ok(!html.includes('<button')&&!html.includes('#notes-v1'));
    }
    const plain='平常的留言\n[附件]https://example.invalid/01.jpg';
    assert.equal(ctx.renderGiftedFeedback(item,plain),plain);
});

function batchApi() {
    const source=fs.readFileSync(__dirname+'/../../lesson_notes_viewer.js','utf8');
    const ctx=vm.createContext({window:{},TextEncoder,Blob});
    vm.runInContext(source.replace('root.LessonNoteViewer = {','root.LessonNoteViewer = {collectNotes,photoZip,'),ctx);
    return ctx.window.LessonNoteViewer;
}
test('全部下載只取附件內其他張，保留原順序、中文檔名及 JPEG 內容', async()=>{
    const {collectNotes,photoZip,courses}=batchApi();
    const ref={day:'2026-12-20',classKey:courses.suneve,ids:['c','a','b']};
    const signal=new AbortController().signal;
    const image=id=>new Blob([Buffer.from([255,216,255]),id,Buffer.from([255,217])],{type:'image/jpeg'});
    const requested=[];
    const entries=await collectNotes(ref,1,image('a'),async id=>{
        requested.push(id);
        return image(id);
    },()=>{},signal);
    assert.deepEqual(requested,['c','b']);
    const zip=await photoZip(entries,ref.day,signal);
    assert.equal(zip.type,'application/zip');
    const bytes=Buffer.from(await zip.arrayBuffer());
    const end=bytes.length-22;
    assert.equal(bytes.readUInt32LE(end),0x06054b50);
    assert.equal(bytes.readUInt16LE(end+10),3);
    let central=bytes.readUInt32LE(end+16);
    for(const [i,id] of ref.ids.entries()) {
        assert.equal(bytes.readUInt32LE(central),0x02014b50);
        const offset=bytes.readUInt32LE(central+42), n=bytes.readUInt16LE(central+28);
        assert.equal(bytes.readUInt32LE(offset),0x04034b50);
        assert.ok(bytes.readUInt16LE(offset+6)&0x800);
        const name='2026-12-20_週日晚上班_課堂筆記_0'+(i+1)+'.jpg';
        assert.equal(bytes.toString('utf8',offset+30,offset+30+n),name);
        assert.equal(bytes.toString('utf8',central+46,central+46+n),name);
        const start=offset+30+n, body=bytes.subarray(start,start+bytes.readUInt32LE(offset+18));
        assert.deepEqual(body,Buffer.from(await image(id).arrayBuffer()));
        if (require('node:zlib').crc32) assert.equal(bytes.readUInt32LE(central+16),require('node:zlib').crc32(body));
        central+=46+n;
    }
    assert.equal(central,end);
});
test('缺圖或取消即停止整批下載，不產生部分檔案',async()=>{
    const {collectNotes,photoZip,courses}=batchApi();
    const ref={ids:['a','b','c'],day:'2026-12-19',classKey:courses.sat};
    const ctrl=new AbortController(), current=new Blob(['broken']), seen=[];
    await assert.rejects(collectNotes(ref,0,current,async id=>{seen.push(id);throw Error('已撤回');},()=>{},ctrl.signal),/已撤回/);
    assert.deepEqual(seen,['b']);
    await assert.rejects(photoZip([{name:'bad.jpg',blob:current}],ref.day,ctrl.signal),/格式異常/);
    const interrupted=await collectNotes(ref,0,current,async id=>{seen.push(id);ctrl.abort();return current;},()=>{},ctrl.signal);
    assert.equal(interrupted,undefined);
    assert.deepEqual(seen,['b','b']);
});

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

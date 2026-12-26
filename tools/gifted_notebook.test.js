const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const ctx={URL,BEAR_SUBJECT:'/science',getDailyPostDisplayOptions:p=>p.displayOptions,
    SVG:{clip:''},escapeHtmlAttr:String,escapeHtml:String,decodeBasicHtmlEntities:String};
vm.createContext(ctx);
for(const name of ['getDailyPostNotebook','getDailyPostHomeworkCustomLabel','getDailyPostFillGridPdfUrl']){
    const pos=html.indexOf('        function '+name+'(');assert(pos>=0);
    vm.runInContext(html.slice(pos,html.indexOf('\n        }',pos)+10),ctx);
}
const className='115小六資優自然週六上午班';
const pdf={lesson:34,url:'https://drive.google.com/file/d/demo-student/view',label:'筆記單｜第十章 內分泌'};
const grid={fillGridPdfUrl:'https://example.org/grid.pdf',fillGridCustomLabel:'課本填格格｜生物第十章'};
function check(hw,c=className){
    const post={displayOptions:{homework:hw}};
    ctx.post=post;
    ctx.notebook=ctx.getDailyPostNotebook(post,c);
    ctx.fillGridPdfUrl=ctx.getDailyPostFillGridPdfUrl(post,c);
    vm.runInContext(html.slice(html.indexOf('var fillGridField = null;'),html.indexOf('var fields = [{ label: "今日課程進度"')),ctx);
    return ctx.fillGridField;
}
assert.equal(check({}),null);
assert(!check({notebook:{...pdf,lesson:33}}));
assert(!check({notebook:{...pdf,url:'javascript:alert(1)'}}));
assert(!check({notebook:pdf},className.replace('115','114')));
for(const end of ['週六上午班','週日下午班','週日晚上班']){
    const field=check({...grid,notebook:pdf},'115小六資優自然'+end);
    assert.equal(field.label,'今日作業二');assert.equal(field.extra.match(/<a /g).length,2);
    assert(field.extra.includes(pdf.url)&&field.extra.includes(pdf.label)&&field.extra.includes(grid.fillGridCustomLabel));
}
assert.equal(check(grid).extra.match(/<a /g).length,1);
assert.equal(check({notebook:pdf}).extra.match(/<a /g).length,1);
const upload='https://firebasestorage.googleapis.com/v0/b/sciencebear-admin-ebook-attachments-sg/o/uploads%2Fadmin%2Febook%2Fscience%2Fdemo%2Fpost%2Ftest.pdf?alt=media&token=demo';
assert(check({notebook:{...pdf,url:upload}}).extra.includes(upload));
for(const bad of [upload.replace('science%','math%'),upload.replace('.pdf','.js'),upload.replace('-sg/','-fake/'),upload.replace('post%','bulletin%'),upload+'#inject']) {
    assert(!check({notebook:{...pdf,url:bad}}));
}
ctx.BEAR_SUBJECT='/math';assert(!check({...grid,notebook:pdf}));
console.log('三班、其他班、舊篇、單附件與雙附件通過');

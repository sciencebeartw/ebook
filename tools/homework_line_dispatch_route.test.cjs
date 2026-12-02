'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const policy = require('../class_session_plan');
const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = source.indexOf('        function usesDashboardHomeworkDispatch()');
const end = source.indexOf('        document.addEventListener(', start);
assert(start > 0 && end > start);
assert.match(source, /id="homeworkDispatchLink"[\s\S]*?href="https:\/\/www\.sciencebear\.com\.tw\/bear-admin-dashboard\/#\/ebook"/);
(async () => {
    for (const [subject, names] of [
        ['science',['小六資優自然週六上午班','小六資優自然週日下午班','小六資優自然週日晚上班','國一自然超前班','國二自然超前班']],
        ['math',['國一數學超前班','國二數學超前班']],
    ]) {
        for (const name of names) {
            const cls = '115' + name;
            const nodes = { missingHWClassSelect: {value:cls}, homeworkDispatchLink:{hidden:true},
                btnSendMissingHW:{style:{}}, missingHWMessageArea:{style:{}} };
            const ctx = {ClassSessionPlan:policy, BEAR_SUBJECT:'/' + subject, document:{getElementById:id=>nodes[id]}};
            ctx.window = ctx;
            vm.runInNewContext(source.slice(start, end), ctx);
            assert.equal(ctx.updateHomeworkDispatchLink(), true, cls);
            await ctx.sendMissingHomeworkNotify();
            assert.equal(nodes.homeworkDispatchLink.hidden, false);
            assert.equal(nodes.btnSendMissingHW.style.display, 'none');
            nodes.missingHWClassSelect.value = 'all';
            ctx.currentMissingHWList = [{sheet:cls}];
            assert.equal(ctx.updateHomeworkDispatchLink(), true);
            nodes.missingHWClassSelect.value = '未涵蓋班級';
            assert.equal(ctx.updateHomeworkDispatchLink(), false);
        }
    }
    console.log('七班聯絡簿管理面板均導向 Dashboard。沒有呼叫學生寫入入口。');
})().catch(error => { console.error(error); process.exitCode = 1; });

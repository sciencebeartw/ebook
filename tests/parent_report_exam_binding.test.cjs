'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const identity = require('../exam_identity_app');
const date = '2026/12/02';
const oldId = 'exam_11111111-1111-4111-8111-111111111111';
const newId = 'exam_22222222-2222-4222-8222-222222222222';
const original = { storedClassName: '測試班', exam: '同名卷', date, examId: oldId, colIndex: 5 };

function extract(name) {
    const start = html.match(new RegExp('^( +)(async )?function ' + name + '\\(', 'm'));
    assert.ok(start, name);
    const end = html.indexOf('\n' + start[1] + '}\n', start.index);
    assert.ok(end >= 0, name);
    return html.slice(start.index, end + start[1].length + 2);
}
const names = [
    'normalizeEbookFeedbackExamId', 'escapeHtmlAttr', 'escapeInlineJs',
    'getStudentActionPostSourceClassName', 'resolveStudentActionSourceClassName',
    'getStudentReportExamId', 'getStudentReportGradeClass', 'buildStudentReportTargetAttrs', 'resolveStudentReportTarget',
    'buildMakeupWrongCountWidgetHtml', 'buildAbsenceScoreReportFormHtml',
    'createStableEbookRequestId', 'setMakeupWrongCountWidgetDisabled', 'submitScoreReport', 'submitMakeupResultReport'
];

function fixture(kind, { grade = original, value = '0', update = false } = {}) {
    const sends = [], warnings = [], receipts = [];
    const run = {
        withSuccessHandler(fn) { this.success = fn; return this; },
        withFailureHandler(fn) { this.failure = fn; return this; },
        submitFeedback(form) { sends.push(form); }
    };
    const ctx = vm.createContext({
        window: { BearExamIdentity: identity }, SVG: { edit: '' }, google: { script: { run } },
        gData: { className: '測試班', studentName: '測試學生', grades: [grade], dailyPost: [] },
        BEAR_SUBJECT: 'science', FEEDBACK_TYPE_LABELS: { makeup: '缺考回報', makeupResult: '補考結果回報' },
        getDailyPostExamTimePrefix: () => '', getDailyPostExamLabel: () => '', isHomePracticeScoreTitle: () => false,
        confirmStudentPreviewAction: async () => true, swalAlert: (...args) => warnings.push(args),
        setEbookSubmitLoading: button => { button.disabled = true; },
        clearEbookSubmitLoading: (button, label, disabled) => { button.disabled = !!disabled; },
        friendlySubmitError: String, getSubmitFailureMessage: res => res.msg,
        appendLocalScoreReportFeedback: form => receipts.push(form)
    });
    vm.runInContext(names.map(extract).join('\n'), ctx);
    const markup = kind === 'absence' ? ctx.buildAbsenceScoreReportFormHtml({ date }, grade, 'date', 'score-in', true, 0, update) :
        ctx.buildMakeupWrongCountWidgetHtml('input', 'submit', date, grade, grade.exam, 0, update);
    assert.ok(markup.includes(" value='0'"), 'prefilled numeric zero survives the HTML attribute encoder');
    const input = { value, disabled: false };
    const button = { dataset: {}, disabled: false };
    for (const [attr, key] of [['exam-id', 'reportExamId'], ['class', 'reportClass'], ['student', 'reportStudent']]) {
        const match = markup.match(new RegExp("data-report-" + attr + "='([^']*)'"));
        assert.ok(match, attr);
        button.dataset[key] = match[1];
    }
    const wrapper = { querySelector: () => input, querySelectorAll: () => [button, input] };
    input.closest = button.closest = () => wrapper;
    const click = markup.match(/onclick="(submit(?:ScoreReport|MakeupResultReport)\([^"]+\))"/);
    assert.ok(click, 'generated button must call the real submit handler');
    const invoke = vm.runInContext('(function(){return ' + click[1] + ';})', ctx);
    return { click: () => invoke.call(button), ctx, input, button, sends, warnings, receipts, run };
}

for (const kind of ['absence', 'makeup']) {
    test(kind + ' sends zero to original ID after a same-day same-title exam takes its former position', async () => {
        const f = fixture(kind, {update: true});
        f.ctx.gData.grades = [{ ...original, examId: newId }, { ...original, colIndex: 9 }];
        await f.click();
        assert.equal(f.sends.length, 1);
        assert.equal(f.sends[0].targetExamId, oldId);
        assert.equal(f.sends[0].targetExamColIndex, '9');
        assert.equal(f.sends[0].content, kind === 'absence' ? '0' : '錯 0 題');
        f.run.success({ success: true });
        assert.equal(f.receipts.length, 1);
        assert.equal(f.input.value, '');
        assert.equal(f.button.disabled, true);
    });

    const changed = {
        deleted: f => { f.ctx.gData.grades = [{ ...original, examId: newId }]; },
        'missing form ID': f => { delete f.button.dataset.reportExamId; },
        'invalid form ID': f => { f.button.dataset.reportExamId = 'unverified'; },
        'duplicate ID': f => { f.ctx.gData.grades.push({ ...original, colIndex: 9 }); },
        'ambiguous column': f => { f.ctx.gData.grades.push({ ...original, examId: newId }); },
        'missing receiver column': f => { f.ctx.gData.grades = [{ ...original, colIndex: '' }]; },
        'switch student': f => { f.ctx.gData.studentName = '另一位測試學生'; },
        'other source class': f => { f.ctx.gData.dailyPost = [{ date, storedClassName: '另一個測試班' }]; }
    };
    for (const [reason, change] of Object.entries(changed)) {
        test(kind + ' retains input and sends nothing when ' + reason, async () => {
            const f = fixture(kind);
            change(f);
            await f.click();
            assert.equal(f.sends.length, 0);
            assert.equal(f.warnings.at(-1)[2], 'warning');
            assert.equal(f.input.value, '0');
            assert.equal(f.button.disabled, false);
        });
    }

    for (const outcome of ['rejection', 'transport error']) {
        test(kind + ' retains input for retry after ' + outcome, async () => {
            const f = fixture(kind, { value: '3' });
            await f.click();
            if (outcome === 'rejection') f.run.success({ success: false, msg: '合成拒絕' });
            else f.run.failure(new Error('合成錯誤'));
            assert.equal(f.receipts.length, 0);
            assert.equal(f.input.value, '3');
            assert.equal(f.button.disabled, false);
            assert.equal(f.input.disabled, false);
            f.ctx.gData.grades = [{ ...original, colIndex: 9 }];
            await f.click();
            assert.equal(f.sends.length, 2);
            assert.equal(f.sends[1].targetExamId, oldId);
            if (kind === 'makeup') assert.equal(f.sends[0].clientRequestId, f.sends[1].clientRequestId);
        });
    }

    test(kind + ' uses the stored ExamID for a projected grade', async () => {
        const f = fixture(kind, {grade: { ...original, examId: newId, storedExamId: oldId, hasMappedTransferDisplayDate: true }});
        await f.click();
        assert.equal(f.sends[0].targetExamId, oldId);
    });
    test(kind + ' refuses projected identity without a verified stored ID', async () => {
        const f = fixture(kind, {grade: { ...original, storedExamId: '', hasMappedTransferDisplayDate: true }});
        await f.click();
        assert.equal(f.sends.length, 0);
        assert.equal(f.input.value, '0');
    });
    test(kind + ' handles an old inline onclick signature safely', async () => {
        const f = fixture(kind);
        if (kind === 'absence') await f.ctx.submitScoreReport('old', date, 5, '同名卷', false);
        else await f.ctx.submitMakeupResultReport('old', date, 5, '同名卷', 'old-btn', false);
        assert.equal(f.sends.length, 0);
        assert.equal(f.warnings.at(-1)[2], 'warning');
        assert.equal(f.input.value, '0');
    });
}

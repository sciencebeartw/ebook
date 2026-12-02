'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const plan = require('../class_session_plan');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const begin = html.indexOf('var stickerPosts = posts.filter(');
const end = html.indexOf('var latestPostDate', begin);
assert.ok(begin >= 0 && end > begin);
const lookup = new vm.Script(html.slice(begin, end) + 'latestStickerPostDate;');
const raw = '115數學超前';
const full = '115國一數學超前班';
const sat = '2026-11-28', tue = '2026-12-01';
const normalized = plan.policy('math', full);
const moved = plan.normalizeException(normalized, {originalDate:sat, actualDate:tue,
    status:'rescheduled', startTime:'18:00', endTime:'21:00', revision:1});
function latest({subject='math', className=raw, dates=[tue,sat], exceptions={}, now=plan.at(tue,'22:00'), pending=false, postOptions={}}={}) {
    const posts = dates.map(date=>({date, storedClassName:className, displayOptions:postOptions[date]}));
    return lookup.runInNewContext({posts, ebookSubjectParam:subject, ClassSessionPlan:plan,
        gData:{className, pendingPolicy:{sessionPlansByClass:{[className]:{exceptions,pending}}}},
        safeKey:s=>s, Date:{now:()=>now}});
}
test('本班原始班鍵與正式班名都只開放已開課的週六，未登記的週二貼文不取代週六',()=>{
    for(const className of [raw,full]){
        assert.equal(latest({className}),sat);
        assert.equal(latest({className, dates:[sat], now:plan.at(sat,'17:59')}),undefined);
        assert.equal(latest({className, dates:[sat], now:plan.at(sat,'18:00')}),sat);
    }
});
test('原班鍵的合法調課按實際開課時間生效，原日、取消及補充資料不能申請',()=>{
    const exceptions={[moved.occurrenceId]:moved};
    assert.equal(latest({exceptions,now:plan.at(tue,'17:59')}),undefined);
    assert.equal(latest({exceptions,now:plan.at(tue,'18:00')}),tue);
    assert.equal(latest({exceptions,dates:[sat]}),undefined);
    assert.equal(latest({pending:true}),undefined);
    const cancel=plan.normalizeException(normalized,{originalDate:sat,status:'cancelled'});
    assert.equal(latest({exceptions:{[cancel.occurrenceId]:cancel}}),undefined);
    assert.equal(latest({postOptions:{[sat]:{session:{status:'supplemental'}}}}),undefined);
});
test('其他兩個數學班名及所有現役自然班維持自己的週別',()=>{
    const dates=['2026-12-01','2026-11-29','2026-11-28','2026-11-25'];
    assert.equal(latest({dates,className:'115資優數學'}),'2026-11-25');
    assert.equal(latest({dates,className:'115國二數學超前班'}),'2026-11-29');
    for(const [className,expected] of [['115國一自然超前班',sat],['115國二自然超前班',sat],['115小六資優自然週六上午班',sat],['115小六資優自然週日下午班','2026-11-29'],['115小六資優自然週日晚上班','2026-11-29']]){
        assert.equal(latest({dates,className,subject:'science'}),expected);
    }
    assert.equal(latest({className:'116數學超前'}),tue);
});

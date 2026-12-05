(function () {
  'use strict';

  const codes = '甲乙丙丁戊己庚辛';
  const row = (options, label = '', limit = 1) => ({ options: [...options], label, limit });
  const single = options => ({ rows: [row(options)], separator: '' });
  const multiple = options => ({ rows: [row(options, '', options.length)], separator: '' });
  const range = count => codes.slice(0, count);
  const repeat = (count, spec) => Array(count).fill(spec);
  const at = (positions, spec) => Object.fromEntries(positions.map(position => [position, spec]));
  const one = count => single(range(count));
  const many = count => multiple(range(count));

  const numberedOptions = { ...single('①②③④'), aliases: { 1: '①', 2: '②', 3: '③', 4: '④' } };
  const compass = single(['北方', '東北方', '東方', '東南方', '南方', '西南方', '西方', '西北方']);
  const cardinal = single('東南西北');
  const season = single(['春分', '夏至', '秋分', '冬至']);
  const comparison = single('＞＜＝');
  const months = single(Array.from({length: 12}, (_, index) => (index + 1) + '月'));
  const magnet = single('NS');
  const can = single(['可以', '不可以']);
  const river = single(['上游', '中游', '下游']);
  const waterCycle = ['霜', '露', '雨', '雪'];
  const planNumbers = Array.from({length: 10}, (_, index) => String(index + 1));
  const emergencyFood = single(['罐頭食品', '需冷藏的鮮奶', '白米', '餅乾']);
  const observationTimes = single(['上午 7 點', '上午 9 點', '中午 12 點', '下午 3 點', '下午 5 點']);

  // These are calculation/readout fields with their printed units. The signed
  // star magnitude keeps the regular keyboard so students can enter a minus.
  const units = {
    '09_fill_002': ['公分', '公分', '公分', '克重'],
    '09_fill_003': ['公分', '公分', '顆', '顆'],
    '10_fill_005': { 2: '公斤重' },
    '10_fill_008': { 11: '公尺', 12: '圈', 13: '分鐘' },
    '12_fill_002': { 2: '度' },
    '13_fill_004': { 0: '度' },
    '13_fill_011': { 0: '度' }
  };

  // Options follow the printed prompts and diagrams. Slot indexes also include
  // the text and check fields in mixed questions.
  const questions = {
    '01_fill_001': repeat(2, many(4)),
    '01_fill_002': repeat(2, many(8)),
    '02_fill_001': repeat(2, many(8)),
    '02_fill_002': repeat(8, one(8)),
    '02_fill_003': repeat(3, many(8)),
    '02_fill_004': [one(2)],
    '03_fill_001': [one(2), one(4)],
    '03_fill_002': repeat(3, many(3)),
    '04_fill_001': [one(5), many(5)],
    '04_fill_003': [many(6)],
    '04_fill_004': [{
      rows: ['最快', '其次', '最慢'].map(label => row(range(3), label)),
      separator: '＞'
    }],
    '05_fill_001': repeat(2, many(6)),
    '05_fill_002': repeat(4, {
      rows: [row('甲乙丙丁', '構造'), row('戊己庚辛', '功能')],
      separator: '、'
    }),
    '05_fill_003': [one(6)],
    '05_fill_006': [one(2)],
    '07_fill_003': repeat(2, one(2)),
    '07_fill_004': repeat(4, one(4)),
    '07_fill_005': repeat(3, many(3)),
    '07_fill_006': [one(3)],
    '07_fill_007': repeat(4, one(3)),
    '08_fill_001': repeat(3, many(6)),
    '08_fill_002': repeat(6, one(3)),
    '08_fill_003': [one(4)],
    '08_fill_004': [many(6)],
    '10_fill_001': at([0, 1, 2, 5, 6, 7, 10, 11, 12, 15, 16, 17], one(3)),
    '10_fill_004': repeat(3, one(3)),
    '10_fill_005': [single('丁戊己'), one(3)],
    '10_fill_006': repeat(5, many(4)),
    '10_fill_008': {
      ...at([0, 1, 2, 3], single('甲丙戊己')),
      5: {
        rows: ['第 1 組', '第 2 組'].map(label => row(range(6), label, 6)),
        separator: '、',
        unorderedGroups: true
      },
      10: one(3)
    },
    '11_fill_003': [many(4), one(4)],
    '12_fill_004': repeat(3, one(3)),
    '12_fill_006': { 6: one(4), 7: one(4), 8: many(4) },
    '13_fill_001': repeat(6, one(6)),
    '13_fill_002': repeat(5, one(5)),
    '14_fill_002': repeat(5, one(5)),
    '15_fill_002': {
      ...at([0, 3], single(['甲岸', '乙岸'])),
      ...at([4, 5], {
        ...single(['甲岸', '乙岸']),
        captions: { 甲岸: '甲地', 乙岸: '乙地' }
      })
    },
    '15_fill_004': repeat(2, one(2)),
    '15_fill_005': [one(3), single('丁戊己'), single('丁戊己'), single('庚辛')]
  };

  const fixedChoices = {
    '04_fill_002': repeat(4, numberedOptions),
    '05_fill_004': repeat(5, {
      ...single('ABC'), captions: { A: 'A 操縱變因', B: 'B 控制變因', C: 'C 應變變因' }
    }),
    // The prompt does not state how many factors belong in each category.
    '05_fill_005': repeat(3, multiple('ABCDEF')),
    '06_fill_001': repeat(3, numberedOptions),
    '06_fill_002': repeat(2, numberedOptions),
    '06_fill_003': repeat(2, numberedOptions),
    '07_fill_001': repeat(3, single(['鐵棒', '銅棒', '鋁棒'])),
    '07_fill_002': [...repeat(3, single('ABC')), single('高低'), single('高低')],
    '07_fill_008': repeat(2, numberedOptions),
    '08_fill_005': [...repeat(3, single('酸鹼中')), single('紅藍')],
    '09_fill_001': [
      single(['霹靂喵', '鹽水鵝']),
      single(['霹靂喵', '黛比虎']),
      single(['霹靂喵', '鹽水鵝', '黛比虎'])
    ],
    '09_fill_004': repeat(3, single(['冠冠河馬', '可可豆', '大尾狼'])),
    '10_fill_002': { 0: comparison, 2: comparison },
    '10_fill_003': repeat(6, {
      ...single('123'), captions: { 1: '1 空氣', 2: '2 水', 3: '3 油' }
    }),
    '10_fill_007': [...repeat(3, comparison), single('輪軸'), single('輪軸')],
    '10_fill_008': { 4: numberedOptions },
    '11_fill_001': [single(['上方', '下方'])],
    '11_fill_002': [
      ...repeat(2, single(['會', '不會'])),
      single(['甲較亮', '乙較亮', '一樣'])
    ],
    '11_fill_004': [...repeat(4, magnet), ...repeat(5, can)],
    '11_read_006_02': repeat(2, magnet),
    '12_fill_002': { 0: compass, 1: compass, 3: single(['上午', '中午', '下午']) },
    '12_fill_003': [observationTimes, observationTimes, ...repeat(3, single('大小')), season],
    '12_fill_005': {
      ...at([0, 3, 5], cardinal),
      ...at([1, 2, 6, 8], single('北南')),
      ...at([4, 7], {
        ...single('小等大'), captions: { 小: '小於 90°', 等: '等於 90°', 大: '大於 90°' }
      })
    },
    '12_fill_006': {
      ...at([0, 1, 3], season),
      2: single(['北方', '南方']),
      4: numberedOptions,
      5: compass,
      9: months,
      10: months
    },
    '13_fill_003': repeat(2, cardinal),
    '13_fill_004': { 1: cardinal, 3: single(['獵戶座', '大犬座']) },
    '13_fill_005': repeat(4, single('1234')),
    '13_fill_006': [cardinal],
    '13_fill_007': { 6: numberedOptions },
    '13_fill_008': repeat(3, single('是否')),
    '13_fill_009': [numberedOptions],
    '14_fill_001': [...repeat(2, multiple(waterCycle)), ...repeat(4, single(waterCycle))],
    '14_fill_002': { 6: single(['晴朗', '陰雨']), 7: single(['上升', '下降']) },
    '14_read_003': { 0: single(['能', '不能']), 4: numberedOptions },
    '15_fill_001': repeat(4, single(['指甲', '滑石', '石英', '硬幣'])),
    '15_fill_002': { 1: single('快慢'), 2: single(['侵蝕', '堆積']), 6: river },
    '15_fill_003': [river, single('ABC')],
    '15_fill_006': {
      ...at([0, 1], multiple(planNumbers)),
      ...at([10, 11], emergencyFood)
    }
  };

  function specFor(id, index) {
    const key = id.startsWith('grb_chapter_') ? id.slice('grb_chapter_'.length) : '';
    return questions[key]?.[index] ?? fixedChoices[key]?.[index];
  }

  function unitFor(id, index) {
    const key = id.startsWith('grb_chapter_') ? id.slice('grb_chapter_'.length) : '';
    return units[key]?.[index];
  }

  function orderEquivalentSlots(id, values, edited) {
    if (id !== 'grb_chapter_15_fill_006' || !edited.some(index => index === 10 || index === 11)) return values;
    // The printed food list asks for any two selections. The stored fields use
    // a consistent lexical order so both selection orders send the same answer.
    if (emergencyFood.rows[0].options.includes(values[10]) && emergencyFood.rows[0].options.includes(values[11])) {
      [values[10], values[11]] = [values[10], values[11]].sort();
    }
    return values;
  }

  function serialize(spec, selected) {
    const groups = spec.rows.map((group, index) => group.options.filter(option => selected[index].includes(option)));
    if (groups.every(group => !group.length)) return '';
    const values = groups.map(group => group.join(spec.unorderedGroups ? '' : '、'));
    if (spec.unorderedGroups && groups.every((group, index) => group.length === spec.rows[index].limit)) {
      const order = spec.rows[0].options;
      values.sort((left, right) => order.indexOf(left[0]) - order.indexOf(right[0]) || order.indexOf(left[1]) - order.indexOf(right[1]));
    }
    return values.join(spec.separator);
  }

  function parse(spec, raw) {
    if (!raw.trim()) return spec.rows.map(() => []);
    const plain = raw.trim().replace(/[，,]/gu, '、').replace(/>/gu, '＞')
      .replace(/</gu, '＜').replace(/=/gu, '＝')
      .replace(/[Ａ-Ｚａ-ｚ０-９]/gu, character => String.fromCharCode(character.charCodeAt(0) - 0xfee0));
    let parts = [plain];
    if (spec.rows.length > 1) {
      parts = plain.split(spec.separator).map(part => part.trim());
      if (parts.length !== spec.rows.length && !spec.unorderedGroups && spec.separator === '、') {
        parts = plain.replace(/[、\s和及與]/gu, '').split('');
      }
      if (parts.length !== spec.rows.length) return null;
    }
    const groups = parts.map((part, index) => {
      const { options, limit } = spec.rows[index];
      if (!part) return [];
      if (limit === 1) {
        const alias = spec.aliases?.[part] ?? part;
        const value = options.find(option => option === alias || spec.captions?.[option] === alias);
        return value ? [value] : null;
      }
      const terms = part.split(/[、\s和及與]+/u).filter(Boolean);
      const selected = terms.length === 1 && !options.includes(terms[0]) && options.every(option => option.length === 1)
        ? [...terms[0]]
        : terms;
      return selected.length <= limit && new Set(selected).size === selected.length &&
        selected.every(option => options.includes(option)) ? selected : null;
    });
    return groups.every(Boolean) ? groups : null;
  }

  const api = { specFor, unitFor, orderEquivalentSlots, serialize, parse };
  if (typeof module !== 'undefined') module.exports = api;
  else window.GiftedLibraryCodeChoices = api;
})();

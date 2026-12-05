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
    '07_fill_005': repeat(3, one(3)),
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
        rows: [row(range(6), '第 1 組', 2), row(range(6), '第 2 組', 2)],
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

  function specFor(id, index) {
    const match = /^grb_chapter_(\d{2}_fill_\d{3})$/u.exec(id);
    return match ? questions[match[1]]?.[index] : undefined;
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
    const plain = raw.trim().replace(/[，,]/gu, '、').replace(/>/gu, '＞');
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
        const value = options.find(option => option === part || spec.captions?.[option] === part);
        return value ? [value] : null;
      }
      const selected = [...part.replace(/[、\s和及與]/gu, '')];
      return selected.length <= limit && new Set(selected).size === selected.length &&
        selected.every(option => options.includes(option)) ? selected : null;
    });
    return groups.every(Boolean) ? groups : null;
  }

  const api = { specFor, serialize, parse };
  if (typeof module !== 'undefined') module.exports = api;
  else window.GiftedLibraryCodeChoices = api;
})();

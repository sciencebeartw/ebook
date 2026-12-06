/* Answer inputs for structured practice questions. Only the selected labels are saved. */
(function (root) {
  'use strict';
  const isChoice = field => ['single', 'multi', 'groups', 'order', 'compare'].includes(field?.type);

  function bind(element, field, initialValue, locked, onChange, esc) {
    let value = initialValue || '';
    const join = field.join || '、';
    const button = (label, action, selected, disabled, extra = '') =>
      '<button type="button" data-action="' + action + '" ' + extra
      + (selected === undefined ? '' : ' aria-pressed="' + selected + '"')
      + (disabled || locked ? ' disabled' : '') + '>' + esc(label) + '</button>';

    function draw() {
      const choices = (groupValue, index = 0) => field.options.map((option, i) =>
        button(option, 'pick', groupValue === option, false,
          'data-option="' + i + '" data-group="' + index + '"')).join('');
      if (field.type === 'single') {
        return '<fieldset><legend>作答</legend><div class="quiz-options">' + choices(value) + '</div></fieldset>';
      }
      if (field.type === 'multi') {
        const values = value.split('、');
        return '<fieldset><legend>勾選答案</legend><div class="quiz-options">' + field.options.map((option, i) =>
          '<label><input type="checkbox" value="' + i + '"'
          + (values.includes(option) ? ' checked' : '') + (locked ? ' disabled' : '')
          + '><span>' + esc(option) + '</span></label>').join('') + '</div></fieldset>';
      }
      if (field.type === 'groups') {
        const values = value.split('、');
        return field.columns.map((column, i) =>
          '<fieldset><legend>' + esc(column) + '</legend><div class="quiz-options">'
          + choices(values[i], i) + '</div></fieldset>').join('');
      }
      const compare = field.type === 'compare';
      const tokens = value ? value.split(compare ? /([＞＝])/ : join).filter(Boolean) : [];
      const needsOperator = compare && tokens.length % 2 === 1;
      const options = field.options.map((option, i) =>
        button(option, 'append', undefined, needsOperator || (!field.repeat && tokens.includes(option)),
          'data-option="' + i + '"')).join('');
      const operators = compare
        ? button('＞', 'greater', undefined, !needsOperator, 'aria-label="大於"')
          + button('＝', 'equal', undefined, !needsOperator, 'aria-label="等於"')
        : '';
      return '<fieldset><legend>' + (compare ? '排出大小關係' : '依序點選') + '</legend>'
        + '<output class="quiz-sequence" aria-label="目前作答" aria-live="polite">'
        + (value ? esc(value) : '<span>尚未作答</span>') + '</output>'
        + '<div class="quiz-options">' + options + operators + '</div>'
        + (locked ? '' : '<div class="quiz-edit">' + button('退一步', 'undo', undefined, !value)
          + button('清空', 'clear', undefined, !value) + '</div>') + '</fieldset>';
    }

    function commit(next, button) {
      if (onChange(next) === false) {
        element.innerHTML = draw();
        return;
      }
      value = next;
      if (!button) return;
      element.innerHTML = draw();
      const {action, option, group} = button.dataset;
      const controls = [...element.querySelectorAll('button:not(:disabled)')];
      const same = controls.find(el =>
        el.dataset.action === action && el.dataset.option === option && el.dataset.group === group);
      (same || controls[0])?.focus({preventScroll: true});
    }

    element.innerHTML = draw();
    if (locked) return;
    element.onchange = event => {
      if (field.type !== 'multi' || event.target.type !== 'checkbox') return;
      commit([...element.querySelectorAll('input:checked')].map(el => field.options[el.value]).join('、'));
    };
    element.onclick = event => {
      const button = event.target.closest('button[data-action]');
      if (!button || button.disabled) return;
      const {action, group, option} = button.dataset;
      const label = field.options[option];
      switch (action) {
        case 'pick': {
          if (field.type === 'single') {
            commit(value === label ? '' : label, button);
            break;
          }
          const values = field.columns.map((_, i) => value.split('、')[i] || '');
          values[group] = values[group] === label ? '' : label;
          commit(values.some(Boolean) ? values.join('、') : '', button);
          break;
        }
        case 'append':
          commit(value + (value && field.type === 'order' ? join : '') + label, button);
          break;
        case 'greater':
          commit(value + '＞', button);
          break;
        case 'equal':
          commit(value + '＝', button);
          break;
        case 'undo': {
          const compare = field.type === 'compare';
          const tokens = value.split(compare ? /([＞＝])/ : join).filter(Boolean);
          commit(tokens.slice(0, -1).join(compare ? '' : join), button);
          break;
        }
        case 'clear':
          commit('', button);
          break;
      }
    };
  }

  root.BearQuizInputs = {isChoice, bind};
})(window);

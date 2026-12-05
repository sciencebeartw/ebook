(function(){
  'use strict';
  const prefix='slots-v1:';
  const codeChoices = window.GiftedLibraryCodeChoices;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validShape=shape=>shape&&['blanks','checks','mixed'].includes(shape.mode)&&Array.isArray(shape.labels)&&shape.labels.length>0&&(shape.mode!=='mixed'||shape.kinds?.length===shape.labels.length);
  const isCheck=(shape,i)=>shape.mode==='checks'||shape.kinds?.[i]==='check';
  const lightSymbols = [
    ['✓', '✓ 折射'],
    ['△', '△ 反射'],
    ['○', '○ 直線行進'],
    ['', '留白']
  ];

  function symbolFields(q, label, index) {
    const name = escape(q.id) + '-symbol-' + index;
    const options = lightSymbols.map(([value, text]) =>
      `<label class="symbol-option"><input type="radio" name="${name}" value="${value}"><span>${text}</span></label>`
    ).join('');
    return `<fieldset class="symbol-slot" data-slot="${index}"><legend>${escape(label)}</legend><div class="symbol-options">${options}</div></fieldset>`;
  }

  function codeFields(q, label, index, spec) {
    const name = escape(q.id) + '-code-' + index;
    const rows = spec.rows.map(({options, label: rowLabel, limit}, rowIndex) => {
      const multiple = limit > 1;
      const capped = multiple && limit < options.length;
      const values = multiple ? options : [...options, ''];
      const controls = values.map(value =>
        `<label class="symbol-option${multiple ? ' code-check-option' : ''}"><input type="${multiple ? 'checkbox' : 'radio'}" name="${name}-${rowIndex}" value="${escape(value)}"><span>${escape(spec.captions?.[value] || value || '留白')}</span></label>`
      ).join('');
      const choices = `<div class="symbol-options" data-code-options${capped ? ` data-limit="${limit}"` : ''}>${controls}</div>`;
      const hint = capped ? `<p class="code-limit">每組選 ${limit} 個</p><p class="code-limit-error" role="status"></p>` : '';
      return rowLabel
        ? `<fieldset class="code-row"><legend>${escape(rowLabel)}</legend>${hint}${choices}</fieldset>`
        : choices;
    }).join('');
    return `<fieldset class="symbol-slot code-slot" data-slot="${index}"><legend>${escape(label)}</legend>${rows}<label class="previous-code" hidden><input type="checkbox" data-code-previous><span></span></label></fieldset>`;
  }

  function readCode(q, field, index) {
    if (field.dataset.original !== undefined) return field.dataset.original;
    const groups = [...field.querySelectorAll('[data-code-options]')].map(group =>
      [...group.querySelectorAll('input:checked')].map(option => option.value)
    );
    return codeChoices.serialize(codeChoices.specFor(q.id, index), groups);
  }

  function restoreCode(q, field, index, value) {
    const groups = codeChoices.parse(codeChoices.specFor(q.id, index), value);
    field.querySelectorAll('[data-code-options]').forEach((group, rowIndex) => {
      group.querySelectorAll('input').forEach(option => {
        option.checked = groups?.[rowIndex].includes(option.value) ?? false;
      });
    });
    field.querySelectorAll('.code-limit-error').forEach(status => { status.textContent = ''; });
    const previous = field.querySelector('.previous-code');
    previous.hidden = !value || Boolean(groups);
    previous.querySelector('input').checked = !previous.hidden;
    previous.querySelector('span').textContent = previous.hidden ? '' : '保留原填答案 ' + value;
    if (value) field.dataset.original = value;
    else delete field.dataset.original;
  }

  function acceptEdit(input) {
    const field = input.closest('.code-slot');
    if (!field) return true;
    const group = input.closest('[data-limit]');
    if (group) {
      const limit = Number(group.dataset.limit);
      const status = group.parentElement.querySelector('.code-limit-error');
      if (group.querySelectorAll('input:checked').length > limit) {
        input.checked = false;
        status.textContent = `每組最多選 ${limit} 個，取消一項後再選。`;
        return false;
      }
      status.textContent = '';
    }
    delete field.dataset.original;
    const previous = field.querySelector('.previous-code');
    previous.hidden = true;
    previous.querySelector('input').checked = false;
    return true;
  }

  function fields(q){
    if(!validShape(q.answerInputs))return '<textarea maxlength="2000" aria-label="本題答案" placeholder="填寫答案，送出後自行核對解答"></textarea>';
    const shape=q.answerInputs,{mode,labels}=shape;
    const legend=mode==='checks'?'勾選符合的項目':mode==='mixed'?'依照紙本逐格填答與勾選':'依照紙本格位填答';
    const useSymbols = q.id === 'grb_chapter_06_check_001' && mode === 'blanks';
    return '<fieldset class="answer-inputs'+(mode==='checks'?' check-options':'')+'"><legend>'+legend+'</legend>'+
      labels.map((label,i)=>{
        if(useSymbols)return symbolFields(q,label,i);
        if(isCheck(shape,i))return '<label class="answer-option"><input type="checkbox" data-slot="'+i+'"><span>'+escape(label)+'</span></label>';
        const spec=codeChoices.specFor(q.id,i);
        if(spec)return codeFields(q,label,i,spec);
        const unit=codeChoices.unitFor(q.id,i);
        const caption=unit&&!label.includes(unit)?label+'（'+unit+'）':label;
        return '<label><span>'+escape(caption)+'</span><input type="text"'+(unit?' inputmode="decimal"':'')+' maxlength="'+Math.min(100,Math.floor(1700/labels.length))+'" data-slot="'+i+'" autocomplete="off" spellcheck="false"></label>';
      }).join('')+
      (shape.paperHint?'<p class="paper-answer-hint">'+escape(shape.paperHint)+'</p>':'')+
      '<label class="earlier-answer" hidden><span>原本填寫的答案</span><textarea maxlength="2000" aria-label="原本填寫的答案"></textarea></label></fieldset>';
  }
  function controls(element){return Array.from(element.querySelectorAll('[data-slot]'));}
  function encode(values){
    if(!values.some(value=>typeof value==='boolean'?value:Boolean(value.trim()))) return '';
    return prefix+JSON.stringify(values);
  }
  function decode(shape,count,answer){
    if(typeof answer!=='string'||!answer.startsWith(prefix))return null;
    try{
      const values=JSON.parse(answer.slice(prefix.length));
      if(Array.isArray(values)&&values.length===count&&values.every((value,i)=>typeof value===(isCheck(shape,i)?'boolean':'string')))return values;
    }catch{}
    return null;
  }
  function read(q,element){
    if(!validShape(q.answerInputs))return element.querySelector('textarea').value;
    const fields=controls(element);
    const values=fields.map((field,i)=>{
      if(field.classList.contains('code-slot'))return readCode(q, field, i);
      if(field.classList.contains('symbol-slot'))return field.querySelector('input:checked')?.value ?? '';
      return isCheck(q.answerInputs,i)?field.checked:field.value;
    });
    const edited = fields.flatMap((field, i) =>
      field.classList.contains('code-slot') && field.dataset.original === undefined ? [i] : []
    );
    return encode(codeChoices.orderEquivalentSlots(q.id, values, edited))||element.querySelector('.earlier-answer textarea').value;
  }
  function submittedValues(q,answer){
    const shape=q.answerInputs;
    if(!validShape(shape))return null;
    const count=shape.labels.length;
    if(answer==null||answer==='')return shape.labels.map((_,i)=>isCheck(shape,i)?false:'');
    const values=decode(shape,count,answer);
    if(values)return values;
    if(typeof answer!=='string'||answer.startsWith(prefix)||shape.mode!=='blanks')return null;
    const parts=count===1?[answer]:answer.split(/[；;\r\n]+/).map(value=>value.trim());
    return parts.length===count?parts:null;
  }
  function restoreSymbol(field, value) {
    field.querySelector('.previous-symbol')?.remove();
    const options = [...field.querySelectorAll('input')];
    for (const option of options) option.checked = Boolean(value) && option.value === value;
    if (!value || options.some(option => option.checked)) return;

    // Keep an older typed answer intact until the student selects a new value.
    const original = options.at(-1).closest('label').cloneNode(true);
    original.classList.add('previous-symbol');
    const input = original.querySelector('input');
    input.value = value;
    input.checked = true;
    original.querySelector('span').textContent = '原填 ' + value;
    field.querySelector('.symbol-options').append(original);
  }

  function restore(q,element,answer){
    if(!validShape(q.answerInputs)){element.querySelector('textarea').value=answer||'';return;}
    const fields=controls(element);
    const previous=element.querySelector('.earlier-answer');
    previous.hidden=true;
    previous.querySelector('textarea').value='';
    const values=submittedValues(q,answer);
    if(!values&&answer){previous.hidden=false;previous.querySelector('textarea').value=answer;}
    fields.forEach((field,i)=>{
      if(field.classList.contains('code-slot'))restoreCode(q, field, i, values?.[i] ?? '');
      else if(field.classList.contains('symbol-slot'))restoreSymbol(field, values?.[i] ?? '');
      else if(isCheck(q.answerInputs,i))field.checked=values?.[i]===true;
      else field.value=values?.[i]||'';
    });
  }
  function reference(q,result){
    if(!validShape(q.answerInputs)||!Array.isArray(result.referencePositions))return '';
    const {mode,labels}=q.answerInputs;
    const positions=result.referencePositions;
    if(mode==='checks')return positions.length?'應勾選 '+positions.map(i=>labels[i]).join('、'):'各項均不勾選';
    const lines=[];
    let checked=[];
    const flushChecks=()=>{
      if(checked.length)lines.push('應勾選 '+checked.join('、'));
      checked=[];
    };
    positions.forEach((value,i)=>{
      if(value===true)checked.push(labels[i]);
      if(typeof value==='string'){
        flushChecks();
        lines.push(labels[i]+'　'+value);
      }
    });
    flushChecks();
    if(result.paperReference)lines.push(result.paperReference);
    return '\n'+lines.join('\n');
  }
  window.GiftedLibraryAnswerInputs={fields,read,restore,reference,submittedValues,acceptEdit};
})();

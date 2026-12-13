(function(){
'use strict';
const q = (selector) => document.querySelector(selector), core = globalThis.YoungSkylark;
const format = value => value === null ? 'N/A' : Number(value.toPrecision(10)).toLocaleString('en-US', {maximumSignificantDigits:10});
const showError = (selector, message) => {const el=q(selector);el.textContent=message||'';el.hidden=!message;};
if(q('#tool-search')){
  let category='all';
  const cards=Array.from(document.querySelectorAll('.card[data-category]'));
  function filter(){
    const term=q('#tool-search').value.trim().toLowerCase();
    let count=0;
    cards.forEach(card=>{const visible=(category==='all'||card.dataset.category===category)&&card.dataset.search.includes(term);card.hidden=!visible;if(visible)count++;});
    q('#search-status').textContent=count+' tool'+(count===1?'':'s')+' available';
    q('#no-tools').hidden=count!==0;
  }
  q('#tool-search').addEventListener('input',filter);
  document.querySelectorAll('[data-filter]').forEach(button=>button.addEventListener('click',()=>{
    category=button.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));filter();
  }));
}
if(q('#percentage-form')){
  function calculate(event){
    if(event)event.preventDefault();
    try{
      const x=q('#percent-x').valueAsNumber,y=q('#percent-y').valueAsNumber,mode=q('#percent-mode').value;
      const answer=core.percentage(mode,x,y);
      q('#percent-answer').textContent=format(answer)+(mode==='of'?'':'%');
      q('#percent-explanation').textContent=mode==='of'?format(x)+'% of '+format(y)+' = '+format(answer):
        mode==='share'?format(x)+' ÷ '+format(y)+' × 100 = '+format(answer)+'%':
        'From '+format(x)+' to '+format(y)+': '+format(Math.abs(answer))+'% '+(answer>0?'increase':answer<0?'decrease':'change');
      showError('#percent-error','');q('#percent-result').hidden=false;
    }catch(error){showError('#percent-error',error.message);q('#percent-result').hidden=true;}
  }
  const labels={of:['Percentage (X)','Number (Y)'],share:['Part (X)','Whole (Y)'],change:['Starting value (X)','Final value (Y)']};
  function changeMode(){const pair=labels[q('#percent-mode').value];q('#first-label').textContent=pair[0];q('#second-label').textContent=pair[1];calculate();}
  q('#percentage-form').addEventListener('submit',calculate);
  q('#percent-mode').addEventListener('change',changeMode);
  ['#percent-x','#percent-y'].forEach(s=>q(s).addEventListener('input',()=>{q('#percent-result').hidden=true;showError('#percent-error','');}));
  q('#percent-reset').addEventListener('click',()=>{q('#percentage-form').reset();changeMode();});
}
if(q('#text-input')){
  q('#text-input').maxLength=500000;
  function update(){
    try{
      const result=core.countText(q('#text-input').value);
      ['words','characters','compact','lines'].forEach((name,i)=>{q(['#word-count','#char-count','#compact-count','#line-count'][i]).textContent=result[name].toLocaleString('en-US');});
      showError('#text-error','');q('#word-metrics').hidden=false;
    }catch(error){showError('#text-error',error.message);q('#word-metrics').hidden=true;}
  }
  q('#text-input').addEventListener('input',update);
  q('#text-clear').addEventListener('click',()=>{q('#text-input').value='';update();q('#text-input').focus();});
  q('#text-example').addEventListener('click',()=>{q('#text-input').value="Small tools make room for bigger ideas.\nWrite, check, and get on with your day.";update();});
  update();
}
if(q('#summary-form')){
  let latest=null;
  function summarize(event){
    if(event)event.preventDefault();
    try{
      latest=core.summarize(core.parseNumbers(q('#number-input').value));
      const container=q('#summary-metrics');container.replaceChildren();
      Object.entries(latest).forEach(([name,value])=>{
        const div=document.createElement('div');div.className='metric';
        const dt=document.createElement('dt');dt.textContent=name;
        const dd=document.createElement('dd');dd.textContent=format(value);
        div.append(dt,dd);container.append(div);
      });
      q('#summary-result').hidden=false;showError('#summary-error','');
    }catch(error){latest=null;q('#summary-result').hidden=true;showError('#summary-error',error.message);}
  }
  q('#summary-form').addEventListener('submit',summarize);
  q('#number-input').addEventListener('input',()=>{latest=null;q('#summary-result').hidden=true;showError('#summary-error','');});
  q('#summary-example').addEventListener('click',()=>{q('#number-input').value='12, 15, 18, 20, 35';summarize();});
  q('#summary-download').addEventListener('click',()=>{
    if(!latest)return;
    const csv='Metric,Value\r\n'+Object.entries(latest).map(([name,value])=>name+','+(value===null?'N/A':String(value))).join('\r\n')+'\r\n';
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='number-summary.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  summarize();
}
})();
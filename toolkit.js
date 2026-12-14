
(function(){
'use strict';
const $=s=>document.querySelector(s),catalog=globalThis.YoungSkylarkCatalog,core=globalThis.YoungSkylarkToolkit;
if($('#toolkit-search')){
let category='all';const cards=[...document.querySelectorAll('.tool-tile')],groups=[...document.querySelectorAll('.tool-group')];
function filter(){const terms=$('#toolkit-search').value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);let count=0;for(const card of cards){const show=(category==='all'||category===card.dataset.category)&&terms.every(t=>card.dataset.search.includes(t));card.hidden=!show;if(show)count++;}
groups.forEach(g=>g.hidden=![...g.querySelectorAll('.tool-tile')].some(x=>!x.hidden));$('#toolkit-status').textContent=count+' of '+cards.length+' tools';$('#toolkit-empty').hidden=count!==0;}
$('#toolkit-search').addEventListener('input',filter);document.querySelectorAll('[data-tool-filter]').forEach(b=>b.addEventListener('click',()=>{category=b.dataset.toolFilter;document.querySelectorAll('[data-tool-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));filter();}));filter();
}
const form=$('#calculator-form');if(!form)return;
const definition=catalog.tools.find(t=>t.id===form.dataset.tool),output=$('#calculator-output'),error=$('#calculator-error'),copy=$('#calculator-copy'),download=$('#calculator-download');
let latest=null,plain='',displayDigits=4;
const fmt=x=>x===null?'N/A':typeof x==='number'?(displayDigits==='full'?String(x):Math.abs(x)!==0&&(Math.abs(x)<Math.pow(10,-displayDigits)||Math.abs(x)>=1e10)?x.toExponential(displayDigits):new Intl.NumberFormat('en-US',{maximumFractionDigits:displayDigits}).format(Object.is(x,-0)?0:x)):String(x);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function richLabel(el,s){const parts=s.split(/(\^-?\d+|\b(?:m2|cm2|km2|ft2|m3)\b)/);for(const p of parts){if(p.startsWith('^'))el.append(node('sup',p.slice(1)));else if(/^(m2|cm2|km2|ft2|m3)$/.test(p)){el.append(document.createTextNode(p.slice(0,-1)),node('sup',p.slice(-1)));}else el.append(document.createTextNode(p));}}
function clear(){latest=null;plain='';$('#calculator-copy-status').textContent='';output.replaceChildren();output.hidden=true;error.hidden=true;error.textContent='';copy.disabled=true;download.disabled=true;}
function setConditionalFields(){const value=k=>form.elements.namedItem(k)?.value;const show=(key,visible)=>{const el=form.elements.namedItem(key);if(!el)return;el.disabled=!visible;el.closest('.calc-field').hidden=!visible;};
 const id=definition.id,solve=value('solve');
 if(id==='pressure-temperature'){show('pressureUnit',value('kind')==='pressure');show('temperatureUnit',value('kind')==='temperature');}
 if(id==='unit-converter')for(const k of ['length','area','volume','mass'])show(k+'Unit',value('kind')===k);
 if(id==='relative-energy')show('name',value('reference')==='named');
 if(id==='text-cleaner')show('hyphens',value('mode')==='pdf');
 if(id==='thermodynamics')for(const [k,s] of [['g','G'],['h','H'],['s','S'],['temperature','T']])show(k,solve!==s);
 if(id==='molarity')for(const k of ['mass','concentration','volume'])show(k,solve!==k);
 if(id==='ideal-gas')for(const [k,s] of [['pressure','P'],['volume','V'],['amount','n'],['temperature','T']])show(k,solve!==s);
 if(id==='dilution'){show('stockVolume',solve==='concentration');show('finalConcentration',solve==='stock');}
 if(id==='reaction-yield'){show('actual',solve!=='actual');show('percent',solve!=='percent');for(const k of ['mmol','ratio','mw'])show(k,solve!=='theoretical');}
 if(id==='equilibrium-constant'){show('g',value('mode')==='K');show('k',value('mode')==='G');}
 if(id==='savings-goal'){show('monthly',solve==='years');show('years',solve==='monthly');}
 if(id==='uncertainty'){show('ua',value('mode')!=='error');show('ub',value('mode')!=='error');}
 if(id==='date-calculator'){show('end',value('mode')==='difference');show('days',value('mode')==='offset');}
}
function getInputs(){const a={};for(const field of definition.fields){const el=form.elements.namedItem(field.key);if(el.disabled)continue;if(field.type==='number'){if(!el.value.trim())throw Error('Enter '+field.label+'.');a[field.key]=el.valueAsNumber;if(!Number.isFinite(a[field.key]))throw Error(field.label+' must be a finite number.');if(field.min!==undefined&&a[field.key]<field.min)throw Error(field.label+' is below the supported minimum.');if(field.max!==undefined&&a[field.key]>field.max)throw Error(field.label+' exceeds the supported maximum.');}else{a[field.key]=el.value;if(field.type==='select'&&!field.options.some(([v])=>v===el.value))throw Error('Choose '+field.label+'.');}}return a;}
const tickFmt=x=>Math.abs(x)>0&&Math.abs(x)<0.001?x.toExponential(1):new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(x);
function drawPlot(plot){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),w=680,h=300;svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('role','img');svg.setAttribute('aria-label',plot.y+' versus '+plot.x);svg.classList.add('calculator-chart');
function elem(tag,attrs,text){const e=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));if(text!==undefined)e.textContent=text;svg.append(e);return e;}
elem('title',{},plot.y+' versus '+plot.x);const all=[...plot.points,...(plot.line||[])],xs=all.map(x=>x[0]),ys=all.map(x=>x[1]);let xmin=Math.min(...xs),xmax=Math.max(...xs),ymin=Math.min(...ys),ymax=Math.max(...ys);if(xmin===xmax){xmin-=1;xmax+=1;}if(ymin===ymax){ymin-=1;ymax+=1;}const xp=x=>70+(x-xmin)/(xmax-xmin)*580,yp=y=>245-(y-ymin)/(ymax-ymin)*210;
elem('path',{d:'M70 25V245H650',fill:'none',stroke:'#a1a1aa'});for(let i=0;i<=4;i++){const x=xmin+(xmax-xmin)*i/4,y=ymin+(ymax-ymin)*i/4;elem('text',{x:xp(x),y:266,'text-anchor':'middle'},tickFmt(x));elem('text',{x:62,y:yp(y)+4,'text-anchor':'end'},tickFmt(y));}
elem('text',{x:360,y:291,'text-anchor':'middle'},plot.x);elem('text',{x:18,y:135,transform:'rotate(-90 18 135)','text-anchor':'middle'},plot.y);
if(plot.line){elem('polyline',{points:plot.line.map(([x,y])=>xp(x)+','+yp(y)).join(' '),fill:'none',stroke:'#6d5bd0','stroke-width':2});for(const [x,y] of plot.points.slice(0,2000))elem('circle',{cx:xp(x),cy:yp(y),r:3,fill:'#33333b'});}
else elem('polyline',{points:plot.points.map(([x,y])=>xp(x)+','+yp(y)).join(' '),fill:'none',stroke:'#6d5bd0','stroke-width':2.5});
return svg;}
function interpret(res){
 const a=getInputs(),m=res.metrics||{},id=definition.id;
 if(id==='relative-energy'){
  const names=(res.rows||[]).filter(row=>row[1]===m['Reference energy']).map(row=>row[0]);
  return 'Reference: '+names.join(', ')+' ('+String(m['Reference energy'])+' '+a.unit+'). Every relative energy is measured from this zero. Positive values lie above the reference.';
 }
 if(id==='dilution'&&a.solve==='stock')return 'Measure '+fmt(m['Stock volume (mL)'])+' mL of stock solution, then add solvent until the total volume reaches '+fmt(a.finalVolume)+' mL. Mix thoroughly. The displayed diluent volume assumes additive volumes.';
 if(id==='dilution')return 'Dilute '+fmt(a.stockVolume)+' mL of stock solution to a final total volume of '+fmt(a.finalVolume)+' mL. The final concentration uses the same unit as your stock concentration.';
 if(id==='compound-interest')return 'Under your assumptions, '+fmt(m['Total contributed'])+' contributed becomes '+fmt(m['Final balance'])+', including '+fmt(m['Growth / interest'])+' in growth or interest. Amounts use the currency you entered.';
 if(id==='boltzmann-population')return 'The populations describe an equilibrium distribution at your chosen temperature. The energy type and degeneracies determine that distribution.';
 if(res.rows)return res.rows.length+' result rows. Values use the units in each column heading. Copy and download retain the full numerical precision.';
 return 'Results use the units shown beside each value. Copy and download retain the full numerical precision.';
}
function energyChart(res){
 const rows=res.rows.slice(0,100),ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),height=50+rows.length*32,max=Math.max(1e-12,...rows.map(r=>Math.abs(r[2])));
 svg.setAttribute('viewBox','0 0 680 '+height);svg.setAttribute('role','img');svg.setAttribute('aria-label','Relative energies by structure');svg.classList.add('calculator-chart');
 const add=(tag,attrs,text)=>{const el=document.createElementNS(ns,tag);for(const [k,v]of Object.entries(attrs))el.setAttribute(k,String(v));if(text!==undefined)el.textContent=text;svg.append(el);return el;};
 add('title',{},'Relative energy comparison');add('text',{x:10,y:20},res.headers[2]);
 rows.forEach((row,i)=>{const y=40+i*32,label=String(row[0]);add('text',{x:10,y:y+14},label.length>22?label.slice(0,21)+'…':label);const width=Math.abs(row[2])/max*180;const bar=add('rect',{x:row[2]<0?390-width:390,y,width:Math.max(1,width),height:18,fill:'#33333b'});const title=document.createElementNS(ns,'title');title.textContent=label+': '+String(row[2]);bar.append(title);add('text',{x:580,y:y+14},fmt(row[2]));});
 if(res.rows.length>100)add('text',{x:10,y:height-8},'Showing the first 100 structures; the table includes all results.');
 return svg;
}
function show(res){output.replaceChildren();
 const control=node('label',undefined,'result-precision');control.append(document.createTextNode('Display precision'));const select=node('select');for(const [value,label]of [['2','2 decimal places'],['4','4 decimal places'],['6','6 decimal places'],['full','Full precision']]){const option=node('option',label);option.value=value;select.append(option);}select.value=String(displayDigits);select.addEventListener('change',()=>{displayDigits=select.value==='full'?'full':Number(select.value);show(res);output.querySelector('select').focus();});control.append(select);output.append(control,node('p',interpret(res),'result-interpretation'));
 if(definition.id==='relative-energy')output.append(energyChart(res));
const entries=Object.entries(res.metrics||{});if(entries.length){const dl=node('dl',undefined,'calculator-metrics');for(const [label,value] of entries){const box=node('div');const dt=node('dt');richLabel(dt,label);box.append(dt,node('dd',fmt(value)));dl.append(box);}output.append(dl);}
 if(res.notice)output.append(node('p',res.notice,'calculator-notice'));
 if(res.plot)output.append(drawPlot(res.plot));
 if(res.diff){const p=node('div',undefined,'text-diff');p.setAttribute('aria-label','Line comparison; plus means added, minus means removed.');res.diff.forEach(([kind,text])=>p.append(node('div',(kind==='added'?'+ ':kind==='removed'?'- ':'  ')+text,'diff-'+kind)));output.append(p);}
 else if(res.text!==undefined){const area=node('textarea');area.className='calculator-text-result';area.readOnly=true;area.value=res.text;area.rows=Math.min(18,Math.max(4,res.text.split('\n').length+1));area.setAttribute('aria-label','Result text');output.append(area);}
 if(res.rows){const wrap=node('div',undefined,'calculator-table-wrap'),table=node('table',undefined,'calculator-table');table.append(node('caption','Calculated results'));const head=node('thead'),tr=node('tr');res.headers.forEach(h=>{const th=node('th');th.scope='col';richLabel(th,h);tr.append(th);});head.append(tr);table.append(head);const body=node('tbody');res.rows.forEach(row=>{const tr=node('tr');row.forEach((v,i)=>tr.append(node('td',definition.id==='relative-energy'&&i===1?String(v):fmt(v))));body.append(tr);});table.append(body);wrap.append(table);output.append(wrap);}
 plain=[...entries.map(([k,v])=>k+'\t'+(v===null?'N/A':String(v))),res.notice||'',res.text||'',res.rows?[res.headers.join('\t'),...res.rows.map(r=>r.map(x=>x===null?'N/A':String(x)).join('\t'))].join('\n'):''].filter(Boolean).join('\n\n');
 output.hidden=false;copy.disabled=false;download.disabled=false;latest=res;
}
function calculate(e){e?.preventDefault();clear();try{setConditionalFields();const res=core.calculate(definition.id,getInputs());show(res);$('#calculator-result-title').focus({preventScroll:true});}catch(e){error.textContent=e.message;error.hidden=false;}}
form.addEventListener('submit',calculate);form.addEventListener('input',()=>{clear();setConditionalFields();});form.addEventListener('change',()=>{clear();setConditionalFields();});
$('#calculator-example').addEventListener('click',()=>{form.reset();setConditionalFields();calculate();});
$('#calculator-clear').addEventListener('click',()=>{clear();form.querySelectorAll('textarea,input').forEach(el=>el.value='');form.querySelector('input,textarea,select')?.focus();});
copy.addEventListener('click',async()=>{if(!latest)return;try{await navigator.clipboard.writeText(plain);$('#calculator-copy-status').textContent='Copied.';}catch{$('#calculator-copy-status').textContent='Copy unavailable. Select the result text or use Download.';}});
download.addEventListener('click',()=>{if(!latest)return;const csv=x=>{let s=String(x??'N/A');if(typeof x==='string'&&/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};let data,mime,name;if(latest.rows){data=[latest.headers,...latest.rows].map(r=>r.map(csv).join(',')).join('\r\n');mime='text/csv;charset=utf-8';name=definition.id+'.csv';}else{data=plain;mime='text/plain;charset=utf-8';name=definition.id+'.txt';}const url=URL.createObjectURL(new Blob([data],{type:mime}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);});
setConditionalFields();
})();


(function(){
'use strict';
const ESC = value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const allowedStyle = new Set(['font-family','font-size','font-weight','font-style','text-decoration','color','background-color','line-height','text-align','padding-left','margin-left','text-indent','width','max-width','height','border','border-collapse','vertical-align']);
let hooked=false;
function safeUrl(value,kind){
 try{const u=new URL(value,location.origin);if(u.protocol==='https:'||(u.origin===location.origin&&u.protocol===location.protocol))return u.href;if(kind==='link'&&u.protocol==='mailto:')return u.href;}catch(_){}return '';
}
function sanitize(html){
 if(!window.DOMPurify)throw new Error('안전한 편집기를 불러오지 못했습니다. 페이지를 새로고침해 주세요.');
 if(!hooked){
  DOMPurify.addHook('afterSanitizeAttributes',node=>{
   if(node.hasAttribute('style')){const clean=[];for(const prop of [...node.style]){const val=node.style.getPropertyValue(prop);if(allowedStyle.has(prop)&&!/(?:url\s*\(|expression|javascript|@import|behavior)/i.test(val))clean.push(prop+':'+val);}if(clean.length)node.setAttribute('style',clean.join(';'));else node.removeAttribute('style');}
   for(const attr of ['href','src','data-public-src'])if(node.hasAttribute(attr)){const u=safeUrl(node.getAttribute(attr),attr==='href'?'link':'media');if(u)node.setAttribute(attr,u);else node.removeAttribute(attr);}
   if(node.tagName==='IFRAME'){const u=node.getAttribute('src')||'';if(!/^https:\/\/(?:www\.)?youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]+(?:\?|$)/.test(u)&&!/^https:\/\/player\.vimeo\.com\/video\/\d+(?:\?|$)/.test(u)){node.remove();return;}node.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');node.setAttribute('loading','lazy');node.setAttribute('referrerpolicy','strict-origin-when-cross-origin');}
   if(node.tagName==='A'){node.setAttribute('rel','noopener noreferrer');}
   if(node.tagName==='IMG'){node.setAttribute('loading','lazy');node.style.maxWidth='100%';}
   if(node.tagName==='VIDEO'){node.setAttribute('controls','');node.setAttribute('preload','metadata');}
   if(node.hasAttribute('data-latex')){node.setAttribute('contenteditable','false');node.classList.add('latex-chip');}
  });hooked=true;
 }
 return DOMPurify.sanitize(html,{ALLOWED_TAGS:['p','div','br','span','strong','b','em','i','u','s','strike','sub','sup','h2','h3','h4','h5','blockquote','pre','code','ul','ol','li','hr','a','img','figure','figcaption','table','thead','tbody','tr','th','td','video','source','iframe','time'],ALLOWED_ATTR:['style','class','href','target','rel','src','alt','title','width','height','colspan','rowspan','controls','preload','loading','referrerpolicy','sandbox','allowfullscreen','contenteditable','data-latex','data-tex','data-media-id','data-public-src','datetime','download'],ALLOW_DATA_ATTR:false});
}
function markdownToHtml(markdown){
 let text=String(markdown).replace(/\r\n?/g,'\n'),fences=[];
 text=text.replace(/^```[^\n]*\n([\s\S]*?)^```\s*$/gm,(_,code)=>{const token='YSCODEBLOCK'+fences.length+'X';fences.push('<pre><code>'+ESC(code.replace(/\n$/,''))+'</code></pre>');return '\n'+token+'\n';});
 const inline=line=>{
  let value=ESC(line);
  value=value.replace(/&lt;(sub|sup)&gt;([\s\S]*?)&lt;\/\1&gt;/g,'<$1>$2</$1>');
  value=value.replace(/`([^`]+)`/g,'<code>$1</code>');
  value=value.replace(/!\[([^\]]*)\]\((https:\/\/[^\s)]+|\/media\/[^\s)]+)\)/g,(_,alt,url)=>'<img src="'+url+'" alt="'+alt+'">');
  value=value.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*|mailto:[^\s)]+)\)/g,(_,label,url)=>'<a href="'+url+'">'+label+'</a>');
  value=value.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>').replace(/\*([^*]+)\*/g,'<em>$1</em>').replace(/~~([^~]+)~~/g,'<s>$1</s>');
  return value;
 };
 const lines=text.split('\n'),output=[];let list=null;
 function closeList(){if(list){output.push('</'+list+'>');list=null;}}
 for(let index=0;index<lines.length;index++){const line=lines[index];let m;
  if((m=/^YSCODEBLOCK(\d+)X$/.exec(line.trim()))){closeList();output.push(fences[Number(m[1])]);continue;}
  if(!line.trim()){closeList();continue;}
  if((m=/^(#{1,4})\s+(.+)$/.exec(line))){closeList();const h=Math.min(m[1].length+1,5);output.push('<h'+h+'>'+inline(m[2])+'</h'+h+'>');continue;}
  if(/^\s*(?:---+|\*\*\*+)\s*$/.test(line)){closeList();output.push('<hr>');continue;}
  if((m=/^\s*(-|\*|\d+\.)\s+(.+)$/.exec(line))){const type=/\d/.test(m[1])?'ol':'ul';if(list!==type){closeList();output.push('<'+type+'>');list=type;}output.push('<li>'+inline(m[2])+'</li>');continue;}
  closeList();
  if((m=/^>\s?(.*)/.exec(line)))output.push('<blockquote>'+inline(m[1])+'</blockquote>');
  else output.push('<p>'+inline(line)+'</p>');
 }
 closeList();return sanitize(output.join('\n'));
}
function htmlToMarkdown(html){
 const doc=new DOMParser().parseFromString(sanitize(html),'text/html');
 function read(node){if(node.nodeType===3)return node.textContent;if(node.nodeType!==1)return '';const text=[...node.childNodes].map(read).join(''),tag=node.tagName.toLowerCase();
 if(node.hasAttribute('data-latex'))return '\\('+node.getAttribute('data-latex')+'\\)';
 if(['p','div','figure'].includes(tag))return text.trim()+'\n\n';
 if(/^h[2-5]$/.test(tag))return '#'.repeat(Number(tag[1])-1)+' '+text+'\n\n';
 if(tag==='br')return '\n';if(tag==='strong'||tag==='b')return '**'+text+'**';if(tag==='em'||tag==='i')return '*'+text+'*';if(tag==='s'||tag==='strike')return '~~'+text+'~~';if(tag==='sub'||tag==='sup')return '<'+tag+'>'+text+'</'+tag+'>';
 if(tag==='pre')return '\n```\n'+node.textContent+'\n```\n\n';if(tag==='code'&&node.parentElement?.tagName!=='PRE')return '`'+text+'`';
 if(tag==='a')return '['+text+']('+node.getAttribute('href')+')';if(tag==='img')return '!['+(node.getAttribute('alt')||'')+']('+node.getAttribute('src')+')';
 if(tag==='li')return '- '+text.trim()+'\n';if(tag==='ul'||tag==='ol')return text+'\n';if(tag==='blockquote')return '> '+text.trim().replace(/\n/g,'\n> ')+'\n\n';if(tag==='hr')return '\n---\n\n';
 if(tag==='table'){return [...node.querySelectorAll('tr')].map((tr,i)=>{const row='| '+[...tr.children].map(td=>td.textContent.replace(/\|/g,'\\|')).join(' | ')+' |';return i===0?row+'\n| '+[...tr.children].map(()=> '---').join(' | ')+' |':row;}).join('\n')+'\n\n';}
 if(tag==='video'||tag==='iframe')return '\n[동영상]('+node.getAttribute('src')+')\n\n';return text;}
 return [...doc.body.childNodes].map(read).join('').replace(/\n{3,}/g,'\n\n').trim();
}
class Editor{
 constructor(surface,source,onChange){this.surface=surface;this.source=source;this.onChange=onChange;this.mode='visual';this.range=null;this.mediaMap=new Map();this.originalFormat='html';this.visualTouched=false;surface.addEventListener('input',()=>{this.visualTouched=true;this.remember();onChange();});source.addEventListener('input',onChange);surface.addEventListener('keyup',()=>this.remember());surface.addEventListener('mouseup',()=>this.remember());document.addEventListener('selectionchange',()=>{const selection=window.getSelection();if(selection&&selection.rangeCount&&this.validRange(selection.getRangeAt(0)))this.remember();});surface.addEventListener('paste',event=>{event.preventDefault();const html=event.clipboardData.getData('text/html');const plain=event.clipboardData.getData('text/plain');this.insertHtml(html?sanitize(html):ESC(plain).replace(/\n/g,'<br>'));});surface.addEventListener('drop',event=>{event.preventDefault();});}

 validRange(range){if(!range)return false;try{return (range.startContainer===this.surface||this.surface.contains(range.startContainer))&&(range.endContainer===this.surface||this.surface.contains(range.endContainer));}catch(_){return false;}}
 insertionRange(){const selection=window.getSelection();if(selection&&selection.rangeCount){const current=selection.getRangeAt(0);if(this.validRange(current))return current.cloneRange();}if(this.validRange(this.range))return this.range.cloneRange();const end=document.createRange();end.selectNodeContents(this.surface);end.collapse(false);return end;}
 remember(){const selection=window.getSelection();if(selection&&selection.rangeCount&&this.validRange(selection.getRangeAt(0)))this.range=selection.getRangeAt(0).cloneRange();else if(!this.validRange(this.range))this.range=null;}
 focus(){const range=this.insertionRange();try{this.surface.focus({preventScroll:true});}catch(_){this.surface.focus();}const selection=window.getSelection();if(selection){try{selection.removeAllRanges();selection.addRange(range);}catch(_){const end=document.createRange();end.selectNodeContents(this.surface);end.collapse(false);selection.removeAllRanges();selection.addRange(end);this.range=end.cloneRange();return end;}}this.range=range.cloneRange();return range;}
 setMedia(media){this.mediaMap=new Map((media||[]).map(item=>[item.id,item]));}
 editableHtml(html){const doc=new DOMParser().parseFromString(sanitize(html),'text/html');for(const node of doc.body.querySelectorAll('[src]')){const value=node.getAttribute('src');const id=/\/media\/([A-Za-z0-9_-]+)$/.exec(new URL(value,location.origin).pathname)?.[1];const item=id&&this.mediaMap.get(id);if(item){node.setAttribute('src',item.privateUrl);node.setAttribute('data-public-src',item.url);}}return doc.body.innerHTML;}
 set(body,format='markdown'){this.mode='visual';this.surface.hidden=false;this.source.hidden=true;this.originalFormat=format;this.originalBody=String(body||'');this.visualTouched=false;this.source.value=body||'';this.surface.innerHTML=this.editableHtml(format==='html'?body:markdownToHtml(body||''));this.range=null;if(this.mode!=='visual')this.switch(this.mode,true);}
 get(){if(this.mode==='markdown')return {body:this.source.value,format:'markdown'};if(this.mode==='html')return {body:sanitize(this.source.value),format:'html'};if(!this.visualTouched&&this.originalFormat==='markdown')return {body:this.originalBody,format:'markdown'};
 const clone=this.surface.cloneNode(true);clone.querySelectorAll('[data-latex]').forEach(node=>{node.replaceChildren(document.createTextNode('\\('+node.getAttribute('data-latex')+'\\)'));node.removeAttribute('class');node.removeAttribute('contenteditable');});clone.querySelectorAll('[data-public-src]').forEach(node=>{node.setAttribute('src',node.getAttribute('data-public-src'));node.removeAttribute('data-public-src');node.removeAttribute('data-media-id');});return {body:sanitize(clone.innerHTML),format:'html'};}
 html(){const value=this.get();return value.format==='html'?sanitize(value.body):markdownToHtml(value.body);}
 switch(mode,initial=false){if(mode===this.mode&&!initial)return true;const data=this.get();let html=data.format==='html'?data.body:markdownToHtml(data.body);
 if(mode==='markdown'&&data.format==='html'&&!initial){if(!confirm('마크다운으로 바꾸면 글꼴·정렬·색상과 일부 삽입 서식이 단순화될 수 있습니다. 계속할까요?'))return false;}
 this.mode=mode;if(mode==='visual'){this.surface.innerHTML=this.editableHtml(html);this.originalFormat=data.format;this.originalBody=data.body;this.visualTouched=false;}else this.source.value=mode==='html'?html:data.format==='markdown'?data.body:htmlToMarkdown(html);
 this.surface.hidden=mode!=='visual';this.source.hidden=mode==='visual';return true;}
 command(name,value){if(this.mode!=='visual'){alert('이 기능은 기본 편집 모드에서 사용할 수 있습니다.');return;}this.focus();document.execCommand('styleWithCSS',false,true);document.execCommand(name,false,value);this.visualTouched=true;this.remember();this.onChange();}
 style(property,value,block=false){if(this.mode!=='visual')return;this.focus();const sel=window.getSelection();if(block){let node=sel.anchorNode?.nodeType===1?sel.anchorNode:sel.anchorNode?.parentElement;while(node&&node!==this.surface&&!/^(P|DIV|H[2-5]|LI|BLOCKQUOTE)$/.test(node.tagName))node=node.parentElement;if(node&&node!==this.surface)node.style.setProperty(property,value);else {if(!this.surface.children.length)this.surface.innerHTML='<p><br></p>';[...this.surface.children].forEach(child=>child.style.setProperty(property,value));}}else if(sel.rangeCount&&!sel.isCollapsed){const span=document.createElement('span');span.style.setProperty(property,value);const range=sel.getRangeAt(0);span.append(range.extractContents());range.insertNode(span);range.selectNodeContents(span);sel.removeAllRanges();sel.addRange(range);}else {const span='<span style="'+property+':'+ESC(value)+'">&#8203;</span>';document.execCommand('insertHTML',false,span);}this.visualTouched=true;this.remember();this.onChange();}

 insertHtml(html){const clean=sanitize(html);if(!clean.trim())return false;if(this.mode==='visual'){
  // Modal dialogs make the underlying contenteditable inert. Close the insert
  // dialog before restoring focus so native insertion and undo work normally.
  const dialog=document.getElementById('insert-dialog');if(dialog&&dialog.open)dialog.close();
  let range=this.focus();if(!this.validRange(range)){range=document.createRange();range.selectNodeContents(this.surface);range.collapse(false);}
  const fallbackRange=range.cloneRange(),before=this.surface.innerHTML;let nativeInserted=false;
  try{nativeInserted=document.execCommand('insertHTML',false,clean);}catch(_){}
  if(this.surface.innerHTML===before&&!nativeInserted){
   // Range insertion also works when a browser refuses execCommand. A stale or
   // external selection never receives content. Missing ranges append at the end.
   range=this.validRange(fallbackRange)?fallbackRange:this.insertionRange();
   if(!this.validRange(range)){range=document.createRange();range.selectNodeContents(this.surface);range.collapse(false);}
   range.deleteContents();const fragment=range.createContextualFragment(clean),last=fragment.lastChild;range.insertNode(fragment);
   const caret=document.createRange();if(last&&this.surface.contains(last))caret.setStartAfter(last);else caret.selectNodeContents(this.surface);caret.collapse(false);
   const selection=window.getSelection();if(selection){selection.removeAllRanges();selection.addRange(caret);}this.range=caret.cloneRange();
  }
  this.visualTouched=true;this.remember();
 }else{const value=this.mode==='html'?clean:htmlToMarkdown(clean);this.source.setRangeText(value,this.source.selectionStart,this.source.selectionEnd,'end');}
 this.onChange();return true;}
 selectedHtml(){if(this.mode!=='visual')return '';const selection=window.getSelection();if(!selection||!selection.rangeCount||!this.surface.contains(selection.anchorNode))return '';const box=document.createElement('div');box.append(selection.getRangeAt(0).cloneContents());return sanitize(box.innerHTML);}
 selectedText(){if(this.mode==='visual'){const selection=window.getSelection();return selection&&this.surface.contains(selection.anchorNode)?selection.toString():'';}return this.source.value.slice(this.source.selectionStart,this.source.selectionEnd);}
 insertMedia(item,image=true){const source=ESC(item.privateUrl),url=ESC(item.url),name=ESC(item.name);this.mediaMap.set(item.id,item);this.insertHtml(image?'<figure><img src="'+source+'" data-public-src="'+url+'" alt="'+name+'"><figcaption>'+name+'</figcaption></figure><p><br></p>':'<p><a href="'+url+'" target="_blank" rel="noopener">'+name+'</a></p>');}
}
window.YoungRichEditor={Editor,sanitize,markdownToHtml,htmlToMarkdown,escape:ESC,safeUrl};
})();
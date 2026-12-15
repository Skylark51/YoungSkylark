(function(){
'use strict';
let B=null,loaded=false;
const X={panel:'content',page:1,pageSize:50,rows:[],total:0,selected:new Map(),categories:[],series:[],config:null,importRows:[],restoreData:null,uploads:new Map(),revenueRows:[]};
const $=id=>document.getElementById(id),E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function n(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
function errorMessage(error){return error?.status===409?'다른 작업에서 내용이 바뀌었습니다. 최신 목록을 다시 불러온 뒤 선택해 주세요.':error?.message||'요청을 처리하지 못했습니다.';}
function message(text,kind='error'){const box=$('ax-message');box.textContent=text||'';box.hidden=!text;box.dataset.level=kind;}
function action(label,fn,cls='secondary'){const b=n('button',cls,label);b.type='button';b.addEventListener('click',async()=>{try{b.disabled=true;await fn();}catch(e){message(errorMessage(e));}finally{b.disabled=false;}});return b;}
function formField(label,id,value='',type='text'){return '<label>'+label+'<input id="'+id+'" type="'+type+'" value="'+E(value)+'"></label>';}
function jsonDownload(value,name){download(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}),name);}
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function date(value){if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});}
function metric(value,suffix=''){return typeof value==='number'&&Number.isFinite(value)?value.toLocaleString('ko-KR',{maximumFractionDigits:2})+suffix:'—';}
function title(text,description){$('ax-title').textContent=text;$('ax-description').textContent=description||'';message('');$('ax-body').replaceChildren();}
function empty(text){return n('p','empty-state',text);}
async function api(path,options){return B.api(path,options);}
function dialog(titleText,html,accept,label='확인'){
 const d=$('ax-dialog');$('ax-dialog-title').textContent=titleText;$('ax-dialog-body').innerHTML=html;$('ax-dialog-error').hidden=true;$('ax-dialog-actions').replaceChildren();
 $('ax-dialog-actions').append(action('취소',()=>d.close()));
 if(accept){const button=n('button','primary',label);button.type='button';button.addEventListener('click',async()=>{try{button.disabled=true;const keep=await accept();if(keep!==false)d.close();}catch(e){$('ax-dialog-error').textContent=errorMessage(e);$('ax-dialog-error').hidden=false;}finally{button.disabled=false;}});$('ax-dialog-actions').append(button);}
 if(!d.open)d.showModal();
}
function panel(name){
 if(!B.canLeave())return false;
 document.querySelectorAll('.admin-panel').forEach(node=>node.hidden=node.id!=='panel-extensions');document.querySelectorAll('#admin-nav button').forEach(button=>button.classList.remove('active'));
 document.querySelector('#admin-nav [data-extension="'+name+'"]')?.classList.add('active');B.externalPanel(name);X.panel=name;return true;
}
async function show(name){
 if(!panel(name))return;
 try{
 if(name==='content')await content();
 else if(name==='calendar')await calendar();
 else if(name==='tags')await tags();
 else if(name==='series')await series();
 else if(['appearance','home','widgets','menus','typography'].includes(name))await appearance(name);
 else if(name==='subscriptions')subscriptions();
 else if(['analytics','post-stats','search-stats'].includes(name))await analytics(name);
 else if(name==='revenue'||name==='efficiency')await revenue(name);
 else if(name==='integrations')await integrations();
 else if(name==='seo')await seo();
 else if(name==='backups')backups();
 else if(name==='audit')await audit();
 else if(name==='uploads')uploadsPanel();
 }catch(e){message(errorMessage(e));}
}
async function resources(){
 const result=await Promise.all([api('/api/admin/categories'),api('/api/admin/series')]);X.categories=result[0].categories||[];X.series=result[1].series||[];
}
function contentFilters(){
 return '<div class="ax-filters"><label>제목·본문 검색<input id="ax-search" type="search" placeholder="검색어를 입력하세요"></label><label>상태<select id="ax-status"><option value="all">모든 상태</option><option value="draft">초안</option><option value="published">발행·예약</option><option value="archived">보관</option></select></label><label>유형<select id="ax-kind"><option value="">전체</option><option value="post">글</option><option value="page">페이지</option><option value="notice">공지</option></select></label><label>카테고리<select id="ax-category"><option value="">전체</option>'+X.categories.map(c=>'<option value="'+E(c.id)+'">'+E(c.name)+'</option>').join('')+'</select></label><label>연재<select id="ax-series"><option value="">전체</option>'+X.series.map(s=>'<option value="'+E(s.id)+'">'+E(s.title)+'</option>').join('')+'</select></label><button id="ax-search-submit" class="primary">검색</button></div>';
}
async function content(){
 title('전체 글 관리','제목·본문 검색, 여러 글 일괄 변경, 복제와 버전 복원을 한곳에서 관리합니다.');
 await resources();const body=$('ax-body');body.innerHTML=contentFilters()+'<div id="ax-content-tools" class="ax-actions"></div><div id="ax-bulk-tools" class="ax-bulk"><span id="ax-selected-count">0개 선택</span><select id="ax-bulk-action"><option value="category">카테고리 변경</option><option value="visibility">공개 범위 변경</option><option value="status">상태 변경</option></select><select id="ax-bulk-value"></select><button id="ax-bulk-submit" class="secondary">선택한 글에 적용</button></div><div id="ax-post-table"></div><div id="ax-post-paging" class="ax-pagination"></div>';
 $('ax-content-tools').append(action('새 글 작성',()=>B.newPost('post'),'primary'),action('HTML·마크다운·JSON 가져오기',importDialog),action('글 전체 내보내기',exportPosts));
 $('ax-search-submit').addEventListener('click',()=>{X.page=1;X.selected.clear();loadContent().catch(e=>message(errorMessage(e)));});
 $('ax-search').addEventListener('keydown',e=>{if(e.key==='Enter')$('ax-search-submit').click();});
 ['ax-status','ax-kind','ax-category','ax-series'].forEach(id=>$(id).addEventListener('change',()=>{X.page=1;X.selected.clear();loadContent().catch(e=>message(errorMessage(e)));}));
 $('ax-bulk-action').addEventListener('change',bulkValues);$('ax-bulk-submit').addEventListener('click',()=>bulk().catch(e=>message(errorMessage(e))));bulkValues();await loadContent();
}
function bulkValues(){const actionName=$('ax-bulk-action').value,select=$('ax-bulk-value');select.replaceChildren();if(actionName==='category'){select.add(new Option('카테고리 해제',''));X.categories.forEach(c=>select.add(new Option(c.name,c.id)));}else if(actionName==='visibility'){[['public','전체 공개'],['private','비공개'],['neighbors','이웃 공개'],['mutual','서로이웃 공개']].forEach(([v,t])=>select.add(new Option(t,v)));}else [['draft','초안으로 이동'],['published','발행'],['archived','보관']].forEach(([v,t])=>select.add(new Option(t,v)));}
async function loadContent(){
 const params=new URLSearchParams({limit:String(X.pageSize),page:String(X.page),status:$('ax-status').value,q:$('ax-search').value.trim()});
 [['kind','ax-kind'],['categoryId','ax-category'],['seriesId','ax-series']].forEach(([key,id])=>{if($(id).value)params.set(key,$(id).value);});
 const data=await api('/api/admin/posts?'+params);X.rows=data.posts||[];X.total=data.total||0;X.selected.clear();renderContent();
}
function renderContent(){
 const host=$('ax-post-table');host.replaceChildren();$('ax-selected-count').textContent=X.selected.size+'개 선택';
 if(!X.rows.length){host.append(empty('조건에 맞는 글이 없습니다.'));$('ax-post-paging').replaceChildren();return;}
 const table=n('table','ax-table');table.innerHTML='<thead><tr><th><input id="ax-select-all" type="checkbox" aria-label="현재 페이지 전체 선택"></th><th>제목</th><th>유형·상태</th><th>수정일</th><th>관리</th></tr></thead>';const tbody=n('tbody');
 X.rows.forEach(post=>{const tr=n('tr'),choose=n('input');choose.type='checkbox';choose.setAttribute('aria-label',post.title+' 선택');choose.checked=X.selected.has(post.id);choose.addEventListener('change',()=>{if(choose.checked)X.selected.set(post.id,post.version);else X.selected.delete(post.id);$('ax-selected-count').textContent=X.selected.size+'개 선택';});const td=n('td');td.append(choose);const name=n('td');const edit=n('button','ax-title-button',post.title||'제목 없음');edit.addEventListener('click',()=>B.openPost(post.id));name.append(edit,n('span','ax-subtle','/posts/'+post.slug));const kind={post:'글',page:'페이지',notice:'공지'}[post.settings?.kind||'post'],state={draft:'초안',published:post.settings?.publishAt&&new Date(post.settings.publishAt)>new Date()?'예약':'발행',archived:'보관'}[post.status]||post.status;const tools=n('td','ax-table-actions');tools.append(action('복제',()=>duplicate(post)),action('수정 이력',()=>revisions(post)));tr.append(td,name,n('td','',kind+' · '+state),n('td','',date(post.updatedAt)),tools);tbody.append(tr);});table.append(tbody);host.append(table);
 $('ax-select-all').addEventListener('change',e=>{X.selected.clear();if(e.target.checked)X.rows.forEach(p=>X.selected.set(p.id,p.version));host.querySelectorAll('tbody input[type=checkbox]').forEach(box=>box.checked=e.target.checked);$('ax-selected-count').textContent=X.selected.size+'개 선택';});
 const paging=$('ax-post-paging');paging.replaceChildren();const pages=Math.max(1,Math.ceil(X.total/X.pageSize));const prev=action('이전',async()=>{X.page--;await loadContent();}),next=action('다음',async()=>{X.page++;await loadContent();});prev.disabled=X.page<=1;next.disabled=X.page>=pages;paging.append(prev,n('span','',X.page+' / '+pages+' · 전체 '+X.total.toLocaleString('ko-KR')+'개'),next);
}
async function bulk(){
 if(!X.selected.size)throw new Error('변경할 글을 선택해 주세요.');const actionName=$('ax-bulk-action').value,value=$('ax-bulk-value').value;
 const actionLabel={category:'카테고리',visibility:'공개 범위',status:'상태'}[actionName];const choice=$('ax-bulk-value').selectedOptions[0].textContent;
 if(!confirm(X.selected.size+'개 글의 '+actionLabel+'를 “'+choice+'”로 바꿀까요?'+(actionName==='status'&&value==='published'?' 선택한 본문이 공개될 수 있습니다.':'')))return;
 await api('/api/admin/posts/bulk',{method:'POST',body:JSON.stringify({ids:[...X.selected.keys()],versions:Object.fromEntries(X.selected),action:actionName,value:value||null})});await B.refreshPosts();await loadContent();message('선택한 글을 변경했습니다.','success');
}
async function duplicate(post){if(!confirm('“'+post.title+'”의 복사본을 초안으로 만들까요?'))return;const {post:copy}=await api('/api/admin/posts/'+encodeURIComponent(post.id)+'/duplicate',{method:'POST',body:JSON.stringify({version:post.version})});await B.refreshPosts();await B.openPost(copy.id);}
async function revisions(post){
 const {revisions:list=[]}=await api('/api/admin/posts/'+encodeURIComponent(post.id)+'/revisions');
 dialog('수정 이력 · '+post.title,'<div id="ax-revision-list"></div>',null);const host=$('ax-revision-list');if(!list.length)host.append(empty('이전에 저장한 버전이 없습니다.'));
 list.forEach(revision=>{const row=n('div','ax-row');row.append(n('div','','버전 '+revision.version+' · '+date(revision.createdAt)));row.append(action('내용 보기',async()=>{const d=await api('/api/admin/posts/'+encodeURIComponent(post.id)+'/revisions/'+encodeURIComponent(revision.id));const snap=d.revision.snapshot;dialog('버전 '+revision.version+' 복원', '<p class="muted">현재 글 버전 '+post.version+'과 비교해 확인한 뒤 복원합니다. 복원 결과는 초안으로 저장됩니다.</p><h3>'+E(snap.title)+'</h3><pre class="ax-source-preview">'+E(snap.body||'')+'</pre>',async()=>{if(!confirm('현재 글을 이 버전으로 복원해 초안으로 저장할까요?'))return false;const result=await api('/api/admin/posts/'+encodeURIComponent(post.id)+'/revisions/'+encodeURIComponent(revision.id)+'/restore',{method:'POST',body:JSON.stringify({version:post.version,confirm:true})});await B.refreshPosts();$('ax-dialog').close();await B.openPost(result.post.id);},'이 버전으로 복원');}));host.append(row);});
}
async function allExport(){
 let cursor='',posts=[],total=0;const seen=new Set();
 do{const data=await api('/api/admin/posts/export?limit=100'+(cursor?'&cursor='+encodeURIComponent(cursor):''));posts.push(...data.posts);total=data.total;cursor=data.nextCursor||'';if(cursor&&seen.has(cursor))throw new Error('목록 페이지가 반복되었습니다. 다시 시도해 주세요.');if(cursor)seen.add(cursor);}while(cursor);return {posts,total};
}
async function exportPosts(){const data=await allExport();jsonDownload({schemaVersion:1,exportedAt:new Date().toISOString(),posts:data.posts},'youngskylark-posts.json');message(data.total+'개 글을 JSON으로 내보냈습니다.','success');}

function chunkPosts(posts,request){const chunks=[];let chunk=[];for(const post of posts){if(new Blob([JSON.stringify(request([post]))]).size>600000)throw new Error('한 글의 요청 크기가 너무 큽니다. 본문 길이를 확인해 주세요.');const candidate=[...chunk,post];if(chunk.length&&(candidate.length>50||new Blob([JSON.stringify(request(candidate))]).size>600000)){chunks.push(chunk);chunk=[];}chunk.push(post);}if(chunk.length)chunks.push(chunk);return chunks;}

function normalizeImport(post,fallback){
 const value={title:String(post.title||fallback||'가져온 초안'),slug:String(post.slug||fallback||'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),body:String(post.body||''),format:post.format==='html'?'html':'markdown',category:['research','publication','article'].includes(post.category)?post.category:'article',excerpt:String(post.excerpt||''),bibliography:String(post.bibliography||''),doi:String(post.doi||''),tags:Array.isArray(post.tags)?post.tags.slice(0,30):[],status:'draft',settings:{...(post.settings||{}),visibility:'private',publishAt:null}};
 delete value.settings.password;delete value.settings.hasPassword;if(value.format==='html')value.body=window.YoungRichEditor.sanitize(value.body);return value;
}
function importDialog(){
 X.importRows=[];dialog('HTML·마크다운·JSON 가져오기','<p class="muted">파일을 읽어 검토한 뒤 비공개 초안으로 가져옵니다. 기존 글을 덮어쓰거나 자동 발행하지 않습니다. 한 번에 최대 50개입니다.</p><input id="ax-import-files" type="file" multiple accept=".html,.htm,.md,.markdown,.json"><div id="ax-import-preview" class="ax-import-preview"></div>',async()=>{
 if(!X.importRows.length)throw new Error('먼저 파일을 선택해 주세요.');document.querySelectorAll('[data-import-slug]').forEach(input=>X.importRows[Number(input.dataset.importSlug)].slug=input.value.trim());if(X.importRows.some(p=>!(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).test(p.slug)))throw new Error('가져올 글의 영문 주소가 필요합니다. 미리보기에서 각 글의 주소를 영문 소문자·숫자·하이픈으로 입력해 주세요.');
 let imported=0;try{for(const posts of chunkPosts(X.importRows,posts=>({posts,mode:'draft'}))){const result=await api('/api/admin/posts/import',{method:'POST',body:JSON.stringify({posts,mode:'draft'})});imported+=result.imported??result.posts?.length??0;}}catch(error){await B.refreshPosts();throw new Error(imported+'개 글을 비공개 초안으로 가져온 뒤 중단되었습니다. '+errorMessage(error)+' 이미 가져온 글을 확인한 뒤 남은 글만 다시 선택해 주세요.');}await B.refreshPosts();await loadContent();message(imported+'개 글을 비공개 초안으로 가져왔습니다.','success');
 },'검토한 초안 가져오기');
 $('ax-import-files').addEventListener('change',async e=>{try{X.importRows=[];for(const file of e.target.files){if(file.size>10*1024*1024)throw new Error('콘텐츠 가져오기 파일은 각각 10MB 이하로 선택해 주세요. 대용량 첨부는 미디어 업로드를 사용합니다.');const text=await file.text(),fallback=file.name.replace(/\.[^.]+$/,'');if(/\.json$/i.test(file.name)){const data=JSON.parse(text),rows=Array.isArray(data)?data:Array.isArray(data.posts)?data.posts:[data];X.importRows.push(...rows.map(p=>normalizeImport(p,fallback)));}else if(/\.html?$/i.test(file.name)){const doc=new DOMParser().parseFromString(text,'text/html');X.importRows.push(normalizeImport({title:doc.querySelector('h1')?.textContent||doc.title||fallback,body:doc.body.innerHTML,format:'html'},fallback));}else X.importRows.push(normalizeImport({title:fallback,body:text,format:'markdown'},fallback));}if(X.importRows.length>50)throw new Error('한 번에 최대 50개 글을 가져올 수 있습니다.');$('ax-import-preview').innerHTML='<table class="ax-table"><thead><tr><th>제목</th><th>주소</th><th>형식</th></tr></thead><tbody>'+X.importRows.map((p,i)=>'<tr><td>'+E(p.title)+'</td><td><input aria-label="'+E(p.title)+' 영문 주소" data-import-slug="'+i+'" value="'+E(p.slug)+'" placeholder="english-post-address"></td><td>'+(p.format==='html'?'HTML':'마크다운')+'</td></tr>').join('')+'</tbody></table>';}catch(error){X.importRows=[];$('ax-dialog-error').textContent=errorMessage(error);$('ax-dialog-error').hidden=false;}});
}

async function calendar(){
 title('예약발행 캘린더','한국 시간 기준으로 예약된 글을 확인하고 바로 편집합니다.');
 const now=new Date(Date.now()+9*3600000);$('ax-body').innerHTML='<div class="ax-filters"><label>표시 월<input id="ax-calendar-month" type="month" value="'+now.toISOString().slice(0,7)+'"></label><button id="ax-calendar-load" class="primary">일정 보기</button></div><div class="ax-calendar-scroll"><div id="ax-calendar" class="ax-calendar"></div></div>';
 async function load(){const month=$('ax-calendar-month').value;if(!/^\d{4}-\d{2}$/.test(month))throw new Error('표시할 월을 선택해 주세요.');const [year,m]=month.split('-').map(Number),last=new Date(Date.UTC(year,m,0)).getUTCDate(),from=month+'-01',to=month+'-'+String(last).padStart(2,'0');const {events=[]}=await api('/api/admin/calendar?from='+from+'&to='+to);const host=$('ax-calendar');$('ax-calendar-empty-note')?.remove();host.replaceChildren();['일','월','화','수','목','금','토'].forEach(day=>host.append(n('div','ax-calendar-weekday',day)));const offset=new Date(year,m-1,1).getDay();for(let i=0;i<offset;i++)host.append(n('div','ax-calendar-empty'));for(let day=1;day<=last;day++){const cell=n('div','ax-calendar-day');cell.append(n('strong','',String(day)));const dateString=month+'-'+String(day).padStart(2,'0');events.filter(event=>{const time=new Date(event.publishAt||event.start);return !Number.isNaN(time.getTime())&&new Date(time.getTime()+9*3600000).toISOString().slice(0,10)===dateString;}).forEach(event=>cell.append(action(event.title,()=>B.openPost(event.id),'ax-calendar-post')));host.append(cell);}if(!events.length){const note=empty('이 달에 예약한 글이 없습니다.');note.id='ax-calendar-empty-note';host.insertAdjacentElement('afterend',note);}}
 $('ax-calendar-load').addEventListener('click',()=>load().catch(e=>message(errorMessage(e))));await load();
}
async function tags(){
 title('태그 관리','전체 태그와 사용 수를 확인하고 오탈자를 병합합니다.');
 const {tags:list=[]}=await api('/api/admin/tags'),host=$('ax-body');if(!list.length){host.append(empty('등록된 태그가 없습니다.'));return;}
 list.forEach(tag=>{const row=n('div','ax-row'),info=n('div');info.append(n('strong','',tag.name),n('span','ax-subtle',tag.count+'개 글'));row.append(info,action('다른 태그로 병합',async()=>{
 dialog('태그 병합',formField('기존 태그','ax-tag-from',tag.name)+formField('새 태그','ax-tag-to')+'<p class="muted">해당 글의 현재 버전을 확인한 뒤 한 번에 변경합니다.</p>',async()=>{const to=$('ax-tag-to').value.trim();if(!to)throw new Error('새 태그를 입력해 주세요.');const current=await taggedVersions(tag.name);await api('/api/admin/tags/merge',{method:'POST',body:JSON.stringify({from:tag.name,to,versions:current})});await tags();},'병합');
 }),action('태그 제거',async()=>{if(!confirm('모든 대상 글에서 “'+tag.name+'” 태그를 제거할까요?'))return;const versions=await taggedVersions(tag.name);await api('/api/admin/tags',{method:'DELETE',body:JSON.stringify({name:tag.name,versions})});await tags();}));host.append(row);});
}
async function taggedVersions(tag){let page=1,versions={},total=0;do{const data=await api('/api/admin/posts?status=all&limit=100&page='+page+'&tag='+encodeURIComponent(tag));for(const post of data.posts||[])versions[post.id]=post.version;total=data.total||0;if(!data.posts?.length)break;page++;}while(Object.keys(versions).length<total);return versions;}
async function series(){
 title('연재·시리즈 관리','연재를 만들고 글 편집 화면에서 연재와 순서를 지정합니다.');await resources();
 $('ax-body').append(action('연재 만들기',()=>seriesDialog(),'primary'));
 const list=n('div','management-list');$('ax-body').append(list);if(!X.series.length)list.append(empty('등록된 연재가 없습니다.'));
 X.series.forEach(item=>{const row=n('div','ax-row'),main=n('div');main.append(n('strong','',item.title),n('span','ax-subtle',item.slug+(item.description?' · '+item.description:'')));row.append(main,action('수정',()=>seriesDialog(item)),action('삭제',async()=>{if(!confirm('연재를 삭제할까요? 연결된 글은 삭제되지 않습니다.'))return;await api('/api/admin/series/'+encodeURIComponent(item.id),{method:'DELETE'});await series();}));list.append(row);});
}
function seriesDialog(item){
 dialog(item?'연재 수정':'연재 만들기',formField('연재 제목','ax-series-title',item?.title||'')+formField('영문 주소','ax-series-slug',item?.slug||'')+formField('설명','ax-series-description',item?.description||'')+formField('표시 순서','ax-series-order',item?.sortOrder||0,'number'),async()=>{const titleValue=$('ax-series-title').value.trim(),slug=$('ax-series-slug').value.trim();if(!titleValue||!slug)throw new Error('제목과 영문 주소를 입력해 주세요.');await api('/api/admin/series'+(item?'/'+encodeURIComponent(item.id):''),{method:item?'PUT':'POST',body:JSON.stringify({title:titleValue,slug,description:$('ax-series-description').value.trim(),sortOrder:Number($('ax-series-order').value)||0})});await series();await refreshPostExtras();},'저장');
}
async function refreshPostExtras(){
 try{await resources();const select=$('ax-post-series');if(select){const prior=select.value;select.replaceChildren(new Option('미지정',''));X.series.forEach(item=>select.add(new Option(item.title,item.id)));select.value=prior;}}catch(_){}
}
function installPostExtras(){
 const details=document.querySelector('.article-details');if(!details||$('ax-post-series'))return;
 const fields=n('div','form-grid ax-post-extra-fields');fields.innerHTML='<label>연재·시리즈<select id="ax-post-series"><option value="">미지정</option></select></label><label>연재 내 순서<input id="ax-post-series-order" type="number" min="0" value="0"></label><label>제작에 쓴 시간 · 분<input id="ax-production-minutes" type="number" min="0" step="1" value="0"></label>';
 details.append(fields);fields.querySelectorAll('input,select').forEach(input=>input.addEventListener('input',B.markDirty));
 window.YoungSkylarkAdminExtensions={postFields:()=>({seriesId:$('ax-post-series')?.value||null,seriesOrder:Math.max(0,Number($('ax-post-series-order')?.value)||0),productionMinutes:Math.max(0,Number($('ax-production-minutes')?.value)||0)})};
 function update(post){const settings=post?.settings||{};if($('ax-post-series'))$('ax-post-series').value=settings.seriesId||'';$('ax-post-series-order').value=settings.seriesOrder||0;$('ax-production-minutes').value=settings.productionMinutes||0;}
 document.addEventListener('youngskylark:post-loaded',event=>update(event.detail?.post));refreshPostExtras().then(()=>update(B.getPost())).catch(e=>message(errorMessage(e)));
 const tools=n('div','ax-editor-extras');tools.append(action('현재 글 수정 이력',()=>{const post=B.getPost();if(!post)throw new Error('먼저 초안을 저장해 주세요.');return revisions(post);}),action('현재 글 복제',()=>{const post=B.getPost();if(!post)throw new Error('먼저 초안을 저장해 주세요.');return duplicate(post);}));document.querySelector('.compose-foot')?.append(tools);
}
async function getConfig(){const data=await api('/api/admin/site-config');X.config=data.config||{};return X.config;}
const widgetNames={popular:'인기 글',comments:'최근 댓글',ad:'광고',subscribe:'구독·RSS',views:'조회수',clocks:'뉴욕·서울 시계',exchange:'USD/KRW 환율',recentlyRead:'최근 읽은 글'};
function widgetPositions(fields){
 const rows=[...fields.querySelectorAll('[data-widget-row]')],enabled=rows.filter(row=>row.querySelector('[data-widget]').checked),preview=fields.querySelector('[data-widget-preview]');
 rows.forEach(row=>{const select=row.querySelector('[data-widget-position]'),index=enabled.indexOf(row);select.replaceChildren();select.disabled=index<0;if(index<0){const option=n('option','','표시 안 함');option.value='';select.append(option);}else enabled.forEach((_,i)=>{const option=n('option','',(i+1)+'번째 칸');option.value=String(i+1);select.append(option);});select.value=index<0?'':String(index+1);});
 if(preview){preview.replaceChildren();enabled.forEach(row=>preview.append(n('li','',widgetNames[row.dataset.widgetRow])));if(!enabled.length)preview.append(n('li','','선택한 위젯이 없어요.'));}
}
function widgetMove(fields,row,position){
 const enabled=[...fields.querySelectorAll('[data-widget-row]')].filter(item=>item.querySelector('[data-widget]').checked),target=enabled[position-1],current=enabled.indexOf(row);
 if(target&&target!==row){if(current<position-1)target.after(row);else target.before(row);}widgetPositions(fields);
}
async function appearance(tab){
 const headings={appearance:'스킨 설정',home:'홈 화면 편집',widgets:'사이드바 설정',menus:'메뉴 관리',typography:'폰트·색상'};
 title(headings[tab]||'꾸미기','설정은 공개 홈페이지 구성에 반영됩니다. 저장한 값으로 사이트를 다시 불러와 확인할 수 있습니다.');
 const config=await getConfig(),host=$('ax-body');host.innerHTML='<div class="ax-tabs">'+Object.entries(headings).map(([key,label])=>'<button type="button" data-config-tab="'+key+'" class="secondary '+(key===tab?'selected':'')+'">'+label+'</button>').join('')+'</div><div id="ax-config-fields" class="surface ax-form"></div>';
 host.querySelectorAll('[data-config-tab]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.configTab)));const fields=$('ax-config-fields');
 if(tab==='appearance')fields.innerHTML=formField('사이트 이름','ax-site-title',config.siteTitle||'Group Resolution')+formField('영문 소개 문구','ax-site-tagline',config.tagline||'')+'<label>콘텐츠 간격<select id="ax-density"><option value="comfortable">여유롭게</option><option value="compact">간결하게</option></select></label>';
 else if(tab==='home'){fields.innerHTML='<label>홈 화면 구성<select id="ax-home-layout"><option value="magazine">매거진형</option><option value="list">목록형</option></select></label><label>추천 글 ID · 한 줄에 하나<textarea id="ax-featured" rows="6">'+E((config.featuredPostIds||[]).join('\n'))+'</textarea></label><p class="muted">아래 선택 버튼에서 공개 발행한 글을 골라 추가할 수 있습니다. 추천 글이 없으면 고정 게시물을 사용합니다.</p><button id="ax-featured-picker" class="secondary">발행한 글에서 선택</button>';$('ax-featured-picker').addEventListener('click',()=>featuredPicker());}
 else if(tab==='widgets'){fields.innerHTML='<p class="muted">표시할 위젯을 선택하고 몇 번째 칸에 둘지 지정해 주세요. 1번째 칸이 가장 위예요. 같은 칸으로 이동하면 다른 위젯은 순서대로 밀려요. 검색은 위, 소개는 아래에 고정돼요. 광고·최근 읽은 글은 표시할 내용이 있을 때 나타나요.</p>'+[...new Set([...(config.sidebarWidgets||[]).filter(key=>widgetNames[key]),...Object.keys(widgetNames)])].map(key=>'<div class="check-row ax-widget-row" data-widget-row="'+key+'"><label><input type="checkbox" data-widget="'+key+'" '+((config.sidebarWidgets||[]).includes(key)?'checked':'')+'>'+widgetNames[key]+'</label><select data-widget-position aria-label="'+widgetNames[key]+' 배치 위치"></select><button type="button" class="secondary" data-widget-up aria-label="'+widgetNames[key]+' 위로">↑</button><button type="button" class="secondary" data-widget-down aria-label="'+widgetNames[key]+' 아래로">↓</button></div>').join('')+'<section class="ax-widget-preview"><h2>위에서부터 배치 순서</h2><ol data-widget-preview aria-live="polite"></ol></section>';widgetPositions(fields);fields.querySelectorAll('[data-widget]').forEach(input=>input.addEventListener('change',()=>widgetPositions(fields)));fields.querySelectorAll('[data-widget-position]').forEach(select=>select.addEventListener('change',()=>widgetMove(fields,select.closest('[data-widget-row]'),Number(select.value))));}
 else if(tab==='menus'){fields.innerHTML='<p class="muted">각 줄을 “표시 이름 | 주소”로 작성합니다. 사이트 내부 경로 또는 HTTPS 주소를 사용할 수 있습니다.</p><textarea id="ax-menu-items" rows="10">'+E((config.menuItems||[]).filter(m=>m.enabled!==false).map(m=>m.label+' | '+m.url).join('\n'))+'</textarea>';}
 else fields.innerHTML='<label>기본 글꼴<select id="ax-font"><option value="system">시스템 고딕</option><option value="serif">세리프</option></select></label>'+formField('강조 색상','ax-accent',config.skin?.accent||'#171719','color');
 fields.querySelectorAll('[data-widget-up],[data-widget-down]').forEach(button=>button.addEventListener('click',()=>{const row=button.closest('[data-widget-row]'),enabled=[...fields.querySelectorAll('[data-widget-row]')].filter(item=>item.querySelector('[data-widget]').checked),index=enabled.indexOf(row);if(index>=0)widgetMove(fields,row,index+1+(button.hasAttribute('data-widget-up')?-1:1));}));
 if($('ax-density'))$('ax-density').value=config.skin?.density||'comfortable';if($('ax-home-layout'))$('ax-home-layout').value=config.homeLayout||'magazine';if($('ax-font'))$('ax-font').value=config.skin?.font||'system';
 fields.append(action('공개 사이트에 저장',async()=>{
 const next=structuredClone(X.config||{});next.skin={...(next.skin||{})};
 if(tab==='appearance'){next.siteTitle=$('ax-site-title').value.trim();next.tagline=$('ax-site-tagline').value.trim();next.skin.density=$('ax-density').value;}
 if(tab==='home'){next.homeLayout=$('ax-home-layout').value;next.featuredPostIds=$('ax-featured').value.split(/\s+/).map(s=>s.trim()).filter(Boolean);}
 if(tab==='widgets')next.sidebarWidgets=[...fields.querySelectorAll('[data-widget]:checked')].map(c=>c.dataset.widget);
 if(tab==='menus')next.menuItems=$('ax-menu-items').value.split('\n').filter(s=>s.trim()).map(line=>{const [label,...urlParts]=line.split('|'),url=urlParts.join('|').trim();if(!label?.trim()||!url)throw new Error('메뉴의 표시 이름과 주소를 | 로 나누어 입력해 주세요.');if(!url.startsWith('/')&&!/^https:\/\//.test(url))throw new Error('메뉴 주소는 / 로 시작하는 내부 경로나 HTTPS 주소여야 합니다.');if(url.startsWith('//'))throw new Error('내부 주소는 / 하나로 시작해 주세요.');return {label:label.trim(),url,enabled:true};});
 if(tab==='typography'){next.skin.font=$('ax-font').value;next.skin.accent=$('ax-accent').value;}
 X.config=(await api('/api/admin/site-config',{method:'PUT',body:JSON.stringify({config:next})})).config;message('공개 사이트 설정을 저장했습니다.','success');
 },'primary'));
}
async function featuredPicker(){
 const {posts=[]}=await api('/api/admin/posts?status=published&limit=50');dialog('추천 글 선택','<div id="ax-featured-options" class="management-list"></div>',null);
 posts.filter(post=>post.settings?.visibility==='public').forEach(post=>{const row=n('div','ax-row');row.append(n('span','',post.title),action('추가',()=>{const values=new Set($('ax-featured').value.split(/\s+/).filter(Boolean));values.add(post.id);$('ax-featured').value=[...values].join('\n');$('ax-dialog').close();}));$('ax-featured-options').append(row);});if(!$('ax-featured-options').children.length)$('ax-featured-options').append(empty('추천할 공개 발행 글이 없습니다.'));
}
function subscriptions(){title('구독 안내','이 사이트의 독자 접근 권한과 이메일 구독은 별도 기능입니다.');$('ax-body').innerHTML='<div class="surface ax-form"><h2>RSS 구독</h2><p>현재 실제로 제공되는 새 글 구독 방식입니다. RSS 리더에서 아래 주소를 사용할 수 있습니다.</p><a href="/feed.xml" target="_blank" rel="noopener">https://youngskylark.com/feed.xml ↗</a><h2>이메일 구독</h2><p class="muted">이메일 발송 서비스 API는 연결되지 않았습니다. 실제 구독 서비스의 주소를 설정하면 방문자에게 해당 링크를 제공합니다. 발송된 것처럼 표시하거나 구독자 수를 만들지 않습니다.</p>'+formField('실제로 운영하는 외부 구독 주소','ax-subscription-url','','url')+'<div id="ax-subscription-save"></div></div>';getConfig().then(config=>$('ax-subscription-url').value=config.subscriptionUrl||'').catch(e=>message(errorMessage(e)));$('ax-subscription-save').append(action('구독 링크 저장',async()=>{const config=await getConfig(),url=$('ax-subscription-url').value.trim();if(url&&!/^https:\/\//.test(url))throw new Error('HTTPS 구독 주소를 입력해 주세요.');await api('/api/admin/site-config',{method:'PUT',body:JSON.stringify({config:{...config,subscriptionUrl:url}})});message('구독 링크를 저장했습니다.','success');},'primary'));}

function table(columns,rows){
 const t=n('table','ax-table');const head=n('thead'),tr=n('tr');columns.forEach(c=>tr.append(n('th','',c.label)));head.append(tr);const body=n('tbody');
 rows.forEach(row=>{const line=n('tr');columns.forEach(c=>line.append(n('td','',c.format?c.format(row[c.key],row):String(row[c.key]??'—'))));body.append(line);});t.append(head,body);return t;
}
function statsControls(){
 return '<div class="ax-filters"><label>기간<select id="ax-stats-period"><option value="day">오늘</option><option value="week">최근 7일</option><option value="month" selected>최근 30일</option><option value="year">올해</option><option value="all">전체</option><option value="custom">직접 지정</option></select></label><label>시작일<input id="ax-stats-from" type="date"></label><label>종료일<input id="ax-stats-to" type="date"></label><label>글 ID · 선택<input id="ax-stats-post" placeholder="개별 글만 보려면 입력"></label><button id="ax-stats-load" class="primary">통계 보기</button></div>';
}
function statsParams(){const p=new URLSearchParams(),period=$('ax-stats-period').value;if(period==='custom'){if(!$('ax-stats-from').value||!$('ax-stats-to').value)throw new Error('시작일과 종료일을 선택해 주세요.');if($('ax-stats-from').value>$('ax-stats-to').value)throw new Error('종료일은 시작일보다 나중이어야 합니다.');p.set('from',$('ax-stats-from').value);p.set('to',$('ax-stats-to').value);}else p.set('period',period);if($('ax-stats-post').value.trim())p.set('postId',$('ax-stats-post').value.trim());return p;}
async function searchKeywords(host,range,postId){
 const section=n('section','surface ax-section');section.setAttribute('aria-label','Google 검색 유입 검색어');
 const content=n('div');content.setAttribute('aria-live','polite');section.append(n('h2','','Google 검색 유입 검색어'),content);host.prepend(section);
 content.append(n('p','muted','검색어 보고서를 불러오는 중…'));
 try{
  const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'}),end=range.to<today?range.to:today;
  const earliest=new Date(Date.parse(end+'T00:00:00Z')-400*86400000).toISOString().slice(0,10),start=range.from>earliest?range.from:earliest;
  if(start>end){content.replaceChildren(empty('선택한 기간은 Search Console 보고 날짜보다 이후입니다. 이전 기간을 선택해 주세요.'));return;}
  const params=new URLSearchParams({service:'search-console',start,end,view:'keywords'});
  if(postId){const {post}=await api('/api/admin/posts/'+encodeURIComponent(postId));if(!post?.slug)throw new Error('선택한 글의 주소를 확인해 주세요.');params.set('page','https://youngskylark.com/posts/'+post.slug);}
  const data=await api('/api/admin/integrations/google/report?'+params);content.replaceChildren();
  content.append(n('p','muted small',start+' ~ '+end+' · Google 웹 검색 · Search Console 날짜 기준 (미국 태평양 시간)'));
  if(start!==range.from||end!==range.to)content.append(n('p','muted small','검색어 조회 기간은 위 날짜로 조정했어요. 한 번에 최대 401일을 조회해요.'));
  if(data.status!=='connected'){
   content.append(empty('Search Console 계정 연결이 필요해요. 연결 후 검색어와 유입된 글을 여기에 표시해요.'),n('p','muted',(data.missing||[]).join(' · ')));
   const link=n('a','','Search Console에서 사이트 확인');link.href='https://search.google.com/search-console?resource_id='+encodeURIComponent('sc-domain:youngskylark.com');link.target='_blank';link.rel='noopener noreferrer';content.append(link);return;
  }
  content.append(n('p','muted small','Google에서 제공한 검색어별 집계예요. 개별 방문자와 연결하지 않으며, 익명화된 검색어는 제외돼요. 최신 날짜는 데이터 반영을 기다릴 수 있어요.'));
  if(data.truncated)content.append(n('p','message','상위 25,000행을 표시하고 있어요. 기간이나 글을 좁히면 더 자세히 확인할 수 있어요.'));
  const rows=(data.rows||[]).map(row=>({...row,query:row.dimensions?.query||'—',page:row.dimensions?.page||'—'}));
  if(!rows.length){content.append(empty('이 기간에 Google이 제공한 검색어 데이터가 없어요.'));return;}
  const label=n('label','ax-form','검색어 또는 유입 페이지 찾기'),input=n('input');input.type='search';label.append(input);const results=n('div'),pages=n('div','ax-pagination');content.append(label,results,pages);let current=1;
  function render(){
   const needle=input.value.trim().toLocaleLowerCase(),filtered=rows.filter(row=>!needle||(row.query+' '+row.page).toLocaleLowerCase().includes(needle)),total=Math.max(1,Math.ceil(filtered.length/50));current=Math.min(current,total);results.replaceChildren();pages.replaceChildren();
   const wrap=n('div','ax-keyword-table');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','검색어별 유입 보고서');
   if(filtered.length){wrap.append(table([{key:'query',label:'검색어'},{key:'page',label:'유입 페이지'},{key:'clicks',label:'클릭',format:v=>metric(v)},{key:'impressions',label:'노출',format:v=>metric(v)},{key:'ctr',label:'클릭률',format:v=>typeof v==='number'?metric(v*100,'%'):'—'},{key:'position',label:'평균 순위',format:v=>metric(v)}],filtered.slice((current-1)*50,current*50)));results.append(wrap);}else results.append(empty('일치하는 검색어 또는 페이지가 없어요.'));
   const previous=action('이전',()=>{current--;render();}),next=action('다음',()=>{current++;render();});previous.disabled=current<=1;next.disabled=current>=total;pages.append(previous,n('span','',metric(filtered.length)+'행 · '+current+' / '+total),next);
  }
  input.addEventListener('input',()=>{current=1;render();});render();
 }catch(error){content.replaceChildren(n('p','message',errorMessage(error)),action('검색어 다시 불러오기',()=>{section.remove();return searchKeywords(host,range,postId);}));}
}
async function analytics(mode){
 title(mode==='post-stats'?'게시물별 통계':mode==='search-stats'?'검색·유입 분석':'방문 통계','수집한 기간의 실제 조회수와 접속 정보를 보여줍니다. 집계 이전 데이터는 추정해 채우지 않습니다.');
 $('ax-body').innerHTML=statsControls()+'<div id="ax-analytics-result"></div>';
 let request=0;
 async function load(){const version=++request,params=statsParams(),stats=await api('/api/admin/stats?'+params),host=$('ax-analytics-result');if(version!==request||!host)return;host.replaceChildren();
 const cards=n('div','dashboard-metrics');[['조회수',stats.views?.periodTotal],['오늘 조회수',stats.views?.today],['추정 방문 기기 · 오늘',stats.visitors?.today],['활성 등록 독자',stats.readersCount]].forEach(([label,value])=>{const c=n('div','dash-metric');c.append(n('span','',label),n('strong','',metric(value)));cards.append(c);});host.append(cards,n('p','muted small','일별 추정 방문 기기는 서로 다른 기기·브라우저를 같은 사람으로 판별하지 않습니다. 시작일: '+date(stats.trackedSince||stats.views?.trackedSince||stats.visitors?.trackedSince)));
 const groups=mode==='post-stats'?[['게시물별 조회수',stats.byPost,[{key:'title',label:'글 제목'},{key:'path',label:'주소'},{key:'views',label:'조회수',format:v=>metric(v)}]],['카테고리별 조회수',stats.byCategory,[{key:'name',label:'카테고리'},{key:'views',label:'조회수',format:v=>metric(v)}]]]:mode==='search-stats'?[['검색엔진',stats.searchEngines,[{key:'name',label:'검색엔진'},{key:'views',label:'조회수',format:v=>metric(v)}]],['외부 유입 주소',stats.referrers,[{key:'host',label:'외부 호스트'},{key:'views',label:'조회수',format:v=>metric(v)}]]]:[['국가별 유입',stats.countries,[{key:'name',label:'국가'},{key:'views',label:'조회수',format:v=>metric(v)}]],['기기별 유입',stats.devices,[{key:'name',label:'기기'},{key:'views',label:'조회수',format:v=>metric(v)}]]];
 groups.forEach(([label,data,cols])=>{const section=n('section','surface ax-section');section.append(n('h2','',label));section.append(Array.isArray(data)&&data.length?table(cols,data):empty('집계된 데이터가 아직 없습니다.'));host.append(section);});
 if(mode==='search-stats')searchKeywords(host,stats.range,params.get('postId'));
 }
 $('ax-stats-load').addEventListener('click',()=>load().catch(e=>message(errorMessage(e))));await load();
}

async function adSettings(){
 const {settings:s={}}=await api('/api/admin/ad-settings');dialog('광고 배치 설정','<p class="muted">실제 애드센스 게시자 ID와 광고 단위 ID를 사용합니다. 저장만으로 계정 승인이나 수익 발생이 보장되지는 않습니다.</p><label class="check-row"><input id="ax-ads-enabled" type="checkbox" '+(s.enabled?'checked':'')+'>사이트 광고 활성화</label>'+formField('게시자 ID · ca-pub-로 시작','ax-ads-client',s.client||'')+[['articleTop','본문 위'],['articleMiddle','본문 중간'],['articleBottom','본문 아래'],['sidebar','사이드바']].map(([key,label])=>formField(label+' 광고 단위 ID','ax-ads-'+key,s.slots?.[key]||'')).join(''),async()=>{const settings={enabled:$('ax-ads-enabled').checked,client:$('ax-ads-client').value.trim(),slots:Object.fromEntries(['articleTop','articleMiddle','articleBottom','sidebar'].map(key=>[key,$('ax-ads-'+key).value.trim()]))};if(settings.enabled&&!/^ca-pub-\d+$/.test(settings.client))throw new Error('실제 애드센스 게시자 ID를 확인해 주세요.');await api('/api/admin/ad-settings',{method:'PUT',body:JSON.stringify({settings})});message('광고 배치 설정을 저장했습니다.','success');},'설정 저장');
}

function parseCsv(text){
 const rows=[];let row=[],cell='',quoted=false;for(let i=0;i<text.length;i++){const c=text[i];if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(cell);cell='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cell);if(row.some(v=>v!==''))rows.push(row);row=[];cell='';}else cell+=c;}if(quoted)throw new Error('CSV 따옴표가 닫히지 않았습니다.');row.push(cell);if(row.some(v=>v!==''))rows.push(row);return rows;
}
const csvCell=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
async function revenue(mode){
 title(mode==='efficiency'?'콘텐츠 효율 분석':'애드센스 수익 관리','직접 가져온 실제 수익만 사용합니다. Google 계정과의 자동 수익 조회는 연결 상태를 별도로 확인합니다.');
 const now=new Date(Date.now()+9*3600000);$('ax-body').innerHTML='<div class="ax-filters"><label>표시 월<input id="ax-revenue-month" type="month" value="'+now.toISOString().slice(0,7)+'"></label><button id="ax-revenue-load" class="primary">조회</button><button id="ax-revenue-import" class="secondary">실제 수익 CSV 가져오기</button></div><div id="ax-revenue-result"></div>';
 async function load(){const month=$('ax-revenue-month').value,[year,m]=month.split('-').map(Number),last=new Date(Date.UTC(year,m,0)).getUTCDate(),data=await api('/api/admin/revenue?from='+month+'-01&to='+month+'-'+String(last).padStart(2,'0')),host=$('ax-revenue-result');host.replaceChildren();
 const cards=n('div','dashboard-metrics');[['월 수익',data.total,'원'],['목표',data.goal,'원'],['목표 달성률',data.progress,'%'],['페이지 RPM',data.pageRPM,'원']].forEach(([label,value,suffix])=>{const c=n('div','dash-metric');c.append(n('span','',label),n('strong','',metric(value,suffix)));cards.append(c);});host.append(cards);
 const progress=n('progress','ax-goal-progress');progress.max=100;if(typeof data.progress==='number')progress.value=Math.max(0,Math.min(100,data.progress));else progress.hidden=true;progress.setAttribute('aria-label','월 수익 목표 달성률');host.append(progress,n('p','muted small',(data.notes||[]).join(' ')||'수익을 아직 가져오지 않은 기간은 —로 표시합니다. 페이지 조회수를 모르면 RPM도 계산하지 않습니다.'));
 const rows=mode==='efficiency'?data.efficiency:data.byCategory,label=mode==='efficiency'?'제작 시간 대비 실제 누적 수익':'카테고리별 실제 수익';
 host.append(n('h2','ax-section-title',label));if(rows?.length)host.append(mode==='efficiency'?table([{key:'title',label:'글'},{key:'productionMinutes',label:'제작 시간 · 분',format:v=>metric(v)},{key:'revenueKRW',label:'수익',format:v=>metric(v,'원')},{key:'revenuePerHour',label:'시간당 수익',format:v=>metric(v,'원')}],rows):table([{key:'name',label:'카테고리'},{key:'revenueKRW',label:'수익',format:v=>metric(v,'원')},{key:'pageViews',label:'페이지 조회수',format:v=>metric(v)},{key:'pageRPM',label:'RPM',format:v=>metric(v,'원')}],rows));else host.append(empty('이 기간의 수익 데이터가 없습니다.'));
 host.append(n('p','muted small','제작 시간은 글 편집기의 참고문헌·글 정보에서 분 단위로 기록합니다. 사이트 전체 수익과 페이지별 수익을 함께 합산하지 않습니다.'));
 }
 $('ax-revenue-result').insertAdjacentElement('beforebegin',action('광고 배치 설정',adSettings));$('ax-revenue-load').addEventListener('click',()=>load().catch(e=>message(errorMessage(e))));$('ax-revenue-import').addEventListener('click',()=>revenueImport(load));await load();
}
function revenueImport(refresh){
 dialog('실제 수익 CSV 가져오기','<p class="muted">애드센스 등에서 내려받은 CSV를 선택한 뒤 실제 열과 통화를 확인합니다. USD는 적용할 원/달러 환율을 직접 입력해야 합니다.</p><input id="ax-revenue-file" type="file" accept=".csv,text/csv"><div id="ax-csv-map" class="ax-form"></div><div id="ax-csv-preview"></div>',async()=>{
 if(!X.revenueRows.length)throw new Error('먼저 CSV 파일을 선택해 주세요.');const indexes={date:Number($('ax-csv-date').value),revenue:Number($('ax-csv-revenue').value),path:Number($('ax-csv-path').value),views:Number($('ax-csv-views').value)},currency=$('ax-csv-currency').value,scope=$('ax-csv-scope').value,rate=Number($('ax-csv-rate').value);
 if(indexes.date<0||indexes.revenue<0)throw new Error('날짜와 수익 열을 지정해 주세요.');if(currency==='USD'&&(!Number.isFinite(rate)||rate<=0))throw new Error('USD 수익에 적용할 실제 원/달러 환율을 입력해 주세요.');
 const normalized=[['date','path','revenue','currency','pageViews','exchangeRate','scope']];
 for(const row of X.revenueRows){let d=(row[indexes.date]||'').trim().replace(/[./]/g,'-').replace(/-$/,'');if(!/^\d{4}-\d{1,2}-\d{1,2}$/.test(d))throw new Error('날짜는 YYYY-MM-DD 형식이어야 합니다. 원본 날짜 열을 확인해 주세요.');d=d.split('-').map((v,i)=>i?String(Number(v)).padStart(2,'0'):v).join('-');const rawMoney=String(row[indexes.revenue]??'').replace(/[$₩,\s]/g,'');if(!rawMoney)throw new Error('수익이 비어 있는 행이 있습니다.');const money=Number(rawMoney);if(!Number.isFinite(money))throw new Error('수익 열에 숫자가 아닌 값이 있습니다.');const path=indexes.path>=0?String(row[indexes.path]||'').trim():'';if(scope==='page'&&!path)throw new Error('페이지별 수익은 페이지 주소 열이 필요합니다.');const views=indexes.views>=0?String(row[indexes.views]??'').replace(/,/g,'').trim():'';if(views!==''&&(!Number.isFinite(Number(views))||Number(views)<0))throw new Error('페이지 조회수 열을 확인해 주세요.');normalized.push([d,path,money,currency,views,currency==='USD'?rate:'',scope]);}
 const csv=normalized.map(row=>row.map(csvCell).join(',')).join('\r\n');if(!confirm((normalized.length-1)+'개 실제 수익 행을 가져올까요? 통화·수익 범위·환율을 확인해 주세요.'))return false;
 const result=await api('/api/admin/revenue/import',{method:'POST',body:JSON.stringify({csv,source:'manual'})});message(result.imported+'개 수익 행을 가져왔습니다.','success');await refresh();
 },'확인한 수익 가져오기');
 $('ax-revenue-file').addEventListener('change',async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>10*1024*1024)throw new Error('CSV는 10MB 이하로 선택해 주세요.');const parsed=parseCsv(await file.text());if(parsed.length<2)throw new Error('제목 행과 데이터 행이 있는 CSV를 선택해 주세요.');const head=parsed.shift();X.revenueRows=parsed;const options='<option value="-1">선택하지 않음</option>'+head.map((name,i)=>'<option value="'+i+'">'+E(name)+'</option>').join('');$('ax-csv-map').innerHTML='<div class="setting-grid">'+[['date','날짜 열'],['revenue','수익 열'],['path','페이지 주소 열 · 선택'],['views','페이지 조회수 열 · 선택']].map(([key,label])=>'<label>'+label+'<select id="ax-csv-'+key+'">'+options+'</select></label>').join('')+'<label>수익 원본 통화<select id="ax-csv-currency"><option value="KRW">KRW · 원</option><option value="USD">USD · 달러</option></select></label><label>수익 범위<select id="ax-csv-scope"><option value="site">사이트 전체</option><option value="page">페이지별</option></select></label>'+formField('USD 적용 환율 · 1달러당 원','ax-csv-rate','','number')+'</div>';for(const [key,pattern]of [['date',/^(date|날짜|일자)$/i],['revenue',/revenue|earnings|수익|금액/i],['path',/path|url|페이지|주소/i],['views',/page.?views|페이지.?조회/i]]){const index=head.findIndex(h=>pattern.test(h));if(index>=0)$('ax-csv-'+key).value=String(index);}$('ax-csv-preview').replaceChildren(table(head.map((label,i)=>({key:i,label})),parsed.slice(0,5)));}catch(error){X.revenueRows=[];$('ax-dialog-error').textContent=errorMessage(error);$('ax-dialog-error').hidden=false;}});
}
async function integrations(){
 title('Google 연동 설정','측정 ID·계정 주소 저장과 실제 API 인증은 구분합니다. 인증 토큰은 이 화면이나 브라우저 저장소에 보관하지 않습니다.');
 const {integrations:data={},config:identifiers={}}=await api('/api/admin/integrations');$('ax-body').innerHTML='<div class="surface ax-form">'+formField('GA4 속성 ID','ax-ga4-property',identifiers.ga4PropertyId||'')+formField('GA4 측정 ID · G-로 시작','ax-ga4-measurement',identifiers.ga4MeasurementId||'')+formField('Search Console 사이트 주소','ax-gsc-site',identifiers.gscSiteUrl||'https://youngskylark.com/')+formField('애드센스 계정 ID','ax-adsense-account',identifiers.adsenseAccountId||'')+'<div id="ax-integration-status"></div><div id="ax-integration-save"></div></div>';
 const status=$('ax-integration-status');[['ga4','GA4'],['searchConsole','Search Console'],['adsense','애드센스']].forEach(([key,name])=>status.append(n('p','muted',name+' · '+({not_connected:'미연결',ready:'인증 설정 준비됨',connected:'연결됨'}[data[key]?.status]||'자동 API 인증 미연결'))));
 $('ax-integration-save').append(action('설정 저장',async()=>{await api('/api/admin/integrations',{method:'PUT',body:JSON.stringify({ga4PropertyId:$('ax-ga4-property').value.trim(),ga4MeasurementId:$('ax-ga4-measurement').value.trim(),gscSiteUrl:$('ax-gsc-site').value.trim(),adsenseAccountId:$('ax-adsense-account').value.trim()})});message('연동 정보를 저장했습니다. API 자동 조회는 별도 인증 상태에 따릅니다.','success');},'primary'));
}
async function seo(){
 title('SEO 설정','대표 주소·사이트맵·검색 설명을 관리하고 검색 등록 상태를 확인합니다.');
 const config=await getConfig();$('ax-body').innerHTML='<div class="surface ax-form">'+formField('기본 검색 제목','ax-seo-title',config.seo?.title||config.siteTitle||'Group Resolution')+'<label>기본 검색 설명<textarea id="ax-seo-description" rows="3">'+E(config.seo?.description||'')+'</textarea></label>'+formField('Google 사이트 소유권 확인 메타 값 · 선택','ax-seo-verification',config.seo?.googleSiteVerification||'')+'<p><a href="/sitemap.xml" target="_blank" rel="noopener">사이트맵 열기 ↗</a> · <a href="/robots.txt" target="_blank" rel="noopener">robots.txt 확인 ↗</a></p><p class="muted">대표 주소는 https://youngskylark.com입니다. 메타 값 저장만으로 Google 계정의 소유권 확인이나 검색 상위 노출이 완료되지는 않습니다.</p><div id="ax-seo-save"></div></div>';
 $('ax-seo-save').append(action('검색 설정 저장',async()=>{const next={...config,seo:{...(config.seo||{}),title:$('ax-seo-title').value.trim(),description:$('ax-seo-description').value.trim(),googleSiteVerification:$('ax-seo-verification').value.trim()}};await api('/api/admin/site-config',{method:'PUT',body:JSON.stringify({config:next})});message('검색 설정을 저장했습니다.','success');},'primary'));
}
async function audit(){
 title('콘텐츠 점검','제목·설명·이미지 대체 텍스트 등 서버에서 확인한 항목을 표시합니다. 외부 링크의 실시간 상태와는 구분합니다.');
 const body=$('ax-body');let cursor='';const host=n('div','management-list'),more=action('다음 점검 항목',load);body.append(host,more);
 async function load(){const data=await api('/api/admin/audit?limit=50'+(cursor?'&cursor='+encodeURIComponent(cursor):''));for(const item of data.items||[]){const row=n('div','ax-row'),main=n('div');main.append(n('strong','',item.title||item.url),n('span','ax-subtle',(item.issues||[]).join(' · ')||'확인한 항목에 문제가 없습니다.'));row.append(main,action('글 편집',()=>B.openPost(item.id)));host.append(row);}cursor=data.nextCursor||'';more.disabled=!cursor;if(!host.children.length)host.append(empty('점검할 글이 없습니다.'));}await load();
}
function backups(){
 title('백업·복원','전체 글과 첨부파일 목록을 내보내고, 복원 계획을 먼저 확인합니다. 복원한 글은 초안으로 저장됩니다.');
 $('ax-body').innerHTML='<div class="surface ax-form"><h2>백업 만들기</h2><p>게시글·설정과 첨부파일 메타데이터를 JSON으로 내보냅니다. 첨부파일 바이너리는 JSON에 포함하지 않습니다. 원본까지 보관하려면 전체 백업 ZIP을 사용하세요. 일반 ZIP 다운로드는 약 100MB 이하 자료에 적합합니다. 더 큰 백업은 데스크톱 Chrome·Edge의 대용량 ZIP 직접 저장을 사용하세요. ZIP을 풀면 콘텐츠 JSON과 첨부파일 원본을 얻습니다. 현재 자동 복원은 추출한 JSON의 글만 지원하며 파일 ID 재연결은 자동 처리하지 않습니다.</p><div id="ax-backup-actions" class="ax-actions"></div><h2>복원하기</h2><p class="muted">글 본문만 자동 복원합니다. 백업에 보존한 카테고리·연재·꾸미기·서식은 기존 운영 설정에 자동 덮어쓰지 않습니다. 먼저 변경 계획을 확인하고, 기존 글은 현재 버전과 별도 확인이 필요합니다.</p><input id="ax-restore-file" type="file" accept=".json"><label class="check-row"><input id="ax-restore-overwrite" type="checkbox">기존 ID의 글 덮어쓰기를 계획에 포함</label><div id="ax-restore-actions" class="ax-actions"></div><div id="ax-restore-plan"></div></div>';
 $('ax-backup-actions').append(action('첨부파일 포함 전체 백업 ZIP',async()=>{if(!window.YoungSkylarkBackup?.export)throw new Error('백업 모듈을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.');await window.YoungSkylarkBackup.export({api,onProgress:text=>message(text,'success')});},'primary'),action('대용량 ZIP 직접 저장',async()=>{if(!window.YoungSkylarkBackup?.export)throw new Error('백업 모듈을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.');await window.YoungSkylarkBackup.export({api,preferFileSystem:true,onProgress:text=>message(text,'success')});}),action('글·설정·첨부 목록 JSON',async()=>{let cursor='',backup=null;do{const data=await api('/api/admin/backup?limit=100'+(cursor?'&cursor='+encodeURIComponent(cursor):''));if(!backup)backup={...data.backup,posts:[],media:[],downloadManifest:[]};backup.posts.push(...data.backup.posts);if(!backup.media.length){backup.media.push(...(data.backup.media||[]));backup.downloadManifest.push(...(data.backup.downloadManifest||[]));backup.mediaNextCursor=data.mediaNextCursor||data.backup.mediaNextCursor||'';}cursor=data.nextCursor||'';}while(cursor);let mediaCursor=backup.mediaNextCursor||'';const seenMedia=new Set();while(mediaCursor){if(seenMedia.has(mediaCursor))throw new Error('첨부 목록 페이지가 반복되어 백업을 중단했습니다.');seenMedia.add(mediaCursor);const data=await api('/api/admin/media?limit=200&cursor='+encodeURIComponent(mediaCursor));for(const item of data.media||[]){if(!backup.media.some(m=>m.id===item.id)){backup.media.push(item);backup.downloadManifest.push({id:item.id,name:item.name,url:item.privateUrl,storage:item.storage});}}mediaCursor=data.nextCursor||'';}delete backup.mediaNextCursor;jsonDownload(backup,'youngskylark-backup.json');message('글과 첨부파일 다운로드 목록을 내보냈습니다. 첨부파일 원본도 별도로 보관해 주세요.','success');}),action('글만 내보내기',exportPosts));
 $('ax-restore-file').addEventListener('change',async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>50*1024*1024)throw new Error('복원 JSON은 50MB 이하로 선택해 주세요.');const data=JSON.parse(await file.text());if(!Array.isArray(data.posts))throw new Error('posts 배열이 있는 백업 파일을 선택해 주세요.');X.restoreData=data;$('ax-restore-plan').textContent=data.posts.length+'개 글이 있는 백업입니다. “복원 계획 확인”을 눌러 검토해 주세요.';}catch(e){X.restoreData=null;message(errorMessage(e));}});
 $('ax-restore-actions').append(action('복원 계획 확인',async()=>{
 if(!X.restoreData)throw new Error('먼저 백업 파일을 선택해 주세요.');const overwrite=$('ax-restore-overwrite').checked,current=await allExport(),versions=Object.fromEntries(current.posts.map(p=>[p.id,p.version]));
 const chunks=chunkPosts(X.restoreData.posts,posts=>({posts,mode:'dry-run',confirm:true,versions:Object.fromEntries(posts.filter(p=>versions[p.id]!==undefined).map(p=>[p.id,versions[p.id]])),overwrite}));
 if(!chunks.length)throw new Error('복원할 글이 없습니다.');
 const requests=chunks.map(posts=>({posts,mode:'dry-run',confirm:true,versions:Object.fromEntries(posts.filter(p=>versions[p.id]!==undefined).map(p=>[p.id,versions[p.id]])),overwrite}));const plans=[];let canApply=true;for(const request of requests){const result=await api('/api/admin/restore',{method:'POST',body:JSON.stringify(request)});plans.push(...result.plan);canApply=canApply&&result.canApply;}$('ax-restore-plan').replaceChildren(table([{key:'title',label:'글'},{key:'action',label:'계획',format:v=>({create:'새 초안 생성',update:'기존 글을 초안으로 복원',conflict:'충돌'}[v]||v)}],plans));
 if(canApply){$('ax-restore-plan').append(action('확인한 계획으로 복원',async()=>{if(!confirm('검토한 '+plans.length+'개 글을 초안으로 복원할까요?'+(overwrite?' 기존 글 변경이 포함됩니다.':'')+' 여러 요청으로 진행되며 중간 오류 시 완료한 요청은 유지됩니다.'))return;let restored=0;try{for(const request of requests){const applied=await api('/api/admin/restore',{method:'POST',body:JSON.stringify({...request,mode:'apply'})});restored+=applied.restored;message(restored+'개 글을 복원했습니다.','success');}}catch(error){throw new Error(restored+'개 글을 복원한 뒤 중단되었습니다. '+errorMessage(error)+' 최신 백업과 현재 글 목록으로 다시 계획을 확인해 주세요.');}await B.refreshPosts();$('ax-restore-plan').replaceChildren(empty(restored+'개 글을 초안으로 복원했습니다.'));},'primary'));}else $('ax-restore-plan').append(n('p','message','충돌이 있어 이 계획을 적용할 수 없습니다. 선택이나 원본 파일을 확인해 주세요.'));
 },'primary'));
}

const uploadPrefix='youngskylark.upload.resume.';
const uploadLimit=1073741824;
async function fingerprint(file){const value=file.name+'\n'+file.size+'\n'+file.lastModified;const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');}
function mimeFor(file){const ext=file.name.split('.').pop().toLowerCase();return {pdf:'application/pdf',csv:'text/csv',txt:'text/plain',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',zip:'application/zip',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',mp3:'audio/mpeg',wav:'audio/wav',mp4:'video/mp4',ics:'text/calendar'}[ext]||file.type||'application/octet-stream';}
function sizeText(bytes){return bytes>=1073741824?(bytes/1073741824).toFixed(2)+'GiB':bytes>=1048576?(bytes/1048576).toFixed(1)+'MiB':(bytes/1024).toFixed(1)+'KiB';}
function uploadSlot(){const dialog=document.getElementById('insert-dialog');if(dialog?.open)return document.getElementById('insert-content');return $('ax-upload-queue');}
function drawUpload(job){
 if(!job.node){job.node=n('section','ax-upload-card');job.node.setAttribute('aria-label',job.file.name+' 업로드');job.title=n('strong','',job.file.name);job.info=n('p','ax-subtle','');job.progress=n('progress');job.progress.max=job.file.size;job.progress.setAttribute('aria-label','파일 업로드 진행률');job.buttons=n('div','ax-actions');job.node.append(job.title,job.info,job.progress,job.buttons);uploadSlot().append(job.node);}
 const state={preparing:'업로드 준비',uploading:'전송 중',paused:'중단됨 · 재개 가능',failed:'실패 · 재개 가능',completing:'저장 완료 처리 중',completed:'완료',cancelled:'취소됨'}[job.state]||job.state;
 job.info.textContent=state+' · '+sizeText(Math.min(job.loaded||0,job.file.size))+' / '+sizeText(job.file.size);job.progress.value=Math.min(job.loaded||0,job.file.size);job.buttons.replaceChildren();
 if(job.state==='uploading')job.buttons.append(action('중단',()=>{job.paused=true;job.xhr?.abort();}));
 if(job.state==='paused'||job.state==='failed')job.buttons.append(action('재개',async()=>{try{const media=await runUpload(job);await B.refreshMedia();message('업로드를 완료했습니다. 미디어 보관함에서 파일을 선택해 주세요.','success');return media;}catch(error){message(errorMessage(error));}},'primary'));
 if(!['completed','cancelled'].includes(job.state))job.buttons.append(action('업로드 취소',async()=>{if(!confirm('이 미완료 업로드를 취소하고 전송한 부분을 정리할까요?'))return;job.cancelled=true;job.xhr?.abort();if(job.id)await api('/api/admin/uploads/'+encodeURIComponent(job.id),{method:'DELETE',body:'{}'});try{localStorage.removeItem(uploadPrefix+job.fingerprint);}catch(_){}job.state='cancelled';drawUpload(job);}));
 if(job.state==='completed'||job.state==='cancelled')job.buttons.append(action('닫기',()=>{job.node.remove();X.uploads.delete(job.key);}));
}
async function partRequest(job,partNumber,blob,baseLoaded){
 return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();job.xhr=xhr;const url='/api/admin/uploads/'+encodeURIComponent(job.id)+'/parts/'+partNumber;xhr.open('PUT',url);xhr.withCredentials=true;xhr.timeout=180000;xhr.setRequestHeader('Content-Type','application/octet-stream');xhr.setRequestHeader('X-CSRF-Token',B.csrfHeaders()['X-CSRF-Token']);xhr.responseType='json';xhr.upload.onprogress=event=>{if(event.lengthComputable){job.loaded=baseLoaded+event.loaded;drawUpload(job);}};
 xhr.onload=()=>{job.xhr=null;if(xhr.status>=200&&xhr.status<300)resolve(xhr.response);else{const error=new Error(xhr.response?.error||'파일 조각 전송을 완료하지 못했습니다. 잠시 후 재개할 수 있습니다.');error.status=xhr.status;reject(error);}};
 xhr.onerror=()=>{job.xhr=null;reject(new Error('네트워크가 끊겼습니다. 업로드 관리에서 재개할 수 있습니다.'));};xhr.ontimeout=()=>{job.xhr=null;reject(new Error('전송 시간이 초과되었습니다. 업로드 관리에서 재개할 수 있습니다.'));};xhr.onabort=()=>{job.xhr=null;const error=new Error(job.cancelled?'업로드를 취소했습니다.':'업로드를 중단했습니다. 업로드 관리에서 재개할 수 있습니다.');error.code=job.cancelled?'cancelled':'paused';reject(error);};xhr.send(blob);});
}
async function runUpload(job){
 if(job.running)throw new Error('이미 전송 중인 파일입니다.');job.running=true;job.paused=false;job.cancelled=false;job.state='preparing';drawUpload(job);
 try{
 let info;
 if(job.id){try{info=await api('/api/admin/uploads/'+encodeURIComponent(job.id));}catch(error){if(error.status!==404&&error.status!==410)throw error;try{localStorage.removeItem(uploadPrefix+job.fingerprint);}catch(_){}job.id=null;}}if(!job.id){info=await api('/api/admin/uploads',{method:'POST',body:JSON.stringify({name:job.file.name,mime:mimeFor(job.file),size:job.file.size})});job.id=info.upload.id;try{localStorage.setItem(uploadPrefix+job.fingerprint,job.id);}catch(_){}}
 const descriptor=info.upload;if(descriptor.size!==job.file.size||descriptor.name!==job.file.name)throw new Error('재개하려는 파일이 원래 파일과 다릅니다. 같은 파일을 선택해 주세요.');
 const parts=new Map((info.parts||[]).map(part=>[part.partNumber,part])),partSize=descriptor.partSize||8388608,totalParts=descriptor.totalParts||Math.ceil(job.file.size/partSize);let loaded=[...parts.values()].reduce((sum,p)=>sum+(Number(p.size)||0),0);
 job.state='uploading';job.loaded=loaded;drawUpload(job);
 for(let partNumber=1;partNumber<=totalParts;partNumber++){
 if(job.paused||job.cancelled){const err=new Error(job.cancelled?'업로드를 취소했습니다.':'업로드를 중단했습니다.');err.code=job.cancelled?'cancelled':'paused';throw err;}
 if(parts.has(partNumber))continue;const chunk=job.file.slice((partNumber-1)*partSize,Math.min(partNumber*partSize,job.file.size));await partRequest(job,partNumber,chunk,loaded);loaded+=chunk.size;job.loaded=loaded;drawUpload(job);
 }
 job.state='completing';drawUpload(job);const complete=await api('/api/admin/uploads/'+encodeURIComponent(job.id)+'/complete',{method:'POST',body:'{}'});job.state='completed';job.loaded=job.file.size;try{localStorage.removeItem(uploadPrefix+job.fingerprint);}catch(_){}drawUpload(job);return complete.media;
 }catch(error){job.state=error.code==='cancelled'?'cancelled':error.code==='paused'?'paused':'failed';if(error.code==='storage_not_configured'||error.status===503){error.message='대용량 R2 저장소가 아직 연결되지 않았습니다. 설정을 확인한 뒤 다시 시도해 주세요.';}drawUpload(job);throw error;}
 finally{job.running=false;}
}
async function upload(file){
 if(!file||file.size<=0)throw new Error('내용이 있는 파일을 선택해 주세요.');if(file.size>uploadLimit)throw new Error('파일당 최대 1GiB까지 올릴 수 있습니다.');const fp=await fingerprint(file);let existingId;try{existingId=localStorage.getItem(uploadPrefix+fp);}catch(_){}
 if(existingId&&!confirm('같은 파일의 미완료 업로드가 있습니다. 전송한 부분부터 재개할까요?'))throw new Error('재개를 취소했습니다. 업로드 관리에서 미완료 업로드를 정리할 수 있습니다.');
 const key=fp+'-'+Date.now(),job={key,fingerprint:fp,id:existingId||null,file,state:'preparing',loaded:0,running:false};X.uploads.set(key,job);
 try{return await runUpload(job);}catch(error){if((error.code==='storage_not_configured'||error.status===503)&&file.size<=1048576&&!existingId){const form=new FormData();form.append('file',file);const small=await api('/api/admin/media',{method:'POST',body:form});job.state='completed';job.loaded=file.size;drawUpload(job);return small.media;}throw error;}
}
function uploadsPanel(){
 title('미디어·대용량 업로드','최대 1GiB 파일을 8MiB씩 전송합니다. 미완료 전송은 같은 파일을 다시 선택해 재개할 수 있습니다.');
 $('ax-body').innerHTML='<div class="surface ax-form"><label class="primary file-button">파일 선택<input id="ax-large-file" type="file" hidden></label><p class="muted">PDF·압축파일·문서·엑셀·프레젠테이션·이미지·음성·MP4 등을 지원합니다. 실제 지원 형식과 용량은 서버가 검증합니다. HTML·SVG는 첨부로 받지 않습니다.</p><p class="muted">브라우저에는 재개용 업로드 ID와 파일 식별 해시만 보관합니다. 파일 내용·인증 토큰·비밀번호는 저장하지 않습니다. 다른 기기로 옮기면 같은 재개 정보가 자동 전달되지 않습니다.</p><div id="ax-storage-usage" class="muted" role="status">저장소 사용량 확인 중…</div><div id="ax-upload-panel-jobs"></div><div id="ax-resume-list"></div></div>';
 api('/api/admin/uploads').then(data=>{const usage=data.usage||{},limits=data.limits||{};const info=$('ax-storage-usage');if(info)info.textContent='저장한 파일 '+(typeof usage.completedBytes==='number'?sizeText(usage.completedBytes+Number(usage.legacyBytes||0)):'—')+' · 미완료 전송 예약 '+(typeof usage.reservedBytes==='number'?sizeText(usage.reservedBytes):'—')+' · 앱 저장 한도 '+(typeof limits.storageBudgetBytes==='number'?sizeText(limits.storageBudgetBytes):'—');}).catch(error=>{const info=$('ax-storage-usage');if(info)info.textContent=errorMessage(error);});
 for(const job of X.uploads.values())$('ax-upload-panel-jobs').append(job.node);
 $('ax-large-file').addEventListener('change',async event=>{const file=event.target.files[0];if(!file)return;try{await upload(file);await B.refreshMedia();message('파일을 저장했습니다. 기존 미디어 보관함에서 첨부할 수 있습니다.','success');}catch(error){message(errorMessage(error));}event.target.value='';});
 let keys=[];try{keys=Object.keys(localStorage).filter(key=>key.startsWith(uploadPrefix));}catch(_){}
 if(keys.length){$('ax-resume-list').append(n('h2','','미완료 업로드'));for(const key of keys){const id=localStorage.getItem(key),row=n('div','ax-row');row.append(n('span','','업로드 '+id.slice(0,8)+' · 같은 파일을 위에서 다시 선택해 재개'),action('미완료 전송 취소',async()=>{if(!confirm('이 미완료 업로드를 취소하고 전송한 부분을 정리할까요?'))return;await api('/api/admin/uploads/'+encodeURIComponent(id),{method:'DELETE',body:'{}'});localStorage.removeItem(key);row.remove();}));$('ax-resume-list').append(row);}}
}
async function googleReports(){
 dialog('Google 실제 보고서','<div class="ax-form"><label>서비스<select id="ax-google-service"><option value="ga4">GA4 방문 보고서</option><option value="search-console">Search Console 검색 보고서</option><option value="adsense">애드센스 수익 보고서</option></select></label>'+formField('시작일','ax-google-start','','date')+formField('종료일','ax-google-end','','date')+'<div id="ax-google-result"></div></div>',async()=>{
 const service=$('ax-google-service').value,start=$('ax-google-start').value,end=$('ax-google-end').value;if(!start||!end||start>end)throw new Error('올바른 시작일과 종료일을 선택해 주세요.');
 const data=await api('/api/admin/integrations/google/report?'+new URLSearchParams({service,start,end})),host=$('ax-google-result');host.replaceChildren();
 if(data.status!=='connected'){host.append(n('p','message',data.message||'이 서비스의 API 인증이 연결되지 않았습니다.'));if(data.missing?.length)host.append(n('p','muted','필요한 서버 연결 항목: '+data.missing.join(', ')));return false;}
 const rows=data.rows||[];if(!rows.length)host.append(empty('선택한 기간에 조회된 데이터가 없습니다.'));
 else if(service==='ga4')host.append(table([{key:'date',label:'날짜'},{key:'page',label:'페이지'},{key:'country',label:'국가'},{key:'device',label:'기기'},{key:'views',label:'조회수',format:v=>metric(v)},{key:'users',label:'사용자',format:v=>metric(v)}],rows.map(row=>({date:row.dimensions?.date,page:row.dimensions?.pagePath,country:row.dimensions?.country,device:row.dimensions?.deviceCategory,views:row.metrics?.screenPageViews,users:row.metrics?.totalUsers}))));
 else if(service==='search-console')host.append(table([{key:'date',label:'날짜'},{key:'page',label:'페이지'},{key:'query',label:'검색어'},{key:'clicks',label:'클릭',format:v=>metric(v)},{key:'impressions',label:'노출',format:v=>metric(v)},{key:'position',label:'평균 순위',format:v=>metric(v)}],rows));
 else host.append(table([{key:'date',label:'날짜'},{key:'pageUrl',label:'페이지'},{key:'estimatedEarnings',label:'예상 수익 · 원',format:v=>metric(v)},{key:'pageViews',label:'조회수',format:v=>metric(v)},{key:'pageRpm',label:'페이지 RPM',format:v=>metric(v)}],rows));
 return false;
 },'실제 보고서 조회');
 const today=new Date().toISOString().slice(0,10),start=new Date(Date.now()-29*86400000).toISOString().slice(0,10);$('ax-google-start').value=start;$('ax-google-end').value=today;
}
function installCategoryHierarchy(){
 const button=document.getElementById('new-category');if(!button)return;
 // Existing category editing remains available. This separate editor manages
 // parent relationships and sort order without replacing the original dialog.
 const toolbar=n('div','ax-actions');toolbar.append(action('카테고리 계층·순서 관리',async()=>{await resources();dialog('카테고리 계층·순서','<div id="ax-category-hierarchy" class="ax-form"></div>',null);const host=$('ax-category-hierarchy');X.categories.forEach(c=>{const row=n('div','ax-row'),main=n('div');main.append(n('strong','',c.name));row.append(main,action('계층·순서 수정',()=>{dialog(c.name+' 설정','<label>상위 카테고리<select id="ax-parent-id"><option value="">최상위</option>'+X.categories.filter(parent=>parent.id!==c.id).map(parent=>'<option value="'+E(parent.id)+'" '+(parent.id===c.parentId?'selected':'')+'>'+E(parent.name)+'</option>').join('')+'</select></label>'+formField('표시 순서','ax-category-order',c.sortOrder||0,'number'),async()=>{await api('/api/admin/categories/'+encodeURIComponent(c.id),{method:'PUT',body:JSON.stringify({name:c.name,slug:c.slug,description:c.description||'',parentId:$('ax-parent-id').value||null,sortOrder:Number($('ax-category-order').value)||0})});await B.refreshCategories();message('카테고리 계층과 순서를 저장했습니다.','success');},'저장');}));host.append(row);});}));button.closest('.panel-title').insertAdjacentElement('afterend',toolbar);
}
function groupedMenu(){
 const nav=$('admin-nav'),old=new Map([...nav.querySelectorAll('button[data-panel]')].map(button=>[button.dataset.panel,button]));
 const groups=[
 ['콘텐츠 관리',[['content','전체 글 관리'],['new','새 글 작성'],['posts','글 편집',true],['calendar','예약발행 캘린더'],['categories','카테고리',true],['tags','태그 관리'],['series','연재·시리즈'],['notices','공지',true],['pages','페이지',true],['templates','글쓰기 서식',true]]],
 ['꾸미기',[['home','홈 화면 편집'],['appearance','스킨 설정'],['widgets','사이드바 설정'],['menus','메뉴 관리'],['typography','폰트·색상']]],
 ['독자·미디어',[['comments','댓글 관리',true],['readers','독자 접근 권한',true],['subscriptions','구독 안내'],['media','미디어 보관함',true],['uploads','대용량 업로드']]],
 ['통계·수익',[['analytics','방문 통계'],['post-stats','게시물별 통계'],['search-stats','검색·유입 분석'],['revenue','광고수익 관리'],['efficiency','콘텐츠 효율']]],
 ['시스템 관리',[['seo','SEO 설정'],['integrations','Google 연동'],['backups','백업·복원'],['audit','콘텐츠 점검'],['settings','기본 글 설정',true]]]
 ];nav.replaceChildren();
 const dashboard=old.get('dashboard');if(dashboard){dashboard.replaceChildren(n('span','','대시보드'));nav.append(dashboard);}
 groups.forEach(([label,items],index)=>{
  const group=n('details','admin-nav-section'),summary=n('summary','',label),list=n('div','admin-nav-items');
  group.append(summary,list);nav.append(group);
  items.forEach(([key,text,existing])=>{let button=existing?old.get(key):null;
   if(button){button.replaceChildren(n('span','',text));}else{button=n('button','');button.type='button';button.dataset.extension=key;button.append(n('span','',text));button.addEventListener('click',()=>key==='new'?B.newPost('post'):show(key));}
   list.append(button);
  });
 });
 nav.addEventListener('click',event=>{const button=event.target.closest('button');if(!button)return;const selected=button.closest('details');for(const group of nav.querySelectorAll('details'))group.open=group===selected;});
 new MutationObserver(()=>{const active=nav.querySelector('button.active');if(active?.closest('details'))active.closest('details').open=true;}).observe(nav,{subtree:true,attributes:true,attributeFilter:['class']});
}
function init(bridge){
 if(loaded)return;loaded=true;B=bridge;
 const panelNode=n('section','admin-panel');panelNode.id='panel-extensions';panelNode.hidden=true;panelNode.innerHTML='<div class="panel-title"><div><span class="eyebrow">운영 도구</span><h1 id="ax-title"></h1><p id="ax-description" class="muted"></p></div></div><div id="ax-message" class="message" role="alert" hidden></div><div id="ax-body"></div>';$('main-workspace').append(panelNode);
 const d=n('dialog','ax-dialog');d.id='ax-dialog';d.innerHTML='<div class="dialog-heading"><h2 id="ax-dialog-title"></h2><button id="ax-dialog-close" class="dialog-close" aria-label="창 닫기">×</button></div><div id="ax-dialog-body"></div><div id="ax-dialog-error" class="message" role="alert" hidden></div><div id="ax-dialog-actions" class="dialog-actions"></div>';document.body.append(d);$('ax-dialog-close').addEventListener('click',()=>d.close());
 const queue=n('aside','ax-upload-queue');queue.id='ax-upload-queue';queue.setAttribute('aria-label','파일 업로드 진행');document.body.append(queue);
 document.addEventListener('close',event=>{if(event.target.tagName==='DIALOG')for(const job of X.uploads.values())if(event.target.contains(job.node))queue.append(job.node);},true);
 groupedMenu();installPostExtras();installCategoryHierarchy();window.YoungSkylarkUploads={upload};
 // Reporting buttons use real server adapters and return explicit connection
 // status when the corresponding Google account is not configured.
 const revenueButton=action('Google 실제 보고서',googleReports);revenueButton.classList.add('ax-google-shortcut');$('main-workspace').prepend(revenueButton);
}
document.addEventListener('youngskylark:admin-ready',event=>init(event.detail));
if(window.YoungSkylarkAdmin)init(window.YoungSkylarkAdmin);
})();

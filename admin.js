(function(){
'use strict';
const $=id=>document.getElementById(id),R=window.YoungRichEditor;
const S={session:null,posts:[],selected:null,filter:'draft',kind:'post',panel:'dashboard',dirty:false,busy:false,slugEdited:false,categories:[],templates:[],media:[],readers:[],defaults:{visibility:'public',publishAt:null,kind:'post',pinned:false,categoryId:null,topic:'',thumbnail:'',allowComments:true,allowLikes:true,allowSearch:true,allowShare:true,allowExternalShare:true,license:'all-rights-reserved'},settings:{},autosave:null,localTimer:null,editor:null,insert:null};
const labels={draft:'초안',published:'발행',archived:'보관'};
class ApiError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code;}}
const E=value=>R.escape(value);
function notice(text,level='error',global=false){const n=$(global?'global-message':'editor-message');n.textContent=text||'';n.hidden=!text;n.dataset.level=level;}
const readableError=error=>error.status===409?'다른 창에서 이 글을 수정했습니다. 현재 내용을 별도로 보관한 뒤 목록을 새로고침하고 최신 글을 열어 주세요.':error.status===401||error.status===403?'관리자 인증이 만료되었습니다. 미저장 내용을 보관한 뒤 다시 로그인해 주세요.':error.code==='network'?'서버에 연결하지 못했습니다. 입력한 내용은 화면에 유지됩니다.':error.message||'요청을 처리하지 못했습니다.';
function fail(error,global=false){notice(readableError(error),'error',global);}
function niceDate(value){if(!value)return '';const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function empty(message){return el('p','empty-state',message);}
async function api(path,opts={}){
 const headers={Accept:'application/json',...opts.headers};
 if(opts.method&&opts.method!=='GET'){headers['X-CSRF-Token']=S.session.csrfToken;if(!(opts.body instanceof FormData))headers['Content-Type']='application/json';}
 let response;try{response=await fetch(path,{credentials:'same-origin',cache:'no-store',...opts,headers});}catch(_){throw new ApiError('서버에 연결하지 못했습니다.',0,'network');}
 const type=response.headers.get('content-type')||'';
 if(!type.includes('application/json'))throw new ApiError('관리자 로그인이 필요하거나 서버 설정이 아직 완료되지 않았습니다. 새로고침 후 다시 확인해 주세요.',response.status,'session');
 const data=await response.json();if(!response.ok){const text=typeof data.error==='string'&&/[가-힣]/.test(data.error)?data.error:({400:'입력 내용을 확인해 주세요.',401:'관리자 로그인이 필요합니다.',403:'이 작업을 수행할 권한이 없습니다.',404:'요청한 항목을 찾지 못했습니다.',409:'다른 창에서 수정한 내용과 충돌했습니다.',413:'허용된 파일 또는 본문 크기를 초과했습니다.',415:'지원하지 않는 파일 형식입니다.',422:'이 설정 또는 형식은 현재 지원하지 않습니다.',429:'요청이 많습니다. 잠시 후 다시 시도해 주세요.',503:'서버 설정이나 연결이 아직 준비되지 않았습니다.'}[response.status]||'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');throw new ApiError(text,response.status,data.code);}return data;
}
const postPath=id=>'/api/admin/posts/'+encodeURIComponent(id);
function updateState(){
 const archived=S.selected?.status==='archived',published=S.selected?.status==='published';
 $('post-state').textContent=archived?'보관됨':published?(S.selected.settings?.publishAt&&new Date(S.selected.settings.publishAt)>new Date()?'예약 발행':'발행됨'):S.selected?'초안':'새 초안';
 $('post-state').dataset.state=S.selected?.status||'draft';
 $('save-state').textContent=S.busy?'저장 중…':S.dirty?'저장하지 않은 변경사항':S.selected?'저장 완료':'아직 저장하지 않음';
 ['save-post','publish-post'].forEach(id=>$(id).disabled=S.busy||!!archived);
 $('save-post').textContent=published?'수정 저장':'임시 저장';
 $('archive-post').disabled=S.busy||!S.selected||!!archived;$('restore-post').hidden=!archived;$('restore-post').disabled=S.busy;
 $('editor-fields').querySelectorAll('input,textarea,select').forEach(n=>n.disabled=S.busy||!!archived);
 $('rich-surface').contentEditable=String(!S.busy&&!archived);$('rich-toolbar').querySelectorAll('button,input,select').forEach(n=>n.disabled=S.busy||!!archived);
 $('new-post').disabled=S.busy;$('new-global').disabled=S.busy;
}
function countBody(){const html=S.editor.html();const doc=new DOMParser().parseFromString(html,'text/html');const text=doc.body.textContent||'';$('body-word-count').textContent=(text.match(/[\p{L}\p{N}]+/gu)||[]).length.toLocaleString('ko-KR')+' 단어';$('body-length').textContent=Array.from(text).length.toLocaleString('ko-KR')+' 글자';}
function recoveryKey(){return 'youngskylark.editor.recovery.'+(S.selected?.id||'new');}
function localSnapshot(){const fields=collect(false);delete fields.settings.password;return {savedAt:Date.now(),postId:S.selected?.id||null,version:S.selected?.version||null,fields};}
function saveLocal(){if(!S.dirty)return;try{localStorage.setItem(recoveryKey(),JSON.stringify(localSnapshot()));}catch(_){notice('브라우저 저장 공간을 사용할 수 없어 로컬 복구본을 만들지 못했습니다. 서버에 임시 저장해 주세요.');}}
function clearLocal(){try{localStorage.removeItem(recoveryKey());}catch(_){}$('recovery-banner').hidden=true;}
function markDirty(){S.dirty=true;updateState();countBody();clearTimeout(S.localTimer);S.localTimer=setTimeout(saveLocal,600);clearTimeout(S.autosave);if($('autosave-enabled').checked&&S.selected?.status!=='published')S.autosave=setTimeout(()=>{if(S.dirty&&!S.busy&&$('post-title').value.trim()&&S.editor.get().body.trim())save('draft',true);},20000);}
function canLeave(){return !S.dirty||confirm('저장하지 않은 내용이 있습니다. 변경사항을 화면에서 버리고 이동할까요? 브라우저 복구본은 유지됩니다.');}
function selectedCategory(post){if(post.category!=='article')return post.category||'research';return post.tags?.includes('guide')?'article:guide':post.tags?.includes('personal')?'article:personal':'article';}
function categoryLabel(post){return {research:'연구 노트',publication:'논문 소개','article:guide':'가이드','article:personal':'일상·생각',article:'일반 글'}[selectedCategory(post)]||'일반 글';}
function renderPosts(){
 const list=$('post-list'),search=$('post-search').value.trim().toLowerCase();list.replaceChildren();
 const kindPosts=S.posts.filter(p=>(p.settings?.kind||'post')===S.kind),counts={draft:0,published:0,archived:0};
 kindPosts.forEach(p=>{if(counts[p.status]!==undefined)counts[p.status]++;});Object.entries(counts).forEach(([k,v])=>$(k+'-count').textContent=String(v));
 const matches=kindPosts.filter(p=>p.status===S.filter&&String(p.title).toLowerCase().includes(search));
 $('library-message').textContent=matches.length?'':search?'검색 결과가 없습니다.':'아직 '+labels[S.filter]+' 글이 없습니다.';
 matches.forEach(post=>{const button=el('button','post-item');button.type='button';button.setAttribute('aria-current',String(post.id===S.selected?.id));button.append(el('span','post-item-title',post.title||'제목 없음'),el('span','post-item-meta',categoryLabel(post)+' · '+niceDate(post.updatedAt)));button.addEventListener('click',()=>openPost(post.id));list.append(button);});
 document.querySelectorAll('[data-status]').forEach(n=>n.setAttribute('aria-pressed',String(n.dataset.status===S.filter)));
}
async function loadPosts(){const data=await api('/api/admin/posts?status=all');S.posts=data.posts||[];renderPosts();}
function syncCategories(){const select=$('post-category-id'),value=select.value;select.replaceChildren(new Option('미지정',''));S.categories.forEach(c=>select.add(new Option(c.name,c.id)));select.value=value;}
async function loadCategories(){const d=await api('/api/admin/categories');S.categories=d.categories||[];syncCategories();}
async function loadTemplates(){S.templates=(await api('/api/admin/templates')).templates||[];}
async function loadMedia(){let cursor='',media=[];const seen=new Set();do{const data=await api('/api/admin/media?limit=200'+(cursor?'&cursor='+encodeURIComponent(cursor):''));media.push(...(data.media||[]));cursor=data.nextCursor||'';if(cursor&&seen.has(cursor))throw new Error('미디어 목록 페이지가 반복되었습니다. 다시 시도해 주세요.');if(cursor)seen.add(cursor);}while(cursor);S.media=media;S.editor?.setMedia(S.media);}
function populate(post,restoredFields){
 clearTimeout(S.autosave);S.selected=post||null;S.dirty=false;S.slugEdited=!!post;const p=restoredFields||post||{};
 S.settings={...S.defaults,...(p.settings||{}),kind:p.settings?.kind||S.kind};delete S.settings.password;
 $('post-title').value=p.title||'';$('post-slug').value=p.slug||'';$('post-excerpt').value=p.excerpt||'';
 $('post-category').value=selectedCategory(p);$('post-category-id').value=S.settings.categoryId||'';
 $('post-bibliography').value=p.bibliography||'';$('post-doi').value=p.doi||'';$('post-tags').value=(p.tags||[]).filter(t=>!['guide','personal'].includes(t)).join(', ');$('post-topic').value=S.settings.topic||'';
 S.editor.set(p.body||'',p.format||'markdown');document.querySelectorAll('[data-editor-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.editorMode==='visual')));$('rich-toolbar').hidden=false;
 $('post-timestamps').textContent=post?'버전 '+post.version+' · 수정 '+niceDate(post.updatedAt)+(post.publishedAt?' · 최초 발행 '+niceDate(post.publishedAt):''):'새 작성본';
 notice('');countBody();updateState();renderPosts();document.dispatchEvent(new CustomEvent('youngskylark:post-loaded',{detail:{post:p}}));
 try{const recovery=JSON.parse(localStorage.getItem(recoveryKey())||'null');$('recovery-banner').hidden=!recovery||!recovery.fields||recovery.savedAt<=new Date(post?.updatedAt||0).getTime();}catch(_){$('recovery-banner').hidden=true;}
}
function collect(validate=true){
 const title=$('post-title').value.trim(),slug=$('post-slug').value.trim(),content=S.editor.get();
 const [category,tag]=$('post-category').value.split(':');let tags=$('post-tags').value.split(',').map(t=>t.trim()).filter(Boolean).filter(t=>!['guide','personal'].includes(t));if(tag)tags.push(tag);tags=[...new Set(tags)];
 if(validate){if(!title){$('post-title').focus();throw new Error('제목을 입력해 주세요.');}if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){$('post-slug').focus();throw new Error('글 주소는 영문 소문자·숫자·하이픈으로 입력해 주세요.');}if(!content.body.trim())throw new Error('본문을 입력해 주세요.');if(tags.length>30)throw new Error('태그는 최대 30개까지 입력할 수 있습니다.');if(content.body.length>150000)throw new Error('본문은 150,000자 이하로 작성해 주세요.');}
 return {title,slug,...content,category,excerpt:$('post-excerpt').value.trim(),bibliography:$('post-bibliography').value.trim(),doi:$('post-doi').value.trim(),tags,settings:{...S.settings,...(window.YoungSkylarkAdminExtensions?.postFields?.()||{}),categoryId:$('post-category-id').value||null,topic:$('post-topic').value.trim(),kind:S.kind}};
}
async function openPost(id){if(S.busy||!canLeave())return;try{const {post}=await api(postPath(id));S.kind=post.settings?.kind||'post';await showPanel(S.kind==='page'?'pages':S.kind==='notice'?'notices':'posts',true);populate(post);}catch(e){fail(e,true);}}
async function save(status='draft',automatic=false){
 if(S.busy||S.selected?.status==='archived')return;let fields;try{fields=collect();}catch(e){if(!automatic)fail(e);return;}
 const selected=S.selected;fields.status=status;
 try{S.busy=true;updateState();const data=await api(selected?postPath(selected.id):'/api/admin/posts',{method:selected?'PUT':'POST',body:JSON.stringify(selected?{...fields,version:selected.version}:fields)});clearLocal();S.filter=status==='published'?'published':'draft';populate(data.post);await loadPosts();notice(automatic?'초안이 자동 저장되었습니다.':status==='published'?(fields.settings.publishAt&&new Date(fields.settings.publishAt)>new Date()?'예약 발행을 설정했습니다.':'글을 발행했습니다.'):'초안을 저장했습니다.','success');return true;}
 catch(e){fail(e);return false;}finally{S.busy=false;updateState();}
}
async function archive(){if(!S.selected||S.busy)return;if(!confirm('이 글을 보관함으로 이동할까요? 공개 목록에서 빠지며 나중에 복원할 수 있습니다.'+(S.dirty?' 저장하지 않은 내용은 서버에 반영되지 않습니다.':'')))return;try{S.busy=true;updateState();const d=await api(postPath(S.selected.id),{method:'DELETE',body:JSON.stringify({version:S.selected.version})});clearLocal();populate(d.post);S.filter='archived';await loadPosts();notice('보관함으로 이동했습니다.','success');}catch(e){fail(e);}finally{S.busy=false;updateState();}}
async function restorePost(){if(!S.selected)return;try{const d=await api(postPath(S.selected.id)+'/restore',{method:'POST',body:JSON.stringify({version:S.selected.version})});populate(d.post);S.filter='draft';await loadPosts();notice('초안으로 복원했습니다.','success');}catch(e){fail(e);}}
function slugify(text){return text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,120).replace(/-$/,'');}
async function newPost(kind=S.kind){if(!canLeave())return;S.kind=kind;S.filter='draft';await showPanel(kind==='page'?'pages':kind==='notice'?'notices':'posts',true);populate(null);$('post-title').focus();}
function setActivePanel(name){document.querySelectorAll('.admin-panel').forEach(p=>p.hidden=p.id!=='panel-'+(name==='pages'||name==='notices'?'posts':name));document.querySelectorAll('#admin-nav button').forEach(b=>b.classList.toggle('active',b.dataset.panel===name));S.panel=name;}
async function showPanel(name,skipCheck=false){
 if(!skipCheck&&['posts','pages','notices'].includes(S.panel)&&!['posts','pages','notices'].includes(name)&&!canLeave())return;
 setActivePanel(name);notice('',null,true);
 try{
 if(['posts','pages','notices'].includes(name)){const kind=name==='pages'?'page':name==='notices'?'notice':'post';if(S.kind!==kind&&!skipCheck){if(!canLeave())return;S.kind=kind;populate(null);}S.kind=kind;$('content-panel-title').textContent=name==='pages'?'페이지':name==='notices'?'공지':'글 관리';renderPosts();}
 else if(name==='dashboard')await dashboard();
 else if(name==='categories'){await loadCategories();renderCategories();}
 else if(name==='templates'){await loadTemplates();renderTemplates();}
 else if(name==='media'){await loadMedia();renderMedia($('media-page-list'));}
 else if(name==='comments')await renderComments();
 else if(name==='readers')await renderReaders();
 else if(name==='settings'){S.defaults={...S.defaults,...(await api('/api/admin/settings')).settings};renderSettings($('default-settings-fields'),S.defaults,'default');}
 }catch(e){fail(e,true);}
}
async function toolStats(){
 const host=$('tool-stats');if(!host)return;host.textContent='불러오는 중…';
 try{const data=await api('/api/admin/tool-stats'),catalog=new Map((window.YoungSkylarkCatalog?.tools||[]).map(t=>[t.id,t.title||t.name||t.id]));
 const tools=data.tools.map(t=>({...t,name:catalog.get(t.id)||t.id})),fmt=n=>n.toLocaleString('ko-KR');host.replaceChildren();
 const summary=el('p','muted');summary.textContent=tools.length+'개 계산기 · 좋아요 '+fmt(tools.reduce((n,t)=>n+t.likes,0))+'개 · 누적 조회 '+fmt(tools.reduce((n,t)=>n+t.totalViews,0))+'회';host.append(summary);
 const controls=el('div','tool-stats-controls'),search=el('input'),sort=el('select');search.type='search';search.placeholder='계산기 이름 검색';search.setAttribute('aria-label','계산기 이름 검색');sort.setAttribute('aria-label','계산기 통계 정렬');
 for(const [key,label] of [['likes','좋아요 많은 순'],['totalViews','누적 조회 많은 순'],['monthViews','최근 30일 조회 많은 순'],['todayViews','오늘 조회 많은 순'],['name','이름순']]){const option=el('option','',label);option.value=key;sort.append(option);}controls.append(search,sort);host.append(controls);
 const wrap=el('div','tool-stats-scroll'),table=el('table','tool-stats-table'),caption=el('caption','sr-only','계산기별 좋아요 및 조회수'),head=el('thead'),tr=el('tr'),body=el('tbody');
 for(const text of ['계산기','좋아요','오늘 조회','최근 30일 조회','누적 조회']){const th=el('th','',text);th.scope='col';tr.append(th);}head.append(tr);table.append(caption,head,body);wrap.append(table);host.append(wrap);
 function render(){body.replaceChildren();const query=search.value.trim().toLowerCase(),rows=tools.filter(t=>(t.name+' '+t.id).toLowerCase().includes(query)).sort((a,b)=>sort.value==='name'?a.name.localeCompare(b.name):b[sort.value]-a[sort.value]||a.name.localeCompare(b.name));
 for(const t of rows){const row=el('tr'),name=el('th'),link=el('a','',t.name);name.scope='row';link.href=t.path;link.target='_blank';link.rel='noopener';name.append(link);row.append(name);for(const key of ['likes','todayViews','monthViews','totalViews'])row.append(el('td','',fmt(t[key])));body.append(row);}if(!rows.length){const row=el('tr'),cell=el('td','','검색 결과가 없습니다.');cell.colSpan=5;row.append(cell);body.append(row);}}
 search.addEventListener('input',render);sort.addEventListener('change',render);render();
 host.append(el('p','muted small','한국 시간 기준. 조회수는 기본 봇과 같은 페이지의 30분 중복을 제외한 기존 집계입니다. 좋아요는 현재 누적 개수입니다.'+(data.trackedSince?' 조회 집계 시작: '+niceDate(data.trackedSince):'')));
 }catch(error){host.textContent='계산기 통계를 불러오지 못했습니다. '+readableError(error);}
}

async function dashboard(){
 const stats=await api('/api/admin/stats');await loadPosts();
 await toolStats();
 const v=stats.views||{},visitor=stats.visitors||{},metrics=$('dashboard-metrics'),visitorMetrics=$('visitor-metrics');
 const number=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?value.toLocaleString('ko-KR'):'—';
 function cards(host,values){host.replaceChildren();values.forEach(([name,value])=>{const node=el('div','dash-metric');node.append(el('span','',name),el('strong','',number(value)));host.append(node);});}
 cards(metrics,[['오늘 조회수',v.today],['어제 조회수',v.yesterday],['누적 조회수',v.total],['발행 글',stats.content?.published]]);
 cards(visitorMetrics,[['오늘 추정 방문 기기',visitor.today],['어제 추정 방문 기기',visitor.yesterday],['일별 추정 방문 기기 합계',visitor.totalDaily],['활성 등록 독자',stats.readersCount]]);
 let tracked='';
 if(visitor.trackedSince){const start=new Date(visitor.trackedSince);if(!Number.isNaN(start.getTime()))tracked=start.toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});}
 $('visitor-tracking-since').textContent=tracked?'방문 기기·유입 집계 시작일: '+tracked+' · 한국 시간 기준':'방문 기기·유입 집계는 데이터 수집이 시작되면 표시됩니다.';
 const chart=$('stats-chart');chart.replaceChildren();const history=Array.isArray(v.history)?v.history.slice(-14):[];
 const max=Math.max(1,...history.map(x=>Number(x.views)||0));if(!history.length)chart.append(empty('조회 데이터가 아직 없습니다.'));
 history.forEach(x=>{const bar=el('div','chart-bar');bar.style.height=Math.max(1,(Number(x.views)||0)/max*100)+'%';bar.title=x.date+' · '+x.views+'회';bar.setAttribute('aria-label',bar.title);chart.append(bar);});
 const recent=$('recent-posts');recent.replaceChildren();
 S.posts.slice().sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0,5).forEach(p=>{const button=el('button','recent-link',p.title);button.append(el('span','',labels[p.status]+' · '+niceDate(p.updatedAt)));button.addEventListener('click',()=>openPost(p.id));recent.append(button);});
 if(!recent.children.length)recent.append(empty('첫 글을 작성해 보세요.'));
 const popular=$('popular-pages');popular.replaceChildren();
 const pages=Array.isArray(stats.popular)?stats.popular:[];
 if(!pages.length)popular.append(empty('집계가 시작되면 인기 페이지가 표시됩니다.'));
 pages.slice(0,10).forEach((page,index)=>{const row=el('div','stat-ranking-row'),rank=el('span','stat-rank',String(index+1)),info=el('div','stat-ranking-info');
 let url;try{url=new URL(page.path,location.origin);if(url.origin!==location.origin)url=null;}catch(_){url=null;}
 const title=url?el('a','',page.title||page.path):el('span','',page.title||page.path||'이름 없는 페이지');
 if(url){title.href=url.pathname+url.search;title.target='_blank';title.rel='noopener';}
 info.append(title,el('span','stat-path',page.path||''));row.append(rank,info,el('strong','stat-ranking-count',number(page.views)+'회'));popular.append(row);});
 const channels=$('traffic-channels');channels.replaceChildren();
 const names={direct:'직접·내부이동',search:'검색',social:'소셜',referral:'외부 사이트'},channelData=(Array.isArray(stats.channels)?stats.channels:[]).filter(c=>Object.hasOwn(names,c.channel));
 if(!channelData.length)channels.append(empty('집계가 시작되면 유입 채널이 표시됩니다.'));
 const channelMax=Math.max(1,...channelData.map(c=>Number(c.views)||0));
 channelData.forEach(channel=>{const row=el('div','channel-row'),heading=el('div','channel-heading');heading.append(el('span','',names[channel.channel]),el('strong','',number(channel.views)+'회'));const track=el('div','channel-track'),bar=el('div','channel-bar');bar.style.width=Math.max(0,Number(channel.views)||0)/channelMax*100+'%';track.append(bar);row.append(heading,track);channels.append(row);});
}

function kstInput(value){if(!value)return '';const d=new Date(value);return Number.isNaN(d.getTime())?'':new Date(d.getTime()+9*3600000).toISOString().slice(0,16);}
function renderSettings(container,value,prefix){
 const v={...S.defaults,...value},scheduled=!!v.publishAt&&new Date(v.publishAt)>new Date(),isDefault=prefix==='default';
 container.innerHTML='<div class="settings-fields">'+
 '<div class="setting-group"><h3>공개 범위</h3><div class="radio-options">'+[['public','전체 공개'],['password','보호 · 비밀번호'],['private','비공개'],['neighbors','이웃 공개'],['mutual','서로이웃 공개']].map(([key,label])=>'<label><input type="radio" name="'+prefix+'-visibility" value="'+key+'" '+(v.visibility===key?'checked':'')+'>'+label+'</label>').join('')+'</div><label class="dialog-field">보호 비밀번호<input id="'+prefix+'-password" type="password" autocomplete="new-password" placeholder="'+(v.hasPassword?'입력하지 않으면 기존 비밀번호 유지':'보호 글에 사용할 비밀번호')+'"></label><p class="muted">이웃 공개는 이 사이트에서 접근 코드를 받은 독자만 열 수 있습니다.</p></div>'+
 (!isDefault?'<div class="setting-group"><h3>발행 시점</h3><div class="radio-options"><label><input type="radio" name="'+prefix+'-timing" value="now" '+(!scheduled?'checked':'')+'>즉시 발행</label><label><input type="radio" name="'+prefix+'-timing" value="schedule" '+(scheduled?'checked':'')+'>예약 발행</label></div><label class="dialog-field">예약 일시 · 한국 시간<input id="'+prefix+'-publishAt" type="datetime-local" value="'+kstInput(v.publishAt)+'"></label></div>':'')+
 '<div class="setting-group"><h3>글 정보</h3><div class="setting-grid"><label>글 유형<select id="'+prefix+'-kind">'+[['post','글'],['page','페이지'],['notice','공지']].map(([key,label])=>'<option value="'+key+'" '+(v.kind===key?'selected':'')+'>'+label+'</option>').join('')+'</select></label><label>카테고리<select id="'+prefix+'-categoryId"><option value="">미지정</option>'+S.categories.map(c=>'<option value="'+E(c.id)+'" '+(v.categoryId===c.id?'selected':'')+'>'+E(c.name)+'</option>').join('')+'</select></label></div><label class="check-row"><input type="checkbox" id="'+prefix+'-pinned" '+(v.pinned?'checked':'')+'>상단에 고정</label>'+(!isDefault?'<label class="dialog-field">주제<input id="'+prefix+'-topic" value="'+E($('post-topic').value)+'"></label><label class="dialog-field">태그 · 최대 30개<input id="'+prefix+'-tags" value="'+E($('post-tags').value)+'" placeholder="쉼표로 구분"></label>':'')+'<label class="dialog-field">대표 이미지 주소<input id="'+prefix+'-thumbnail" type="url" value="'+E(v.thumbnail||'')+'" placeholder="https://… 또는 보관함에서 선택"></label><button type="button" class="secondary" data-thumbnail-prefix="'+prefix+'">보관함에서 대표 이미지 선택</button></div>'+
 '<div class="setting-group"><h3>상호작용·노출</h3>'+[['allowComments','댓글 허용'],['allowLikes','공감 허용'],['allowSearch','사이트 검색과 검색엔진에 노출'],['allowShare','사이트 공유 기능 허용'],['allowExternalShare','외부 공유 링크 허용']].map(([key,label])=>'<label class="check-row"><input type="checkbox" id="'+prefix+'-'+key+'" '+(v[key]!==false?'checked':'')+'>'+label+'</label>').join('')+'<p class="muted">공개된 내용을 다른 사람이 복사하는 행위까지 기술적으로 차단하지는 않습니다.</p></div>'+
 '<div class="setting-group"><h3>저작물 이용 허락</h3><select id="'+prefix+'-license">'+[['all-rights-reserved','모든 권리 보유'],['CC-BY','CC BY · 저작자 표시'],['CC-BY-NC','CC BY-NC · 비영리'],['CC-BY-NC-ND','CC BY-NC-ND · 비영리·변경 금지']].map(([key,label])=>'<option value="'+key+'" '+(v.license===key?'selected':'')+'>'+label+'</option>').join('')+'</select></div></div>';
 if(prefix==='publish'){const keep=el('label','check-row');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.id='publish-keep-defaults';keep.append(checkbox,document.createTextNode('이 설정을 기본값으로 유지'));container.append(keep);}else if(prefix==='default'){const password=container.querySelector('#default-password');if(password)password.closest('label').hidden=true;}
 container.querySelectorAll('[data-thumbnail-prefix]').forEach(b=>b.addEventListener('click',()=>mediaPicker('thumbnail',b.dataset.thumbnailPrefix)));
}
function readSettings(container,prefix,validate=true){
 const get=id=>container.querySelector('#'+prefix+'-'+id),visibility=container.querySelector('input[name="'+prefix+'-visibility"]:checked')?.value||'public';
 const value={...(prefix==='default'?S.defaults:S.settings),visibility,kind:get('kind').value,pinned:get('pinned').checked,categoryId:get('categoryId').value||null,thumbnail:get('thumbnail').value.trim(),license:get('license').value};
 for(const key of ['allowComments','allowLikes','allowSearch','allowShare','allowExternalShare'])value[key]=get(key).checked;
 const password=get('password').value;if(password)value.password=password;else delete value.password;
 if(prefix!=='default'){const timing=container.querySelector('input[name="'+prefix+'-timing"]:checked')?.value;value.publishAt=timing==='schedule'&&get('publishAt').value?new Date(get('publishAt').value+':00+09:00').toISOString():null;
 if(validate&&timing==='schedule'&&(!value.publishAt||new Date(value.publishAt)<=new Date()))throw new Error('예약 발행은 현재보다 나중인 한국 시각으로 지정해 주세요.');
 if(validate&&visibility==='password'&&!password&&!S.selected?.settings?.hasPassword)throw new Error('보호 글의 비밀번호를 입력해 주세요.');}else{value.publishAt=null;delete value.password;}
 return value;
}
async function openPublish(){try{collect();$('publish-title').textContent=$('post-title').value;renderSettings($('publish-settings-fields'),{...S.settings,kind:S.kind,categoryId:$('post-category-id').value||null,topic:$('post-topic').value},'publish');$('publish-dialog').showModal();}catch(e){fail(e);}}
function modal(title,html,accept,label='적용'){
 $('insert-title').textContent=title;$('insert-content').innerHTML=html;$('insert-error').hidden=true;$('insert-actions').replaceChildren();
 const cancel=el('button','secondary','취소');cancel.type='button';cancel.addEventListener('click',()=>$('insert-dialog').close());$('insert-actions').append(cancel);
 if(accept){const yes=el('button','primary',label);yes.type='button';yes.addEventListener('click',async()=>{try{yes.disabled=true;const result=await accept($('insert-content'));if(result!==false)$('insert-dialog').close();}catch(e){$('insert-error').textContent=readableError(e);$('insert-error').hidden=false;}finally{yes.disabled=false;}});$('insert-actions').append(yes);}
 if(!$('insert-dialog').open)$('insert-dialog').showModal();
}
function field(label,id,value='',type='text',extra=''){return '<label class="dialog-field">'+label+'<input id="'+id+'" type="'+type+'" value="'+E(value)+'" '+extra+'></label>';}
function textField(label,id,value='',extra=''){return '<label class="dialog-field">'+label+'<textarea id="'+id+'" '+extra+'>'+E(value)+'</textarea></label>';}
async function renderCategories(){
 const host=$('category-list');host.replaceChildren();if(!S.categories.length)host.append(empty('아직 카테고리가 없습니다.'));
 S.categories.forEach(c=>{const row=el('article','manage-row'),main=el('div','row-content'),buttons=el('div','row-actions');main.append(el('h2','',c.name),el('p','',c.slug+(c.description?' · '+c.description:'')));const edit=el('button','secondary','수정');edit.addEventListener('click',()=>categoryDialog(c));const del=el('button','secondary danger','삭제');del.addEventListener('click',async()=>{if(!confirm('이 카테고리를 삭제할까요? 글 자체는 삭제되지 않습니다.'))return;try{await api('/api/admin/categories/'+encodeURIComponent(c.id),{method:'DELETE'});await loadCategories();renderCategories();}catch(e){fail(e,true);}});buttons.append(edit,del);row.append(main,buttons);host.append(row);});
}
function categoryDialog(category){modal(category?'카테고리 수정':'카테고리 추가',field('이름','category-name',category?.name||'')+field('주소용 이름 · 영문 소문자','category-slug',category?.slug||'')+textField('설명','category-description',category?.description||''),async()=>{const name=$('category-name').value.trim(),slug=$('category-slug').value.trim();if(!name||!slug)throw new Error('이름과 주소용 이름을 입력해 주세요.');await api('/api/admin/categories'+(category?'/'+encodeURIComponent(category.id):''),{method:category?'PUT':'POST',body:JSON.stringify({name,slug,description:$('category-description').value.trim()})});await loadCategories();renderCategories();},'저장');}
function renderTemplates(){
 const host=$('template-list');host.replaceChildren();if(!S.templates.length)host.append(empty('자주 사용하는 본문을 서식으로 저장해 보세요.'));
 S.templates.forEach(t=>{const row=el('article','manage-row'),main=el('div','row-content'),buttons=el('div','row-actions');main.append(el('h2','',t.name),el('p','',t.format==='html'?'서식 있는 본문':'마크다운'));const use=el('button','secondary','본문에 삽입');use.addEventListener('click',async()=>{await showPanel('posts',true);S.editor.insertHtml(t.format==='html'?t.body:R.markdownToHtml(t.body));});const del=el('button','secondary danger','삭제');del.addEventListener('click',async()=>{if(!confirm('이 서식을 삭제할까요?'))return;try{await api('/api/admin/templates/'+encodeURIComponent(t.id),{method:'DELETE'});await loadTemplates();renderTemplates();}catch(e){fail(e,true);}});buttons.append(use,del);row.append(main,buttons);host.append(row);});
}
function newTemplate(fromSelection=false){
 const selection=S.editor.selectedText(),selectedHtml=S.editor.selectedHtml(),content=S.editor.get();const body=fromSelection&&selection?(selectedHtml||R.escape(selection).replace(/\n/g,'<br>')):content.body,format=fromSelection&&selection?'html':content.format;
 if(!body.trim()){notice('먼저 본문이나 재사용할 내용을 작성해 주세요.');return;}
 modal('서식·재사용 블록 저장',field('서식 이름','template-name')+'<p class="muted">현재 '+(fromSelection&&selection?'선택한 내용':'본문 전체')+'을 저장합니다.</p>',async()=>{const name=$('template-name').value.trim();if(!name)throw new Error('서식 이름을 입력해 주세요.');await api('/api/admin/templates',{method:'POST',body:JSON.stringify({name,body,format})});await loadTemplates();if(S.panel==='templates')renderTemplates();},'서식 저장');
}
async function compressImage(file){
 if(file.size<=1048576)return file;
 if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('파일당 1MB 이하로 올려 주세요.');
 if(!confirm('이 이미지는 1MB를 초과합니다. 브라우저에서 축소한 JPEG 사본을 올릴까요? 원본 파일은 변경되지 않으며 투명도와 메타데이터는 사라질 수 있습니다.'))throw new Error('압축을 취소했습니다. 1MB 이하의 파일을 선택해 주세요.');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1920/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
 let blob;for(const quality of [.86,.72,.55,.4]){blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));if(blob&&blob.size<=1048576)break;}if(!blob||blob.size>1048576)throw new Error('사본을 1MB 이하로 압축하지 못했습니다. 더 작은 이미지를 선택해 주세요.');
 return new File([blob],file.name.replace(/\.[^.]+$/,'')+'.jpg',{type:'image/jpeg'});
}
async function upload(file){let media;if(window.YoungSkylarkUploads?.upload)media=await window.YoungSkylarkUploads.upload(file);else{if(file.size>1048576)throw new Error('대용량 업로드 모듈을 불러오지 못했습니다. 새로고침한 뒤 다시 시도해 주세요.');const data=new FormData();data.append('file',file);media=(await api('/api/admin/media',{method:'POST',body:data})).media;}S.media=S.media.filter(item=>item.id!==media.id);S.media.unshift(media);S.editor.setMedia(S.media);return media;}
function renderMedia(host,select){
 host.replaceChildren();if(!S.media.length){host.append(empty('보관함이 비어 있습니다. 파일을 올려 주세요.'));return;}
 S.media.forEach(item=>{const card=el(select?'button':'article','media-item');if(select)card.type='button';const thumb=el('div','media-thumb');if(item.mime?.startsWith('image/')){const image=el('img');image.src=item.privateUrl;image.alt=item.name;image.loading='lazy';thumb.append(image);}else thumb.textContent='▤';const info=el('div','media-item-info');info.append(el('strong','',item.name),el('span','',(item.size/1024).toFixed(1)+'KB · '+(item.mime||'파일')));card.append(thumb,info);if(select)card.addEventListener('click',()=>select(item));else {const open=el('a','text-button','파일 열기 ↗');open.href=item.privateUrl;open.target='_blank';open.rel='noopener';info.append(open);}host.append(card);});
}
async function mediaPicker(mode='image',prefix){
 const title=mode==='thumbnail'?'대표 이미지 선택':mode==='file'?'파일 첨부':'사진 보관함';
 modal(title,'<p class="muted">파일당 최대 1GiB. 사진은 이미지, 첨부파일은 링크로 삽입됩니다.</p><label class="primary file-button">새 파일 올리기<input type="file" id="picker-upload" '+(mode!=='file'?'accept="image/*"':'')+' hidden></label><div id="picker-list" class="media-grid" style="margin-top:18px"></div>',null);
 const choose=item=>{if(mode!=='file'&&!item.mime?.startsWith('image/')){$('insert-error').textContent='이미지 파일을 선택해 주세요.';$('insert-error').hidden=false;return;}if(mode==='thumbnail'){const target=document.getElementById(prefix+'-thumbnail');if(target)target.value=item.url;}else S.editor.insertMedia(item,mode!=='file');$('insert-dialog').close();};
 try{await loadMedia();const list=$('picker-list');const items=mode==='file'?S.media:S.media.filter(m=>m.mime?.startsWith('image/'));const all=S.media;S.media=items;renderMedia(list,choose);S.media=all;}catch(e){$('insert-error').textContent=readableError(e);$('insert-error').hidden=false;}
 $('picker-upload').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{const item=await upload(file);choose(item);}catch(error){$('insert-error').textContent=readableError(error);$('insert-error').hidden=false;}});
}
async function renderComments(){
 const comments=(await api('/api/admin/comments')).comments||[],host=$('comment-list');host.replaceChildren();if(!comments.length)host.append(empty('접수된 댓글이 없습니다.'));
 comments.forEach(c=>{const row=el('article','manage-row'),main=el('div','row-content'),buttons=el('div','row-actions');main.append(el('h3','',(c.author||c.name||'독자')+' · '+({pending:'검토 대기',approved:'승인',rejected:'거절'}[c.status]||c.status)),el('p','comment-body',c.body||c.text||''),el('p','',niceDate(c.createdAt)));for(const [status,name] of [['approved','승인'],['rejected','거절'],['pending','대기로 이동']]){const b=el('button','secondary',name);b.disabled=status===c.status;b.addEventListener('click',async()=>{try{await api('/api/admin/comments/'+encodeURIComponent(c.id),{method:'PUT',body:JSON.stringify({status})});await renderComments();}catch(e){fail(e,true);}});buttons.append(b);}row.append(main,buttons);host.append(row);});
}
async function renderReaders(){
 S.readers=(await api('/api/admin/readers')).readers||[];const host=$('reader-list');host.replaceChildren();if(!S.readers.length)host.append(empty('아직 접근 권한을 발급한 독자가 없습니다.'));
 S.readers.forEach(r=>{const row=el('article','manage-row'),main=el('div','row-content'),buttons=el('div','row-actions');main.append(el('h3','',r.label),el('p','',(r.tier==='mutual'?'서로이웃':'이웃')+' · '+(r.active?'활성':'해제됨')+' · '+niceDate(r.createdAt)));const tier=el('button','secondary',r.tier==='mutual'?'이웃으로 변경':'서로이웃으로 변경');tier.addEventListener('click',async()=>{try{await api('/api/admin/readers/'+encodeURIComponent(r.id),{method:'PUT',body:JSON.stringify({tier:r.tier==='mutual'?'neighbor':'mutual'})});await renderReaders();}catch(e){fail(e,true);}});const toggle=el('button','secondary',r.active?'권한 해제':'권한 활성화');toggle.addEventListener('click',async()=>{if(!confirm('이 독자의 접근 권한을 '+(r.active?'해제':'활성화')+'할까요?'))return;try{await api('/api/admin/readers/'+encodeURIComponent(r.id),{method:'PUT',body:JSON.stringify({active:!r.active})});await renderReaders();}catch(e){fail(e,true);}});buttons.append(tier,toggle);row.append(main,buttons);host.append(row);});
}
function readerDialog(){modal('독자 접근 코드 발급',field('독자 표시 이름','reader-label')+'<label class="dialog-field">권한<select id="reader-tier"><option value="neighbor">이웃</option><option value="mutual">서로이웃</option></select></label><p class="muted">발급 코드는 한 번만 표시됩니다. 복사해 해당 독자에게 직접 전달해 주세요.</p>',async()=>{const label=$('reader-label').value.trim();if(!label)throw new Error('독자 표시 이름을 입력해 주세요.');const data=await api('/api/admin/readers',{method:'POST',body:JSON.stringify({label,tier:$('reader-tier').value})});const box=$('reader-code');box.replaceChildren(el('strong','',label+' 접근 코드'),el('code','reader-code-value',data.code));const copy=el('button','','코드 복사');copy.type='button';copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(data.code);copy.textContent='복사됨';}catch(_){copy.textContent='코드를 직접 선택해 복사해 주세요.';}});box.append(copy,el('span','','이 코드는 다시 표시되지 않습니다. 자동 전송되지 않습니다.'));box.hidden=false;await renderReaders();},'코드 발급');}

async function insertTool(kind){
 S.editor.remember();$('insert-error').hidden=true;
 if(kind==='idea'){
  const ideas=[
   ['논문 소개','<h2>Paper at a glance</h2><p>Add the paper title, authors, journal, year, and DOI.</p><h2>The question</h2><p>What problem does this study address?</p><h2>Approach and evidence</h2><p>Explain the methods and the observations that support the conclusions.</p><h2>What I take from this paper</h2><p>Discuss the implications, limitations, and open questions.</p><h2>References</h2><p>Add the original source.</p>'],
   ['연구 노트','<h2>Research question</h2><p>State the question being investigated.</p><h2>Method</h2><p>Describe the model, assumptions, and procedure.</p><h2>Observations</h2><p>Record what the results show.</p><h2>Interpretation and next steps</h2><p>Separate observations from interpretation and identify what remains to be tested.</p>'],
   ['실용 가이드','<h2>What you will do</h2><p>Describe the outcome and the tools needed.</p><h2>Steps</h2><ol><li>Describe the first step.</li><li>Describe the next step.</li><li>Explain how to check the result.</li></ol><h2>Common problems</h2><p>Add troubleshooting advice and relevant sources.</p>']
  ];modal('글감·작성 틀','<p class="muted">선택한 작성 틀이 현재 커서 위치에 삽입됩니다. 안내문은 실제 내용으로 바꿔 발행해 주세요.</p><div id="idea-options" class="management-list"></div>',null);ideas.forEach(([name,body])=>{const b=el('button','secondary',name);b.addEventListener('click',()=>{S.editor.insertHtml(body);$('insert-dialog').close();});$('idea-options').append(b);});return;
 }
 if(kind==='disclosure'){
  modal('구매·광고 고지','<label class="dialog-field">고지 유형<select id="disclosure-kind"><option value="purchase">직접 구매</option><option value="sponsored">협찬 · 제품 제공</option><option value="paid">유료 광고</option></select></label><p class="muted">선택한 사실에 맞는 영문 고지 문장을 본문에 삽입합니다. 실제 구매·협찬 관계를 확인한 뒤 사용해 주세요.</p>',()=>{const texts={purchase:'Disclosure: I purchased the product discussed in this article with my own funds. I received no compensation for writing this article.',sponsored:'Disclosure: The product discussed in this article was provided free of charge. The views expressed are my own.',paid:'Disclosure: This article is a paid advertisement. Compensation was received for its publication.'};S.editor.insertHtml('<blockquote><p>'+E(texts[$('disclosure-kind').value])+'</p></blockquote><p><br></p>');},'고지 문장 삽입');return;
 }
 if(kind==='contact'){
  modal('문의 링크 삽입',field('표시할 문구','contact-label','Contact me')+field('문의 주소 · HTTPS 또는 mailto:','contact-url','','text')+'<p class="muted">이메일·문의 양식 등 직접 관리하는 주소를 링크로 삽입합니다.</p>',()=>{const href=R.safeUrl($('contact-url').value,'link');if(!href)throw new Error('올바른 HTTPS 또는 mailto: 주소를 입력해 주세요.');S.editor.insertHtml('<p><a href="'+E(href)+'" target="_blank" rel="noopener">'+E($('contact-label').value||'Contact me')+'</a></p>');},'문의 링크 삽입');return;
 }

 if(kind==='image'||kind==='media'||kind==='file'){await mediaPicker(kind==='file'?'file':'image');return;}
 if(kind==='block'){newTemplate(true);return;}
 if(kind==='template'){await loadTemplates();modal('서식·글감 삽입','<div id="insert-template-list" class="management-list"></div>',null);const host=$('insert-template-list');if(!S.templates.length)host.append(empty('저장한 서식이 없습니다. 먼저 본문을 작성한 뒤 재사용 블록으로 저장해 주세요.'));S.templates.forEach(t=>{const b=el('button','secondary',t.name);b.addEventListener('click',()=>{S.editor.insertHtml(t.format==='html'?t.body:R.markdownToHtml(t.body));$('insert-dialog').close();});host.append(b);});return;}
 if(kind==='link'){const selected=S.editor.selectedText();modal('링크 삽입',field('표시할 글자','link-text',selected)+field('주소','link-url','','url')+'<p class="muted">HTTPS 또는 이메일 주소 링크를 사용할 수 있습니다.</p>',()=>{const href=R.safeUrl($('link-url').value,'link');if(!href)throw new Error('올바른 HTTPS 주소를 입력해 주세요.');S.editor.insertHtml('<a href="'+E(href)+'" target="_blank" rel="noopener">'+E($('link-text').value||href)+'</a>');},'링크 삽입');return;}
 if(kind==='table'){modal('표 삽입',field('행 수 · 1~20','table-rows','3','number','min="1" max="20"')+field('열 수 · 1~10','table-cols','3','number','min="1" max="10"')+'<label class="check-row"><input id="table-head" type="checkbox" checked>첫 번째 행을 제목으로 사용</label>',()=>{const rows=Number($('table-rows').value),cols=Number($('table-cols').value);if(!Number.isInteger(rows)||rows<1||rows>20||!Number.isInteger(cols)||cols<1||cols>10)throw new Error('행은 1~20, 열은 1~10으로 입력해 주세요.');let html='<table><tbody>';for(let r=0;r<rows;r++){html+='<tr>';for(let c=0;c<cols;c++){const tag=r===0&&$('table-head').checked?'th':'td';html+='<'+tag+'><br></'+tag+'>';}html+='</tr>';}S.editor.insertHtml(html+'</tbody></table><p><br></p>');},'표 삽입');return;}
 if(kind==='formula'){modal('LaTeX 수식 삽입',textField('LaTeX 원문','formula-text','E = mc^2')+'<p class="muted">편집 화면에는 수식 원문 칩으로 표시합니다. 미리보기와 공개 글에서 수식으로 렌더링됩니다. 화학식의 아래·위첨자는 본문 도구에서도 직접 적용할 수 있습니다.</p>',()=>{const latex=$('formula-text').value.trim();if(!latex||latex.length>5000)throw new Error('수식은 1~5,000자로 입력해 주세요.');S.editor.insertHtml('<span data-latex="'+E(latex)+'" contenteditable="false">\\('+E(latex)+'\\)</span> ');},'수식 삽입');return;}
 if(kind==='code'){modal('코드 블록',textField('코드','code-text')+field('언어 · 선택','code-language','text'),()=>{S.editor.insertHtml('<pre><code>'+E($('code-text').value)+'</code></pre><p><br></p>');},'코드 삽입');return;}
 if(kind==='emoji'){modal('이모지·스티커','<p class="muted">선택한 이모지를 본문에 삽입합니다.</p><div id="emoji-grid" class="emoji-grid"></div>',null);['🙂','😊','😄','🤔','👏','👍','❤️','💡','✨','⭐','🔥','🎉','✅','📌','📍','🔗','📚','📝','🔬','🧪','⚗️','🧬','💻','📊','📈','🎯','🌱','🌍','☀️','🌙','☕','🎨','🛠️','⚠️','❓','💬','🧠','🚀','🧩','🧭'].forEach(emoji=>{const b=el('button','',emoji);b.type='button';b.setAttribute('aria-label',emoji+' 삽입');b.addEventListener('click',()=>{S.editor.insertHtml(emoji+' ');$('insert-dialog').close();});$('emoji-grid').append(b);});return;}
 if(kind==='video'){modal('동영상 삽입',field('유튜브·비메오 또는 HTTPS MP4 주소','video-url','','url')+'<p class="muted">유튜브·비메오 재생 화면 또는 MP4 영상을 본문에 삽입합니다.</p>',()=>{let u;try{u=new URL($('video-url').value);}catch(_){throw new Error('동영상 주소를 확인해 주세요.');}let embed='';if(u.hostname==='youtu.be'){embed='https://www.youtube-nocookie.com/embed/'+u.pathname.slice(1);}else if(/(^|\.)youtube\.com$/.test(u.hostname)||u.hostname==='www.youtube-nocookie.com'){const id=u.searchParams.get('v')||u.pathname.split('/').filter(Boolean).pop();if(!/^[A-Za-z0-9_-]{6,20}$/.test(id))throw new Error('유튜브 동영상 ID를 확인해 주세요.');embed='https://www.youtube-nocookie.com/embed/'+id;}else if(/(^|\.)vimeo\.com$/.test(u.hostname)){const id=u.pathname.split('/').filter(Boolean).pop();if(!/^\d+$/.test(id))throw new Error('비메오 동영상 주소를 확인해 주세요.');embed='https://player.vimeo.com/video/'+id;}if(embed)S.editor.insertHtml('<iframe src="'+E(embed)+'" width="640" height="360" title="동영상" allowfullscreen></iframe><p><br></p>');else if(u.protocol==='https:'&&/\.mp4$/i.test(u.pathname))S.editor.insertHtml('<video controls preload="metadata" src="'+E(u.href)+'"></video><p><br></p>');else throw new Error('지원하는 유튜브·비메오 또는 HTTPS MP4 주소를 입력해 주세요.');},'동영상 삽입');return;}
 if(kind==='place'){modal('장소 삽입',field('장소 이름','place-name')+field('주소 또는 검색어','place-address'),()=>{const name=$('place-name').value.trim(),address=$('place-address').value.trim();if(!address)throw new Error('주소나 검색어를 입력해 주세요.');const link='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(address);S.editor.insertHtml('<p><strong>'+E(name||address)+'</strong><br>'+E(address)+'<br><a href="'+E(link)+'" target="_blank" rel="noopener">지도에서 보기</a></p>');},'장소 삽입');return;}
 if(kind==='schedule'){modal('일정 삽입',field('일정 이름','event-title')+field('시작 · 한국 시간','event-start','','datetime-local')+field('종료 · 한국 시간','event-end','','datetime-local')+field('장소 · 선택','event-place'),async()=>{const title=$('event-title').value.trim(),start=$('event-start').value,end=$('event-end').value;if(!title||!start||!end)throw new Error('일정 이름과 시작·종료 일시를 입력해 주세요.');const a=new Date(start+':00+09:00'),b=new Date(end+':00+09:00');if(b<=a)throw new Error('종료 일시는 시작보다 나중으로 지정해 주세요.');const dt=d=>d.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'');const escapeIcs=t=>t.replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');const ics='BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//YoungSkylark//Schedule//KO\r\nBEGIN:VEVENT\r\nUID:'+crypto.randomUUID()+'@youngskylark.com\r\nDTSTAMP:'+dt(new Date())+'\r\nDTSTART:'+dt(a)+'\r\nDTEND:'+dt(b)+'\r\nSUMMARY:'+escapeIcs(title)+'\r\nLOCATION:'+escapeIcs($('event-place').value)+'\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';const item=await upload(new File([ics],'event.ics',{type:'text/calendar'}));S.editor.insertHtml('<blockquote><strong>'+E(title)+'</strong><p>'+E(niceDate(a))+' — '+E(niceDate(b))+' · 한국 시간</p><p>'+E($('event-place').value)+'</p><a href="'+E(item.url)+'">캘린더에 추가 · ICS 파일</a></blockquote><p><br></p>');},'일정·ICS 삽입');return;}
 if(kind==='translate'){const selected=S.editor.selectedText();if(!selected){notice('번역할 본문을 먼저 선택해 주세요.');return;}modal('선택한 내용 번역',textField('선택한 내용','translate-text',selected.slice(0,5000))+'<label class="dialog-field">번역 언어<select id="translate-language"><option value="en">영어</option><option value="ko">한국어</option><option value="ja">일본어</option><option value="zh-CN">중국어</option><option value="de">독일어</option><option value="fr">프랑스어</option></select></label><p class="muted">버튼을 누르면 선택한 내용이 Google 번역으로 전송되며 새 창에서 열립니다. 결과를 검토해 직접 본문에 반영해 주세요.</p>',()=>{const url='https://translate.google.com/?sl=auto&tl='+encodeURIComponent($('translate-language').value)+'&text='+encodeURIComponent($('translate-text').value)+'&op=translate';window.open(url,'_blank','noopener,noreferrer');},'Google 번역 열기');}
}
async function preview(){
 try{const fields=collect(false),response=await fetch('/api/admin/preview',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':S.session.csrfToken,Accept:'text/html'},body:JSON.stringify(fields)});
 if(!response.ok||!(response.headers.get('content-type')||'').includes('text/html')){let data;try{data=await response.json();}catch(_){}throw new ApiError(typeof data?.error==='string'&&/[가-힣]/.test(data.error)?data.error:'미리보기를 만들지 못했습니다. 잠시 후 다시 시도해 주세요.',response.status,data?.code);}
 let html=await response.text();for(const url of S.previewObjectUrls||[])URL.revokeObjectURL(url);S.previewObjectUrls=[];const previewDoc=new DOMParser().parseFromString(html,'text/html');await Promise.all([...previewDoc.querySelectorAll('img[src]')].slice(0,30).map(async image=>{try{const url=new URL(image.getAttribute('src'),location.origin);if(url.origin!==location.origin||!/^\/api\/admin\/media\/[^/]+\/file$/.test(url.pathname))return;const mediaResponse=await fetch(url.href,{credentials:'same-origin',cache:'no-store'});if(!mediaResponse.ok||!(mediaResponse.headers.get('content-type')||'').startsWith('image/'))return;const blob=await mediaResponse.blob();if(blob.size>33554432)return;const objectUrl=URL.createObjectURL(blob);S.previewObjectUrls.push(objectUrl);image.setAttribute('src',objectUrl);}catch(_){}}));html='<!doctype html>'+previewDoc.documentElement.outerHTML;$('preview-frame').srcdoc=html;$('preview-note').textContent='서버에서 안전하게 처리한 현재 작성본입니다. 이 동작만으로 저장하거나 발행하지 않습니다.';$('preview-dialog').showModal();
 }catch(e){fail(e);}
}
function bind(){
 document.querySelectorAll('#admin-nav button').forEach(b=>b.addEventListener('click',()=>showPanel(b.dataset.panel)));
 $('new-global').addEventListener('click',()=>newPost('post'));$('new-post').addEventListener('click',()=>newPost());$('post-search').addEventListener('input',renderPosts);
 document.querySelectorAll('[data-status]').forEach(b=>b.addEventListener('click',()=>{S.filter=b.dataset.status;renderPosts();}));
 ['post-title','post-slug','post-excerpt','post-category','post-category-id','post-bibliography','post-doi','post-tags','post-topic'].forEach(id=>$(id).addEventListener('input',markDirty));
 $('post-title').addEventListener('input',()=>{if(!S.slugEdited)$('post-slug').value=slugify($('post-title').value);});$('post-slug').addEventListener('input',()=>S.slugEdited=true);
 $('post-form').addEventListener('submit',e=>e.preventDefault());
 $('save-post').addEventListener('click',()=>save(S.selected?.status==='published'?'published':'draft'));
 $('publish-post').addEventListener('click',openPublish);
 $('publish-form').addEventListener('submit',async e=>{e.preventDefault();if(e.submitter?.value==='cancel'){$('publish-dialog').close();return;}try{S.settings=readSettings($('publish-settings-fields'),'publish');S.kind=S.settings.kind;$('post-category-id').value=S.settings.categoryId||'';const topic=document.getElementById('publish-topic'),tags=document.getElementById('publish-tags');if(topic)$('post-topic').value=topic.value;if(tags)$('post-tags').value=tags.value;const keepDefaults=$('publish-keep-defaults')?.checked;const defaultValue={...S.settings,publishAt:null};delete defaultValue.password;delete defaultValue.hasPassword;$('publish-dialog').close();const saved=await save('published');if(saved&&keepDefaults){try{S.defaults=(await api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:defaultValue})})).settings;notice('글을 발행하고 기본 설정을 저장했습니다.','success');}catch(error){notice('글은 발행했지만 기본 설정을 저장하지 못했습니다. 설정 메뉴에서 다시 시도해 주세요.');}}}catch(error){alert(readableError(error));}});
 $('publish-dialog').addEventListener('close',()=>{const input=document.getElementById('publish-password');if(input)input.value='';delete S.settings.password;});
 $('archive-post').addEventListener('click',archive);$('restore-post').addEventListener('click',restorePost);
 $('refresh-posts').addEventListener('click',()=>loadPosts().catch(e=>fail(e)));$('preview-post').addEventListener('click',preview);
 $('close-preview').addEventListener('click',()=>$('preview-dialog').close());$('preview-dialog').addEventListener('close',()=>{$('preview-frame').removeAttribute('srcdoc');for(const url of S.previewObjectUrls||[])URL.revokeObjectURL(url);S.previewObjectUrls=[];});
 $('preview-mobile').addEventListener('click',()=>{$('preview-dialog').classList.add('mobile');$('preview-mobile').setAttribute('aria-pressed','true');$('preview-desktop').setAttribute('aria-pressed','false');});
 $('preview-desktop').addEventListener('click',()=>{$('preview-dialog').classList.remove('mobile');$('preview-mobile').setAttribute('aria-pressed','false');$('preview-desktop').setAttribute('aria-pressed','true');});
 $('insert-close').addEventListener('click',()=>$('insert-dialog').close());
 document.querySelectorAll('[data-editor-mode]').forEach(b=>b.addEventListener('click',()=>{if(S.editor.switch(b.dataset.editorMode)){document.querySelectorAll('[data-editor-mode]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));$('rich-toolbar').hidden=b.dataset.editorMode!=='visual';markDirty();}}));
 $('rich-toolbar').addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault();});
 document.querySelectorAll('[data-command]').forEach(b=>b.addEventListener('click',()=>S.editor.command(b.dataset.command)));
 document.querySelectorAll('[data-insert]').forEach(b=>b.addEventListener('click',()=>insertTool(b.dataset.insert).catch(e=>fail(e))));
 $('font-family').addEventListener('change',e=>S.editor.style('font-family',e.target.value));$('font-size').addEventListener('change',e=>S.editor.style('font-size',e.target.value+'px'));
 $('block-format').addEventListener('change',e=>S.editor.command('formatBlock',e.target.value));$('font-color').addEventListener('change',e=>S.editor.command('foreColor',e.target.value));$('highlight-color').addEventListener('change',e=>S.editor.command('hiliteColor',e.target.value));$('line-height').addEventListener('change',e=>S.editor.style('line-height',e.target.value,true));
 $('spell-language').addEventListener('change',e=>{$('rich-surface').lang=e.target.value;$('post-body').lang=e.target.value;notice('브라우저에 설치된 언어 사전으로 맞춤법을 검사합니다.','success');});
 $('focus-mode').addEventListener('click',()=>{document.body.classList.toggle('focus-mode');$('focus-mode').textContent=document.body.classList.contains('focus-mode')?'집중 해제':'집중';});
 $('autosave-enabled').addEventListener('change',()=>{if(!$('autosave-enabled').checked)clearTimeout(S.autosave);else if(S.dirty)markDirty();});
 $('restore-local').addEventListener('click',()=>{try{const snapshot=JSON.parse(localStorage.getItem(recoveryKey()));if(snapshot?.fields){populate(S.selected,snapshot.fields);markDirty();$('recovery-banner').hidden=true;notice('브라우저 복구본을 불러왔습니다. 내용을 확인한 뒤 서버에 저장해 주세요.','success');}}catch(e){fail(new Error('복구본을 읽지 못했습니다.'));}});
 $('discard-local').addEventListener('click',()=>{if(confirm('이 브라우저에 보관한 복구본을 지울까요? 서버에 저장한 글은 유지됩니다.'))clearLocal();});
 $('dashboard-refresh').addEventListener('click',()=>dashboard().catch(e=>fail(e,true)));$('new-category').addEventListener('click',()=>categoryDialog());
 $('new-template').addEventListener('click',()=>newTemplate());$('media-page-upload').addEventListener('change',async e=>{const file=e.target.files[0];if(!file)return;try{await upload(file);renderMedia($('media-page-list'));notice('파일을 올렸습니다.','success',true);}catch(error){fail(error,true);}e.target.value='';});
 $('comments-refresh').addEventListener('click',()=>renderComments().catch(e=>fail(e,true)));$('new-reader').addEventListener('click',readerDialog);
 $('save-defaults').addEventListener('click',async()=>{try{const settings=readSettings($('default-settings-fields'),'default',false);S.defaults=(await api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings})})).settings;notice('기본 발행 설정을 저장했습니다.','success',true);}catch(e){fail(e,true);}});
 window.addEventListener('beforeunload',e=>{if(S.dirty){saveLocal();e.preventDefault();e.returnValue='';}});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();if(!S.busy)save(S.selected?.status==='published'?'published':'draft');}});
}
async function start(){
 try{
 if(!R||!window.DOMPurify)throw new Error('편집기에 필요한 파일을 불러오지 못했습니다. 새로고침해 주세요.');
 S.session=await api('/api/admin/session');if(!S.session.email||!S.session.csrfToken)throw new Error('관리자 접근 설정이 완료되지 않았습니다.');$('account-email').textContent=S.session.email;
 S.editor=new R.Editor($('rich-surface'),$('post-body'),markDirty);
 const results=await Promise.allSettled([loadPosts(),loadCategories(),loadTemplates(),loadMedia(),api('/api/admin/settings')]);
 if(results[4].status==='fulfilled')S.defaults={...S.defaults,...results[4].value.settings};
 bind();populate(null);$('access-panel').hidden=true;$('workspace').hidden=false;
 const bridge={api,canLeave,newPost,openPost,refreshPosts:loadPosts,refreshCategories:loadCategories,refreshMedia:async()=>{await loadMedia();if(S.panel==='media')renderMedia($('media-page-list'));},getPost:()=>S.selected,markDirty,csrfHeaders:()=>({'X-CSRF-Token':S.session.csrfToken}),externalPanel:name=>{S.panel='extension-'+name;}};window.YoungSkylarkAdmin=bridge;document.dispatchEvent(new CustomEvent('youngskylark:admin-ready',{detail:bridge}));
 try{await dashboard();}catch(error){fail(error,true);}if(results.some(x=>x.status==='rejected'))notice('일부 관리 데이터를 불러오지 못했습니다. 해당 메뉴에서 다시 시도할 수 있습니다.','error',true);
 }catch(e){$('access-panel').replaceChildren(el('h1','','관리 공간을 열지 못했습니다'),el('p','',readableError(e)));const b=el('button','secondary','새로고침');b.addEventListener('click',()=>location.reload());$('access-panel').append(b);$('account-email').textContent='인증 또는 설정 확인 필요';}
}
start();
})();
(function(){
 const toolbar=document.getElementById('rich-toolbar');if(!toolbar)return;
 const rows=[...toolbar.querySelectorAll('.toolbar-row')],tabs=document.createElement('div');tabs.className='editor-tool-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','편집 도구 분류');
 [['글쓰기',1],['삽입',0],['문단과 배치',2]].forEach(([label,index],i)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.setAttribute('aria-pressed',String(i===0));b.addEventListener('click',()=>{rows.forEach((row,j)=>row.hidden=j!==index);tabs.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});tabs.append(b);});
 rows.forEach((row,i)=>row.hidden=i!==1);toolbar.prepend(tabs);
 const surface=document.getElementById('rich-surface');
 surface.addEventListener('keydown',event=>{if(!(event.ctrlKey||event.metaKey)||event.altKey)return;const command=event.key===','?'subscript':event.key==='.'?'superscript':null;if(command){event.preventDefault();toolbar.querySelector('[data-command="'+command+'"]')?.click();}});
})();

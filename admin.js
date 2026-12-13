(function () {
'use strict';
const $ = id => document.getElementById(id);
const fieldIds = ['post-title','post-slug','post-category','post-excerpt','post-body','post-bibliography','post-doi','post-tags'];
const state = { session: null, posts: [], selected: null, filter: 'draft', dirty: false, busy: false, slugEdited: false, previewController: null };
class ApiError extends Error { constructor(message, status, code) { super(message); this.status=status; this.code=code; } }
function message(text, level) { const node=$('editor-message'); node.textContent=text||''; node.hidden=!text; node.dataset.level=level||'error'; }
function date(value) { if(!value)return '';const d=new Date(value);return Number.isNaN(d.getTime())?'':d.toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric'}); }
function dirtyLabel() { $('save-state').textContent = state.busy ? 'Saving…' : state.dirty ? 'Unsaved changes' : state.selected ? 'All changes saved' : 'Not saved'; }
function wordCount() { const text=$('post-body').value;const words=text.match(/[\p{L}\p{N}]+/gu)||[];$('body-word-count').textContent=words.length.toLocaleString('en-US')+' words';$('body-length').textContent=Array.from(text).length.toLocaleString('en-US')+' characters'; }
function controls() {
  const archived=state.selected&&state.selected.status==='archived', published=state.selected&&state.selected.status==='published';
  fieldIds.forEach(id => {$(id).disabled=state.busy||!!archived;});
  $('new-post').disabled=state.busy;
  $('refresh-posts').disabled=state.busy;
  $('save-post').disabled=state.busy||!!archived;
  $('publish-post').disabled=state.busy||!!archived;
  $('preview-post').disabled=state.busy||!state.selected;
  $('archive-post').disabled=state.busy||!state.selected||!!archived;
  $('unpublish-post').hidden=!published;
  $('unpublish-post').disabled=state.busy;
  $('restore-post').hidden=!archived;
  $('restore-post').disabled=state.busy;
  $('publish-post').hidden=!!published||!!archived;
  $('save-post').hidden=!!archived;
  $('save-post').textContent=published?'Update published post':'Save draft';
  $('post-state').textContent=archived?'Archived':published?'Published':state.selected?'Draft':'New draft';
  $('post-state').dataset.state=archived?'archived':published?'published':'draft';
  dirtyLabel();
}
function markDirty() { state.dirty=true;dirtyLabel();wordCount(); }
function canLeave() { return !state.dirty||window.confirm('You have unsaved changes. Discard them and continue?'); }
function apiPath(id) { return '/api/admin/posts/'+encodeURIComponent(id); }
async function api(path, options) {
  options=options||{};
  const headers={'Accept':'application/json'};
  if(options.method&&options.method!=='GET') {
    headers['Content-Type']='application/json';
    headers['X-CSRF-Token']=state.session.csrfToken;
  }
  let response;
  try { response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,headers:{...headers,...options.headers}}); }
  catch(error) { throw new ApiError('Could not reach the server. Your unsaved changes are still here.',0,'network'); }
  const type=response.headers.get('content-type')||'';
  if(!type.includes('application/json'))throw new ApiError('Your administrator session needs attention. Sign in again, then reload this page.',response.status,'session');
  const data=await response.json();
  if(!response.ok)throw new ApiError(data.error||'The request could not be completed.',response.status,data.code);
  return data;
}
function failure(error) {
  if(error.status===409) message('This post changed in another session. Your unsaved text is still in the editor. Copy it somewhere safe, then refresh the library and reopen the latest version.');
  else if(error.status===401||error.status===403) message('Your administrator session is no longer valid. Keep a copy of any unsaved text, sign in again, and reload this page.');
  else message(error.message||'Something went wrong. Your unsaved changes are still here.');
}
function categoryLabel(post) {
  if(post.category==='research')return 'Research note';
  if(post.category==='publication')return 'Paper discussion';
  const tags=Array.isArray(post.tags)?post.tags:[];
  if(tags.includes('guide'))return 'Guide';
  if(tags.includes('personal'))return 'Personal';
  return 'Article';
}
function renderList() {
  const count={draft:0,published:0,archived:0};
  state.posts.forEach(p=>{if(Object.hasOwn(count,p.status))count[p.status]++;});
  Object.keys(count).forEach(key=>$(key+'-count').textContent=String(count[key]));
  const search=$('post-search').value.trim().toLowerCase();
  const matches=state.posts.filter(p=>p.status===state.filter&&String(p.title||'').toLowerCase().includes(search));
  $('post-list').replaceChildren();
  $('library-message').textContent=matches.length?'':search?'No titles match this search.':'No '+state.filter+' posts yet.';
  matches.forEach(post=>{
    const button=document.createElement('button');button.type='button';button.className='post-item';button.setAttribute('aria-current',String(!!state.selected&&state.selected.id===post.id));
    const title=document.createElement('span');title.className='post-item-title';title.textContent=post.title||'Untitled';
    const meta=document.createElement('span');meta.className='post-item-meta';meta.textContent=categoryLabel(post)+' · '+(date(post.updatedAt)||'Not dated');
    button.append(title,meta);button.addEventListener('click',()=>openPost(post.id));$('post-list').append(button);
  });
}
async function refreshLibrary() { const data=await api('/api/admin/posts?status=all');state.posts=Array.isArray(data.posts)?data.posts:[];renderList(); }
function clearPreview() {
  if(state.previewController)state.previewController.abort();
  $('preview-frame').removeAttribute('srcdoc');$('preview-frame').hidden=true;$('preview-placeholder').hidden=false;
  $('preview-note').textContent='Save a draft, then open its preview. Unsaved changes never appear in the public article.';
}
function populate(post) {
  state.selected=post||null;state.dirty=false;state.slugEdited=!!post;
  $('post-title').value=post?.title||'';$('post-slug').value=post?.slug||'';
  let category=post?.category||'research';
  const tags=Array.isArray(post?.tags)?post.tags:[];
  if(category==='article'&&tags.includes('guide'))category='article:guide';
  else if(category==='article'&&tags.includes('personal'))category='article:personal';
  $('post-category').value=category;
  $('post-excerpt').value=post?.excerpt||'';$('post-body').value=post?.body||'';
  $('post-bibliography').value=post?.bibliography||'';$('post-doi').value=post?.doi||'';
  $('post-tags').value=tags.filter(tag=>!['guide','personal'].includes(tag)).join(', ');
  $('post-timestamps').textContent=post?'Version '+post.version+' · Updated '+(date(post.updatedAt)||'just now')+(post.publishedAt?' · First published '+date(post.publishedAt):''):'This draft has not been saved.';
  clearPreview();wordCount();controls();renderList();message('');
}
function slugify(text) { return text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120).replace(/-+$/,''); }
async function openPost(id) {
  if(state.busy||!canLeave())return;
  try { state.busy=true;controls();const data=await api(apiPath(id));populate(data.post); }
  catch(error){failure(error);}
  finally{state.busy=false;controls();}
}
function collect(status) {
  const title=$('post-title').value.trim(),slug=$('post-slug').value.trim(),body=$('post-body').value;
  if(!title){$('post-title').focus();throw new Error('Add a title before saving.');}
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){$('post-slug').focus();throw new Error('Use a URL slug containing lowercase letters, numbers, and single hyphens.');}
  if(!body.trim()){$('post-body').focus();throw new Error('Add some article text before saving.');}
  const selected=$('post-category').value,parts=selected.split(':');
  let tags=$('post-tags').value.split(',').map(tag=>tag.trim()).filter(Boolean).filter(tag=>!['guide','personal'].includes(tag));
  if(parts[1])tags.push(parts[1]);tags=Array.from(new Set(tags));
  return {title,slug,body,excerpt:$('post-excerpt').value.trim(),category:parts[0],status,tags,bibliography:$('post-bibliography').value.trim(),doi:$('post-doi').value.trim()};
}
async function save(status) {
  if(state.busy)return;
  let fields;try{fields=collect(status);}catch(error){failure(error);return;}
  const prior=state.selected;
  try {
    state.busy=true;controls();message('');
    const data=await api(prior?apiPath(prior.id):'/api/admin/posts',{method:prior?'PUT':'POST',body:JSON.stringify(prior?{...fields,version:prior.version}:fields)});
    if(!data.post)throw new Error('The server did not return the saved article. Refresh the library before trying again.');
    state.filter=data.post.status==='published'?'published':'draft';
    document.querySelectorAll('[data-status]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.status===state.filter)));
    populate(data.post);await refreshLibrary();
    message(status==='published'?'Your article is published.':'Draft saved.', 'success');
  }catch(error){failure(error);}
  finally{state.busy=false;controls();}
}
async function archive() {
  if(!state.selected||state.busy)return;
  if(state.dirty&&!window.confirm('Archive the saved version of this article and discard your unsaved changes?'))return;
  if(!state.dirty&&!window.confirm('Move this article to Archived? It will be removed from public listings and can be restored later.'))return;
  try {
    state.busy=true;controls();
    const data=await api(apiPath(state.selected.id),{method:'DELETE',body:JSON.stringify({version:state.selected.version})});
    populate(data.post);state.filter='archived';document.querySelectorAll('[data-status]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.status===state.filter)));await refreshLibrary();message('Article archived. You can restore it to Drafts.','success');
  }catch(error){failure(error);}
  finally{state.busy=false;controls();}
}
async function restore() {
  if(!state.selected||state.busy)return;
  try{
    state.busy=true;controls();
    const data=await api(apiPath(state.selected.id)+'/restore',{method:'POST',body:JSON.stringify({version:state.selected.version})});
    populate(data.post);state.filter='draft';document.querySelectorAll('[data-status]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.status===state.filter)));await refreshLibrary();message('Article restored as a draft.','success');
  }catch(error){failure(error);}
  finally{state.busy=false;controls();}
}
async function preview() {
  if(!state.selected)return;
  try{
    if(state.previewController)state.previewController.abort();
    state.previewController=new AbortController();
    $('preview-note').textContent='Loading the saved article…';
    const response=await fetch('/api/admin/preview/'+encodeURIComponent(state.selected.id),{credentials:'same-origin',cache:'no-store',signal:state.previewController.signal});
    const contentType=response.headers.get('content-type')||'';
    if(!response.ok||!contentType.includes('text/html'))throw new Error('Could not open the preview. Check your administrator session and try again.');
    const html=await response.text();
    if(response.redirected)throw new Error('Sign in again before opening the preview.');
    $('preview-frame').srcdoc=html;$('preview-frame').hidden=false;$('preview-placeholder').hidden=true;
    $('preview-note').textContent=state.dirty?'Showing the last saved version. Your unsaved changes are not included.':'Showing version '+state.selected.version+'. This preview is private.';
    $('workspace').classList.add('preview-open');
  }catch(error){if(error.name!=='AbortError'){failure(error);$('preview-note').textContent='Preview unavailable.';}}
}
function bindEvents() {
  fieldIds.forEach(id=>$(id).addEventListener('input',markDirty));
  $('post-title').addEventListener('input',()=>{if(!state.slugEdited)$('post-slug').value=slugify($('post-title').value);});
  $('post-slug').addEventListener('input',()=>{state.slugEdited=true;});
  $('post-category').addEventListener('change',markDirty);
  $('post-search').addEventListener('input',renderList);
  $('new-post').addEventListener('click',()=>{if(!state.busy&&canLeave()){populate(null);$('post-title').focus();}});
  $('save-post').addEventListener('click',()=>save(state.selected?.status==='published'?'published':'draft'));
  $('publish-post').addEventListener('click',()=>{try{collect('published');$('publish-title').textContent=$('post-title').value.trim();$('publish-dialog').showModal();}catch(error){failure(error);}});
  $('publish-dialog').addEventListener('close',()=>{if($('publish-dialog').returnValue==='publish')save('published');});
  $('unpublish-post').addEventListener('click',()=>{if(window.confirm('Move this article to Drafts? Readers will no longer be able to open it.'))save('draft');});
  $('archive-post').addEventListener('click',archive);$('restore-post').addEventListener('click',restore);
  $('preview-post').addEventListener('click',preview);$('close-preview').addEventListener('click',()=>$('workspace').classList.remove('preview-open'));
  $('refresh-posts').addEventListener('click',async()=>{try{await refreshLibrary();message('Library refreshed. Current editor contents were kept.','success');}catch(error){failure(error);}});
  $('format-help-toggle').addEventListener('click',()=>{const open=$('format-help').hidden;$('format-help').hidden=!open;$('format-help-toggle').setAttribute('aria-expanded',String(open));});
  document.querySelectorAll('[data-status]').forEach(button=>button.addEventListener('click',()=>{state.filter=button.dataset.status;document.querySelectorAll('[data-status]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));renderList();}));
  $('post-form').addEventListener('submit',event=>event.preventDefault());
  window.addEventListener('beforeunload',event=>{if(state.dirty){event.preventDefault();event.returnValue='';}});
  document.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();if(!state.busy&&state.selected?.status!=='archived')save(state.selected?.status==='published'?'published':'draft');}});
}
async function start(){
  try{
    state.session=await api('/api/admin/session');
    if(!state.session.email||!state.session.csrfToken)throw new Error('Administrator access is not configured yet.');
    $('account-email').textContent=state.session.email;
    await refreshLibrary();bindEvents();populate(null);
    $('access-panel').hidden=true;$('workspace').hidden=false;
  }catch(error){
    $('account-email').textContent='Access unavailable';
    const panel=$('access-panel');panel.replaceChildren();
    const h=document.createElement('h1');h.textContent='Workspace unavailable';
    const p=document.createElement('p');p.textContent=error.status===401||error.status===403?'Sign in with the approved administrator account to open this workspace.':error.message||'The editor is not configured yet.';
    const button=document.createElement('button');button.type='button';button.className='button secondary';button.textContent='Reload workspace';button.addEventListener('click',()=>window.location.reload());
    panel.append(h,p,button);
  }
}
start();
})();

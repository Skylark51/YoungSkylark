import { renderSite } from './site-template.js';
const SITE_ORIGIN = 'https://youngskylark.com';
const MAX_REQUEST_BYTES = 200000;
const jwksCache = new Map();
const JSON_HEADERS = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex'};
class HttpError extends Error { constructor(status, message, code='request_error'){super(message);this.status=status;this.code=code;} }
const fail = (status,message,code) => {throw new HttpError(status,message,code);};
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});
export function escapeHTML(value=''){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const xml = escapeHTML;
function base64url(bytes){let result='';for(const byte of bytes)result+=String.fromCharCode(byte);return btoa(result).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function unbase64url(value){if(!/^[A-Za-z0-9_-]+$/.test(value))throw new Error('Bad base64url');return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));}
function jwtJSON(value){return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(unbase64url(value)));}
function teamIssuer(env){
  const raw=String(env.ACCESS_TEAM_DOMAIN||'').trim().replace(/\/$/,'');
  let url;
  try{url=new URL(raw.startsWith('https://')?raw:'https://'+raw);}catch{fail(503,'Administrator sign-in is not configured.','auth_not_configured');}
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!/^([a-z0-9][a-z0-9-]*)\.cloudflareaccess\.com$/.test(url.hostname))fail(503,'Administrator sign-in is not configured.','auth_not_configured');
  if(!/^[a-fA-F0-9]{64}$/.test(String(env.ACCESS_AUD||''))||!/^\S+@\S+\.\S+$/.test(String(env.ADMIN_EMAIL||'')))fail(503,'Administrator sign-in is not configured.','auth_not_configured');
  return url.origin;
}
async function signingKeys(issuer,kid){
  const now=Date.now(),cached=jwksCache.get(issuer);
  if(cached&&cached.expires>now&&cached.keys.some(k=>k.kid===kid))return cached.keys;
  if(cached&&cached.lastFetch>now-30000)fail(401,'Please sign in again.','invalid_session');
  const response=await fetch(issuer+'/cdn-cgi/access/certs',{redirect:'manual'});
  if(!response.ok)fail(503,'The sign-in service is temporarily unavailable.','auth_unavailable');
  const data=await response.json();
  if(!Array.isArray(data.keys)||data.keys.length>20)fail(503,'The sign-in service returned invalid signing keys.','auth_unavailable');
  const keys=data.keys.filter(k=>k.kty==='RSA'&&(!k.alg||k.alg==='RS256')&&(!k.use||k.use==='sig'));
  jwksCache.set(issuer,{keys,expires:now+600000,lastFetch:now});
  return keys;
}
export async function authenticate(request,env){
  const issuer=teamIssuer(env);
  if(new URL(request.url).origin!==SITE_ORIGIN)fail(403,'Administrator access is available on youngskylark.com only.','wrong_host');
  const raw=request.headers.get('Cf-Access-Jwt-Assertion');
  if(!raw||raw.length>16384)fail(401,'Sign in through Cloudflare Access to continue.','sign_in_required');
  let payload,phase='parse_parts';
  try{
    const pieces=raw.split('.');
    if(pieces.length!==3)throw new Error('Invalid JWT');
    phase='parse_header';
    const header=jwtJSON(pieces[0]);
    if(!header||typeof header!=='object'||Array.isArray(header))throw new Error('Invalid header');
    phase='parse_payload';
    payload=jwtJSON(pieces[1]);
    if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new Error('Invalid payload');
    phase='header_algorithm';
    if(header.alg!=='RS256'||typeof header.kid!=='string'||header.kid.length>200||header.crit)throw new Error('Invalid algorithm');
    const now=Math.floor(Date.now()/1000),aud=Array.isArray(payload.aud)?payload.aud:[payload.aud];
    phase='claims_issuer';
    if(payload.iss!==issuer)throw new Error('Issuer mismatch');
    phase='claims_audience';
    if(!aud.includes(env.ACCESS_AUD))throw new Error('Audience mismatch');
    phase='claims_expiry';
    if(typeof payload.exp!=='number'||payload.exp<=now||!Number.isFinite(payload.exp))throw new Error('Invalid expiry');
    phase='claims_not_before';
    if(payload.nbf!==undefined&&(typeof payload.nbf!=='number'||payload.nbf>now||!Number.isFinite(payload.nbf)))throw new Error('Invalid not-before');
    phase='signature_key_fetch';
    const keys=await signingKeys(issuer,header.kid),jwk=keys.find(k=>k.kid===header.kid);
    phase='signature_key_match';
    if(!jwk)throw new Error('Unknown key');
    phase='signature_key_import';
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    phase='signature_verify';
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,unbase64url(pieces[2]),new TextEncoder().encode(pieces[0]+'.'+pieces[1])))throw new Error('Invalid signature');
    // Access asserts this identity after its configured login policy. Cloudflare Access does not
    // normally supply an email_verified claim. An explicitly false claim is rejected.
    phase='email_allowlist';
    if(typeof payload.email!=='string'||payload.email_verified===false||payload.email.trim().toLowerCase()!==env.ADMIN_EMAIL.trim().toLowerCase())fail(403,'This account is not allowed to edit the site (email_allowlist).','not_an_administrator');
  }catch(error){
    if(error instanceof HttpError)throw error;
    // Fixed diagnostic names contain no claim values, tokens, identities, or credentials.
    fail(401,'Your session could not be verified ('+phase+'). Please sign in again.','invalid_session_'+phase);
  }
  const csrfToken=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw+'\n'+SITE_ORIGIN+'\nYoungSkylark CMS'))));
  return {email:payload.email,csrfToken};
}
async function requestJSON(request,session){
  if(request.headers.get('origin')!==SITE_ORIGIN)fail(403,'This request must come from the site editor.','invalid_origin');
  if(request.headers.get('x-csrf-token')!==session.csrfToken)fail(403,'Refresh the editor and try again.','invalid_csrf');
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail(415,'Send JSON data.','unsupported_content_type');
  const length=Number(request.headers.get('content-length')||0);
  if(length>MAX_REQUEST_BYTES)fail(413,'The post is too large.','request_too_large');
  const reader=request.body?.getReader();let chunks=[],size=0;
  if(reader){while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>MAX_REQUEST_BYTES){await reader.cancel();fail(413,'The post is too large.','request_too_large');}chunks.push(part.value);}}
  const buffer=new Uint8Array(size);let offset=0;for(const chunk of chunks){buffer.set(chunk,offset);offset+=chunk.length;}
  let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffer));}catch{fail(400,'The request contains invalid JSON.','invalid_json');}
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Send a post object.','invalid_json');
  return value;
}
function textField(data,name,max,required=false){
  const value=data[name]??'';
  if(typeof value!=='string'||value.length>max)fail(400,name+' must be text up to '+max+' characters.','invalid_field');
  const result=value.trim();if(required&&!result)fail(400,name+' is required.','invalid_field');return result;
}
export function validatePost(data,current=null){
  const merged={...(current||{}),...data};
  const title=textField(merged,'title',200,true),slug=textField(merged,'slug',100,true);
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))fail(400,'Use lowercase letters, numbers, and single hyphens for the slug.','invalid_slug');
  const excerpt=textField(merged,'excerpt',600),body=textField(merged,'body',150000),bibliography=textField(merged,'bibliography',12000);
  let doi=textField(merged,'doi',1000);
  if(doi){if(/^10\.\d{4,9}\/\S+$/i.test(doi))doi='https://doi.org/'+doi;
    let url;try{url=new URL(doi);}catch{fail(400,'Enter a DOI or an HTTPS DOI link.','invalid_doi');}
    if(url.protocol!=='https:'||url.username||url.password||url.hostname!=='doi.org')fail(400,'Use an HTTPS doi.org link or a DOI beginning with 10.','invalid_doi');
    doi=url.href;}
  const category=merged.category||'article',status=merged.status||'draft';
  if(!['article','research','publication'].includes(category))fail(400,'Choose a supported post category.','invalid_category');
  if(!['draft','published','archived'].includes(status))fail(400,'Choose a supported post status.','invalid_status');
  if(status==='published'&&!body)fail(400,'Add some content before publishing.','empty_post');
  const tags=merged.tags??[];
  if(!Array.isArray(tags)||tags.length>12||tags.some(t=>typeof t!=='string'||!t.trim()||t.length>40))fail(400,'Use up to 12 tags, each at most 40 characters.','invalid_tags');
  return {title,slug,excerpt,body,bibliography,doi,category,status,tags:[...new Set(tags.map(t=>t.trim()))]};
}
function mapPost(row){
  if(!row)return null;
  return {id:row.id,title:row.title,slug:row.slug,excerpt:row.excerpt,body:row.body,category:row.category,status:row.status,bibliography:row.bibliography,doi:row.doi,tags:JSON.parse(row.tags||'[]'),version:row.version,createdAt:row.created_at,updatedAt:row.updated_at,publishedAt:row.published_at};
}
function database(env){if(!env.DB||typeof env.DB.prepare!=='function')fail(503,'Publishing storage is not configured yet.','storage_not_configured');return env.DB;}
const allColumns='id,title,slug,excerpt,body,category,status,bibliography,doi,tags,version,created_at,updated_at,published_at';
const listColumns='id,title,slug,excerpt,category,status,bibliography,doi,tags,version,created_at,updated_at,published_at';
async function byId(db,id){return mapPost(await db.prepare('SELECT '+allColumns+' FROM posts WHERE id = ?').bind(id).first());}
function assertVersion(data,current){if(!Number.isInteger(data.version)||data.version!==current.version)fail(409,'This post changed in another session. Reload it before saving.','version_conflict');}
async function changePost(db,id,data,{archive=false,restore=false}={}){
  const current=await byId(db,id);if(!current)fail(404,'Post not found.','not_found');assertVersion(data,current);
  const post=validatePost({...data,...(archive?{status:'archived'}:{}),...(restore?{status:'draft'}:{})},current),now=new Date().toISOString();
  const publishedAt=post.status==='published'?(current.publishedAt||now):current.publishedAt;
  const result=await db.prepare('UPDATE posts SET title=?,slug=?,excerpt=?,body=?,category=?,status=?,bibliography=?,doi=?,tags=?,version=version+1,updated_at=?,published_at=? WHERE id=? AND version=?')
    .bind(post.title,post.slug,post.excerpt,post.body,post.category,post.status,post.bibliography,post.doi,JSON.stringify(post.tags),now,publishedAt,id,current.version).run();
  if(result.meta?.changes!==1)fail(409,'This post changed in another session. Reload it before saving.','version_conflict');
  return byId(db,id);
}
function safeURL(value,image=false){
  try{const url=new URL(value,SITE_ORIGIN);if(url.username||url.password)return null;
    if(image&&url.protocol!=='https:')return null;
    if(!image&&!['https:','http:','mailto:'].includes(url.protocol))return null;
    return url.href;
  }catch{return null;}
}
function inline(source){
  // Tokenize before escaping. Raw HTML is always escaped; only exact sub/sup tags below are supported.
  let out='',i=0;const token=new RegExp("!\\[([^\\]\\n]{0,300})\\]\\(([^\\s)]{1,2000})\\)|\\[([^\\]\\n]{1,500})\\]\\(([^\\s)]{1,2000})\\)|`([^`\\n]+)`|\\*\\*([^*\\n]+)\\*\\*|\\*([^*\\n]+)\\*|<(sub|sup)>([^<\\n]{1,200})<\\/\\8>","g");let match;
  while((match=token.exec(source))){out+=escapeHTML(source.slice(i,match.index));i=token.lastIndex;
    if(match[1]!==undefined){const href=safeURL(match[2],true);out+=href?'<img src="'+escapeHTML(href)+'" alt="'+escapeHTML(match[1])+'" loading="lazy" referrerpolicy="no-referrer">':escapeHTML(match[0]);}
    else if(match[3]!==undefined){const href=safeURL(match[4]);out+=href?'<a href="'+escapeHTML(href)+'" rel="noopener noreferrer">'+escapeHTML(match[3])+'</a>':escapeHTML(match[0]);}
    else if(match[5]!==undefined)out+='<code>'+escapeHTML(match[5])+'</code>';
    else if(match[6]!==undefined)out+='<strong>'+escapeHTML(match[6])+'</strong>';
    else if(match[7]!==undefined)out+='<em>'+escapeHTML(match[7])+'</em>';
    else if(match[8]!==undefined)out+='<'+match[8]+'>'+escapeHTML(match[9])+'</'+match[8]+'>';
    else out+=escapeHTML(match[0]);
  }
  return out+escapeHTML(source.slice(i));
}
export function safeMarkdown(source){
  const lines=String(source||'').replace(/\r\n?/g,'\n').split('\n'),out=[];let paragraph=[],list=null,code=null;
  const flushParagraph=()=>{if(paragraph.length){out.push('<p>'+inline(paragraph.join('\n')).replace(/\n/g,'<br>')+'</p>');paragraph=[];}};
  const closeList=()=>{if(list){out.push('</'+list+'>');list=null;}};
  for(const line of lines){
    if(code!==null){if(/^\s*```/.test(line)){out.push('<pre><code>'+escapeHTML(code.join('\n'))+'</code></pre>');code=null;}else code.push(line);continue;}
    if(/^\s*```/.test(line)){flushParagraph();closeList();code=[];continue;}
    if(!line.trim()){flushParagraph();closeList();continue;}
    const heading=line.match(/^(#{1,6})\s+(.+)$/);
    if(heading){flushParagraph();closeList();const level=Math.min(6,heading[1].length+1);out.push('<h'+level+'>'+inline(heading[2])+'</h'+level+'>');continue;}
    const item=line.match(/^\s*(?:([-*])|\d+\.)\s+(.+)$/);
    if(item){flushParagraph();const kind=item[1]?'ul':'ol';if(list!==kind){closeList();out.push('<'+kind+'>');list=kind;}out.push('<li>'+inline(item[2])+'</li>');continue;}
    closeList();paragraph.push(line);
  }
  flushParagraph();closeList();if(code!==null)out.push('<pre><code>'+escapeHTML(code.join('\n'))+'</code></pre>');return out.join('\n');
}
function dateText(value){return value?new Date(value).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}):'';}
function pageShell(title,description,content,{path='/',noindex=false}={}){
  const canonical=SITE_ORIGIN+path;
  let html=renderSite(title,description,content,'writing');
  html=html.replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>/gi,'')
    .replace(/<meta\b[^>]*\bproperty=["']og:url["'][^>]*>/gi,'');
  const metadata='<link rel="canonical" href="'+escapeHTML(canonical)+'"><meta property="og:url" content="'+escapeHTML(canonical)+'">';
  if(noindex)html=html.replace(/<meta\b[^>]*\bname=["']robots["'][^>]*>/gi,'');
  return html.replace('</head>',metadata+(noindex?'<meta name="robots" content="noindex,nofollow">':'')+'</head>');
}
function htmlResponse(html,status=200,privatePage=false){return new Response(html,{status,headers:{'content-type':'text/html; charset=utf-8','cache-control':privatePage?'no-store':'public, max-age=0, must-revalidate','x-content-type-options':'nosniff',...(privatePage?{'x-robots-tag':'noindex,nofollow','referrer-policy':'same-origin'}:{})}});}
function renderPost(post,preview=false){
  return pageShell(post.title,post.excerpt,'<article class="article cms-article">'+(preview?'<p class="callout">Administrator preview · '+escapeHTML(post.status)+'</p>':'')+'<p class="eyebrow">'+escapeHTML(post.category)+' · '+escapeHTML(dateText(post.publishedAt||post.updatedAt))+'</p><h1>'+escapeHTML(post.title)+'</h1>'+(post.excerpt?'<p class="article-deck">'+escapeHTML(post.excerpt)+'</p>':'')+'<div class="post-body">'+safeMarkdown(post.body)+'</div>'+(preview?'':'<section class="ad-placement" data-ad-placement="article" aria-label="Advertisement" hidden></section>')+(post.bibliography?'<section class="bibliography"><h2>Reference</h2><p>'+escapeHTML(post.bibliography).replace(/\n/g,'<br>')+'</p></section>':'')+(post.doi?'<p><a href="'+escapeHTML(post.doi)+'" rel="noopener noreferrer">Read the paper ↗</a></p>':'')+(post.tags.length?'<p class="post-tags">'+post.tags.map(tag=>'<span>'+escapeHTML(tag)+'</span>').join(' ')+'</p>':'')+'</article>',{path:'/posts/'+post.slug,noindex:preview});
}
async function publicPosts(db){const results=await db.prepare('SELECT '+listColumns+' FROM posts WHERE status = ? ORDER BY published_at DESC,created_at DESC LIMIT 1000').bind('published').all();return (results.results||[]).map(mapPost);}
async function handleAdmin(request,env,url){
  const session=await authenticate(request,env);
  if(url.pathname==='/admin'||url.pathname==='/admin/'||url.pathname==='/admin.html'){
    if(request.method!=='GET'&&request.method!=='HEAD')fail(405,'Method not allowed.','method_not_allowed');
    const response=await env.ASSETS.fetch(new Request(SITE_ORIGIN+'/admin',request));
    const headers=new Headers(response.headers);headers.set('cache-control','no-store');headers.set('x-robots-tag','noindex,nofollow');headers.set('x-frame-options','DENY');return new Response(response.body,{status:response.status,headers});
  }
  if(url.pathname==='/api/admin/session'){if(request.method!=='GET')fail(405,'Method not allowed.','method_not_allowed');return json(session);}
  const db=database(env),route=url.pathname.match(/^\/api\/admin\/posts(?:\/([0-9a-f-]{36})(?:\/(restore))?)?\/?$/);
  if(url.pathname.startsWith('/api/admin/preview/')){
    if(request.method!=='GET')fail(405,'Method not allowed.','method_not_allowed');
    const id=url.pathname.slice('/api/admin/preview/'.length);if(!/^[0-9a-f-]{36}$/.test(id))fail(404,'Post not found.','not_found');const post=await byId(db,id);if(!post)fail(404,'Post not found.','not_found');return htmlResponse(renderPost(post,true),200,true);
  }
  if(!route)fail(404,'Endpoint not found.','not_found');
  const id=route[1],restore=!!route[2];
  if(request.method==='GET'&&!restore){
    if(id){const post=await byId(db,id);if(!post)fail(404,'Post not found.','not_found');return json({post});}
    const status=url.searchParams.get('status')||'all';if(!['all','draft','published','archived'].includes(status))fail(400,'Unsupported status.','invalid_status');
    const stmt=status==='all'?db.prepare('SELECT '+listColumns+' FROM posts ORDER BY updated_at DESC LIMIT 1000'):db.prepare('SELECT '+listColumns+' FROM posts WHERE status = ? ORDER BY updated_at DESC LIMIT 1000').bind(status);
    return json({posts:(await stmt.all()).results.map(mapPost)});
  }
  const allowed=(!id&&request.method==='POST')||(id&&!restore&&['PUT','DELETE'].includes(request.method))||(id&&restore&&request.method==='POST');
  if(!allowed)fail(405,'Method not allowed.','method_not_allowed');
  const data=await requestJSON(request,session);
  try{
    if(!id){
      const post=validatePost(data),now=new Date().toISOString(),newId=crypto.randomUUID(),publishedAt=post.status==='published'?now:null;
      await db.prepare('INSERT INTO posts (id,title,slug,excerpt,body,category,status,bibliography,doi,tags,version,created_at,updated_at,published_at) VALUES (?,?,?,?,?,?,?,?,?,?,1,?,?,?)')
        .bind(newId,post.title,post.slug,post.excerpt,post.body,post.category,post.status,post.bibliography,post.doi,JSON.stringify(post.tags),now,now,publishedAt).run();
      return json({post:await byId(db,newId)},201);
    }
    return json({post:await changePost(db,id,data,{archive:request.method==='DELETE',restore})});
  }catch(error){if(/UNIQUE constraint failed: posts.slug/.test(error.message||''))fail(409,'This URL slug is already in use. Choose another.','slug_conflict');throw error;}
}
function publicSiteSettings(env){
  const client=String(env.ADSENSE_CLIENT||'');
  const slot=value=>/^\d+$/.test(String(value||''))?String(value):'';
  return {adsenseClient:/^ca-pub-\d{16}$/.test(client)?client:'',slots:{sidebar:slot(env.ADSENSE_SIDEBAR_SLOT),article:slot(env.ADSENSE_ARTICLE_SLOT)},adsEnabled:env.ADSENSE_ENABLED==='true'};
}
async function homepageResponse(request,env){
  const response=await env.ASSETS.fetch(request);
  if(request.method!=='GET'||response.status!==200||!env.DB)return response;
  const marker='<div id="recent-posts"></div>';
  try{
    const source=await response.clone().text();
    if(!source.includes(marker))return response;
    const rows=await env.DB.prepare('SELECT '+listColumns+' FROM posts WHERE status = ? ORDER BY published_at DESC,created_at DESC LIMIT 3').bind('published').all();
    const posts=(rows.results||[]).map(mapPost);
    if(!posts.length)return response;
    const cards=posts.map(post=>'<article class="article-card recent-post-card"><p class="eyebrow">'+escapeHTML(post.category)+' · '+escapeHTML(dateText(post.publishedAt))+'</p><h3><a href="/posts/'+escapeHTML(encodeURIComponent(post.slug))+'">'+escapeHTML(post.title)+'</a></h3><p>'+escapeHTML(post.excerpt)+'</p><a class="text-link" href="/posts/'+escapeHTML(encodeURIComponent(post.slug))+'">Read article ↗</a></article>').join('');
    const headers=new Headers(response.headers);
    for(const name of ['content-length','content-encoding','etag','last-modified'])headers.delete(name);
    headers.set('content-type','text/html; charset=utf-8');
    headers.set('cache-control','public, max-age=0, must-revalidate');
    return new Response(source.replace(marker,'<div id="recent-posts">'+cards+'</div>'),{status:response.status,headers});
  }catch{return response;}
}


const FX_API='https://api.frankfurter.dev/v1/latest?from=USD&to=KRW';
const FX_SOURCE='Frankfurter daily reference rate';
const FX_SOURCE_URL='https://frankfurter.dev/v1/';
let exchangeCache={data:null,expires:0},exchangePending=null,viewHashSecret=null;
function kstDay(milliseconds=Date.now()){return new Date(milliseconds+9*60*60*1000).toISOString().slice(0,10);}
function emptyExchange(){return {rate:null,base:'USD',quote:'KRW',date:null,source:FX_SOURCE,sourceUrl:FX_SOURCE_URL};}
async function latestExchange(){
  if(exchangeCache.expires>Date.now())return exchangeCache.data||emptyExchange();
  if(exchangePending)return exchangePending;
  exchangePending=(async()=>{
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch(FX_API,{redirect:'manual',signal:controller.signal,cf:{cacheTtl:3600,cacheEverything:true}});
      if(!response.ok)throw new Error('Reference rate unavailable');
      const value=await response.json(),rate=value?.rates?.KRW,date=value?.date;
      if(value.base!=='USD'||value.amount!==1||typeof rate!=='number'||!Number.isFinite(rate)||rate<=0||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date+'T00:00:00.000Z'))||new Date(date+'T00:00:00.000Z').toISOString().slice(0,10)!==date)throw new Error('Invalid reference rate');
      const data={rate,base:'USD',quote:'KRW',date,source:FX_SOURCE,sourceUrl:FX_SOURCE_URL};
      exchangeCache={data,expires:Date.now()+3600000};return data;
    }catch{const data=emptyExchange();exchangeCache={data,expires:Date.now()+60000};return data;}
    finally{clearTimeout(timer);}
  })();
  try{return await exchangePending;}finally{exchangePending=null;}
}
async function viewTotals(env){
  try{
    if(!env.DB)return {today:null,total:null,history:[]};
    const todayDate=kstDay(),end=Date.parse(todayDate+'T00:00:00Z');
    const windowStart=new Date(end-29*86400000).toISOString().slice(0,10);
    const results=await env.DB.batch([
      env.DB.prepare('SELECT COALESCE(SUM(CASE WHEN day_kst = ? THEN views ELSE 0 END),0) AS today, COALESCE(SUM(views),0) AS total, MIN(day_kst) AS first_day FROM view_counts WHERE day_kst <= ?').bind(todayDate,todayDate),
      env.DB.prepare('SELECT day_kst,views FROM view_counts WHERE day_kst >= ? AND day_kst <= ? ORDER BY day_kst').bind(windowStart,todayDate)
    ]);
    const row=results[0].results[0];
    const today=Number(row?.today),total=Number(row?.total);
    if(!Number.isSafeInteger(today)||!Number.isSafeInteger(total)||today<0||total<0)throw new Error('Invalid totals');
    if(!row.first_day)return {today,total,history:[]};
    const first=Date.parse(row.first_day+'T00:00:00Z');
    if(!Number.isFinite(first)||first>end)throw new Error('Invalid history date');
    const start=Math.max(first,end-29*86400000),startDate=new Date(start).toISOString().slice(0,10);
    const rows=results[1].results||[];
    const daily=new Map();let recentSum=0;
    for(const day of rows){const count=Number(day.views);if(!Number.isSafeInteger(count)||count<0)throw new Error('Invalid daily views');daily.set(day.day_kst,count);recentSum+=count;}
    let cumulative=total-recentSum;if(cumulative<0)throw new Error('Invalid cumulative views');
    const history=[];
    for(let time=start;time<=end;time+=86400000){const date=new Date(time).toISOString().slice(0,10);cumulative+=daily.get(date)||0;history.push({date,total:cumulative});}
    return {today,total,history};
  }catch{return {today:null,total:null,history:[]};}
}
const staticViewPaths=new Set(['/','/research','/tools','/percentage','/word-counter','/number-summary','/mean-vs-median','/about','/privacy']);
function normalizeViewPath(value){
  if(typeof value!=='string'||value.length>300||!value.startsWith('/')||value.startsWith('//'))return null;
  try{
    const target=new URL(value,SITE_ORIGIN);if(target.origin!==SITE_ORIGIN)return null;
    let pathname=decodeURIComponent(target.pathname);
    if(pathname.includes('\\')||pathname.includes('\0'))return null;
    pathname=pathname.replace(/\/{2,}/g,'/');
    if(pathname==='/index.html')return '/';
    pathname=pathname.replace(/\.html$/,'').replace(/\/$/,'')||'/';
    return pathname;
  }catch{return null;}
}
async function knownViewPath(path,env){
  if(path==='/writing')return true;
  if(staticViewPaths.has(path)){
    const response=await env.ASSETS.fetch(new Request(SITE_ORIGIN+path,{method:'HEAD'}));
    return response.status===200&&/text\/html/i.test(response.headers.get('content-type')||'');
  }
  if(/^\/posts\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path)){
    if(!env.DB)return false;
    const row=await env.DB.prepare('SELECT id FROM posts WHERE slug = ? AND status = ?').bind(path.slice(7),'published').first();
    return !!row;
  }
  return false;
}
async function viewInput(request){
  if(request.headers.get('origin')!==SITE_ORIGIN)fail(403,'This request must come from youngskylark.com.','invalid_origin');
  const site=request.headers.get('sec-fetch-site');if(site&&site!=='same-origin')fail(403,'This request must come from the site.','invalid_origin');
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))fail(415,'Send JSON data.','unsupported_content_type');
  if(Number(request.headers.get('content-length')||0)>2048)fail(413,'The view request is too large.','request_too_large');
  const reader=request.body?.getReader(),chunks=[];let size=0;
  if(reader)while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2048){await reader.cancel();fail(413,'The view request is too large.','request_too_large');}chunks.push(part.value);}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{fail(400,'Send a valid page path.','invalid_json');}
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'Send a valid page path.','invalid_json');return value;
}
async function recordView(request,env){
  if(new URL(request.url).origin!==SITE_ORIGIN)fail(403,'Views are recorded on youngskylark.com only.','wrong_host');
  const input=await viewInput(request),path=normalizeViewPath(input.path);
  if(!path)return json({recorded:false,reason:'excluded_path'});
  const ua=request.headers.get('user-agent')||'';
  if(!ua||/bot|crawler|spider|slurp|headless|preview|facebookexternalhit|lighthouse|monitor|curl|wget|python|httpclient|node|undici/i.test(ua))return json({recorded:false,reason:'excluded_client'});
  if(!env.DB||typeof env.DB.batch!=='function')fail(503,'Page view storage is not configured.','storage_not_configured');
  if(!await knownViewPath(path,env))return json({recorded:false,reason:'excluded_path'});
  // The raw IP and user-agent are used in memory only, then discarded. Only a keyed,
  // time-bucketed digest is stored. No browser cookies or persistent visitor IDs are used.
  // VIEW_COUNT_SALT makes deduplication consistent between isolates; without it an
  // unpredictable isolate-local secret supplies best-effort duplicate suppression.
  if(!viewHashSecret)viewHashSecret=crypto.randomUUID()+crypto.randomUUID();
  const secret=String(env.VIEW_COUNT_SALT||viewHashSecret),now=Date.now(),day=kstDay(now),bucket=Math.floor(now/1800000);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const material=[request.headers.get('CF-Connecting-IP')||'unavailable',ua.slice(0,500),path,day,bucket].join('\n');
  const fingerprint=base64url(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(material))));
  const result=await env.DB.batch([
    env.DB.prepare('INSERT OR IGNORE INTO view_dedup(fingerprint,expires_at) VALUES(?,?)').bind(fingerprint,now+3600000),
    env.DB.prepare('INSERT INTO view_counts(day_kst,views) SELECT ?,1 WHERE changes() = 1 ON CONFLICT(day_kst) DO UPDATE SET views = views + 1').bind(day),
    env.DB.prepare('DELETE FROM view_dedup WHERE expires_at < ?').bind(now)
  ]);
  return json({recorded:Number(result[0]?.meta?.changes)===1});
}

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    try{url.pathname=decodeURIComponent(url.pathname).replace(/\/{2,}/g,'/');}catch{return json({error:'The URL is invalid.',code:'invalid_url'},400);}
    const admin=/^\/admin(?:\.html)?(?:\/|$)/.test(url.pathname)||/^\/api\/admin(?:\/|$)/.test(url.pathname);
    try{
      if(admin)return await handleAdmin(request,env,url);
      if(url.pathname.startsWith('/admin/'))fail(404,'Page not found.','not_found');
      
      if(url.pathname==='/api/views'){
        if(request.method!=='POST')fail(405,'Method not allowed.','method_not_allowed');
        return await recordView(request,env);
      }
      if(url.pathname==='/api/widgets'){
        if(request.method!=='GET')fail(405,'Method not allowed.','method_not_allowed');
        const [views,exchange]=await Promise.all([viewTotals(env),latestExchange()]);
        return json({views,exchange});
      }
      if(!['GET','HEAD'].includes(request.method))fail(405,'Method not allowed.','method_not_allowed');
      if(url.pathname==='/api/site-settings'){if(request.method!=='GET')fail(405,'Method not allowed.','method_not_allowed');return json(publicSiteSettings(env));}
      if(url.pathname==='/'||url.pathname==='/index.html')return homepageResponse(request,env);
      if(url.pathname==='/writing'||url.pathname==='/writing/'){
        const posts=await publicPosts(database(env));
        const content='<section class="section cms-writing"><p class="eyebrow">Notes, methods & ideas</p><h1>Writing</h1><p>Research notes, paper introductions, and practical guides.</p><div class="writing-list">'+'<article class="article-card"><p class="eyebrow">Practical guide</p><h2><a href="/mean-vs-median">Mean or median? Know what you’re measuring.</a></h2><p>A worked example of how an outlier changes the mean and median.</p><a class="text-link" href="/mean-vs-median">Read the guide ↗</a></article>'+(posts.length?posts.map(post=>'<article class="article-card"><p class="eyebrow">'+escapeHTML(post.category)+' · '+escapeHTML(dateText(post.publishedAt))+'</p><h2><a href="/posts/'+escapeHTML(post.slug)+'">'+escapeHTML(post.title)+'</a></h2><p>'+escapeHTML(post.excerpt)+'</p><a class="text-link" href="/posts/'+escapeHTML(post.slug)+'">Read article ↗</a></article>').join(''):'<p class="empty">New writing will appear here as it is published.</p>')+'</div></section>';
        return htmlResponse(pageShell('Writing','Research notes, paper introductions, and practical guides.',content,{path:'/writing'}));
      }
      if(url.pathname.startsWith('/posts/')){
        const slug=url.pathname.slice(7).replace(/\/$/,'');
        if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))fail(404,'Post not found.','not_found');
        const post=mapPost(await database(env).prepare('SELECT '+allColumns+' FROM posts WHERE slug = ? AND status = ?').bind(slug,'published').first());
        if(!post)fail(404,'Post not found.','not_found');
        return htmlResponse(renderPost(post));
      }
      if(url.pathname==='/api/posts'){
        const posts=await publicPosts(database(env));
        return new Response(JSON.stringify({posts:posts.map(({status,...post})=>post)}),{headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
      }
      if(url.pathname==='/sitemap.xml'){
        const paths=['/','/research','/writing','/tools','/percentage','/word-counter','/number-summary','/mean-vs-median','/about','/privacy'],posts=env.DB?await publicPosts(env.DB):[];
        const body='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+paths.map(path=>'<url><loc>'+xml(SITE_ORIGIN+path)+'</loc></url>').join('')+posts.map(post=>'<url><loc>'+xml(SITE_ORIGIN+'/posts/'+post.slug)+'</loc><lastmod>'+xml(post.updatedAt)+'</lastmod></url>').join('')+'</urlset>';
        return new Response(body,{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=0, must-revalidate'}});
      }
      return env.ASSETS.fetch(request);
    }catch(error){
      const status=error instanceof HttpError?error.status:500,code=error instanceof HttpError?error.code:'internal_error';
      const message=error instanceof HttpError?error.message:'The request could not be completed. Please try again.';
      if(admin||url.pathname.startsWith('/api/'))return json({error:message,code},status);
      return htmlResponse(pageShell(status===404?'Page not found':'Temporarily unavailable',message,'<section class="article"><h1>'+(status===404?'Page not found':'Temporarily unavailable')+'</h1><p>'+escapeHTML(message)+'</p><a class="btn" href="/">Return home</a></section>',{noindex:true}),status,true);
    }
  }
};

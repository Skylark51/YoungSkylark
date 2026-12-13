
const CMS_ORIGIN='https://youngskylark.com';
const CMS_DEFAULTS={visibility:'public',publishAt:null,kind:'post',pinned:false,categoryId:null,topic:'',thumbnail:'',allowComments:true,allowLikes:true,allowSearch:true,allowShare:true,allowExternalShare:true,license:'all-rights-reserved'};
const CMS_VISIBILITY=['public','private','password','neighbors','mutual'];
const CMS_MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',pdf:'application/pdf',txt:'text/plain',csv:'text/csv',zip:'application/zip',ics:'text/calendar',mp3:'audio/mpeg',mp4:'video/mp4'};
function cmsError(status,message,code='invalid_field'){const error=new Error(message);error.status=status;error.code=code;throw error;}
function cmsEscape(value=''){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function cmsEntities(value){return String(value).replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|nbsp));?/gi,(_,dec,hex,name)=>{if(name)return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0'}[name.toLowerCase()];const n=parseInt(dec||hex,dec?10:16);return n>0&&n<=0x10ffff?String.fromCodePoint(n):'\ufffd';});}
function cmsURL(value,{media=false,iframe=false}={}){
  const text=cmsEntities(value).replace(/[\u0000-\u001f\u007f]/g,'').trim();
  if(text.startsWith('/api/admin/media/')){const match=text.match(/^\/api\/admin\/media\/([0-9a-f-]{36})\/file$/);if(match)return '/media/'+match[1];}
  if(/^\/media\/[0-9a-f-]{36}$/.test(text))return text;
  try{
    const url=new URL(text,CMS_ORIGIN);if(url.username||url.password)return null;
    if(url.origin===CMS_ORIGIN){const privateMedia=url.pathname.match(/^\/api\/admin\/media\/([0-9a-f-]{36})\/file$/);if(privateMedia)return '/media/'+privateMedia[1];}
    if(iframe){
      if(url.protocol!=='https:'||url.port)return null;
      if(['youtube.com','www.youtube.com','youtube-nocookie.com','www.youtube-nocookie.com'].includes(url.hostname)&&/^\/embed\/[A-Za-z0-9_-]{6,20}$/.test(url.pathname)){url.hostname='www.youtube-nocookie.com';const start=url.searchParams.get('start');url.search='';if(start&&/^\d{1,7}$/.test(start))url.searchParams.set('start',start);return url.href;}
      if(url.hostname==='player.vimeo.com'&&/^\/video\/\d{1,15}$/.test(url.pathname)){url.search='?dnt=1';return url.href;}return null;
    }
    if(media&&url.protocol!=='https:')return null;
    if(!media&&!['https:','http:','mailto:'].includes(url.protocol))return null;
    if(text.startsWith('/')&&url.origin===CMS_ORIGIN)return url.pathname+url.search+url.hash;
    return url.href;
  }catch{return null;}
}
function cmsStyle(value){
  const styles=[];
  for(const part of cmsEntities(value).split(';')){
    const index=part.indexOf(':');if(index<0)continue;const name=part.slice(0,index).trim().toLowerCase(),v=part.slice(index+1).trim();
    let safe=false;
    if(['color','background-color','background'].includes(name))safe=/^(#[0-9a-f]{3,8}|[a-z]{1,24}|rgba?\(\s*[\d.%,\s]+\))$/i.test(v)&&!/^inherit|initial|unset$/i.test(v);
    if(name==='font-family')safe=/^[a-zA-Z0-9 ,"_'\-]{1,120}$/.test(v);
    if(name==='font-size')safe=/^(?:[89]|[1-9]\d|1[01]\d|120)(?:px|pt)$/.test(v)||/^(?:[0-5](?:\.\d{1,2})?)(?:em|rem)$/.test(v)||/^(?:[5-9]\d|[12]\d\d|300)%$/.test(v);
    if(name==='line-height')safe=/^(?:[0-4](?:\.\d{1,2})?|5)$/.test(v)||/^(?:[89]|[1-9]\d|1\d\d|200)(?:px|%)$/.test(v);
    if(name==='text-align')safe=/^(left|center|right|justify|start|end)$/.test(v);
    if(name==='vertical-align')safe=/^(baseline|sub|super|top|middle|bottom)$/.test(v);
    if(['padding-left','margin-left','text-indent'].includes(name))safe=/^(?:0|[1-9]\d?|[1-3]\d\d|400)(?:px|pt)$/.test(v)||/^(?:0|[1-9]|1\d|20)(?:em|rem)$/.test(v);
    if(['width','height','max-width'].includes(name))safe=/^(?:[1-9]\d{0,3})(?:px|%)$/.test(v)||v==='auto';
    if(name==='font-weight')safe=/^(normal|bold|[1-9]00)$/.test(v);
    if(name==='font-style')safe=/^(normal|italic)$/.test(v);
    if(name==='text-decoration')safe=/^(none|underline|line-through|underline line-through)$/.test(v);
    if(name==='border-collapse')safe=/^(collapse|separate)$/.test(v);
    if(name==='border')safe=/^[0-5]px solid (?:#[0-9a-f]{3,8}|[a-z]{1,20})$/i.test(v);
    if(safe)styles.push((name==='background'?'background-color':name)+':'+v);
  }return styles.join(';');
}
function cmsAttributes(text){
  const attrs={};let cursor=0;
  const re=/\s*([^\s=\/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/gy;
  while(cursor<text.length){if(/^\s*\/?\s*$/.test(text.slice(cursor)))break;re.lastIndex=cursor;const m=re.exec(text);if(!m||m.index!==cursor)return null;cursor=re.lastIndex;const name=m[1].toLowerCase();if(!(name in attrs))attrs[name]=cmsEntities(m[2]??m[3]??m[4]??'');}
  return attrs;
}
export function sanitizeRichHTML(source){
  if(typeof source!=='string'||source.length>150000)cmsError(422,'본문은 150,000자 이하로 작성해 주세요.');
  const allowed=new Set('p div span h1 h2 h3 h4 h5 h6 br strong b em i u s strike del sub sup blockquote pre code ul ol li a img video audio source iframe figure figcaption table thead tbody tfoot tr th td hr font'.split(' '));
  const voids=new Set(['br','img','source','hr']),stack=[],out=[];let blocked=null;
  const token=/<!--[\s\S]*?(?:-->|$)|<![^>]*>|<\/?[A-Za-z][^>]*>|[^<]+|</g;let m;
  while((m=token.exec(source))){
    const raw=m[0];if(raw.startsWith('<!--')||raw.startsWith('<!'))continue;
    const tag=raw.match(/^<(\/)?([A-Za-z][\w:-]*)([\s\S]*?)>$/);
    if(!tag){if(!blocked)out.push(cmsEscape(cmsEntities(raw)));continue;}
    let name=tag[2].toLowerCase();const closing=!!tag[1];
    if(blocked){if(closing&&name===blocked)blocked=null;continue;}
    if(['script','style','template','object','embed','textarea','noscript','svg','math'].includes(name)){if(!closing)blocked=name;continue;}
    if(!allowed.has(name))continue;
    if(closing){const target=name==='font'?'span':name,index=stack.lastIndexOf(target);if(index>=0){for(let j=stack.length-1;j>=index;j--)out.push('</'+stack.pop()+'>');}continue;}
    const attrs=cmsAttributes(tag[3]);if(!attrs)continue;
    let outputName=name==='font'?'span':name,attributes=[];
    if(name==='font'){if(attrs.color)attrs.style=(attrs.style||'')+';color:'+attrs.color;if(attrs.face)attrs.style=(attrs.style||'')+';font-family:'+attrs.face;const sizes={1:'10px',2:'13px',3:'16px',4:'18px',5:'24px',6:'32px',7:'48px'};if(sizes[attrs.size])attrs.style=(attrs.style||'')+';font-size:'+sizes[attrs.size];}
    if(attrs.align&&!attrs.style?.includes('text-align'))attrs.style=(attrs.style||'')+';text-align:'+attrs.align;
    const style=cmsStyle(attrs.style||'');if(style)attributes.push('style="'+cmsEscape(style)+'"');
    if(attrs.title)attributes.push('title="'+cmsEscape(attrs.title.slice(0,300))+'"');
    for(const key of ['data-tex','data-latex'])if(outputName==='span'&&typeof attrs[key]==='string'&&attrs[key].length<=8000)attributes.push(key+'="'+cmsEscape(attrs[key])+'"');
    if(name==='a'){const href=cmsURL(attrs.href||'');if(href)attributes.push('href="'+cmsEscape(href)+'"','rel="noopener noreferrer"');if(attrs.target==='_blank')attributes.push('target="_blank"');}
    if(['img','video','audio','source','iframe'].includes(name)){
      const src=cmsURL(attrs.src||'',{media:true,iframe:name==='iframe'});if(!src)continue;
      attributes.push('src="'+cmsEscape(src)+'"');
      if(name==='img')attributes.push('alt="'+cmsEscape((attrs.alt||'').slice(0,500))+'"','loading="lazy"','referrerpolicy="no-referrer"');
      if(['video','audio'].includes(name))attributes.push('controls','preload="none"');
      if(name==='video'&&attrs.poster){const poster=cmsURL(attrs.poster,{media:true});if(poster)attributes.push('poster="'+cmsEscape(poster)+'"');}
      if(name==='source'&&['video/mp4','audio/mpeg'].includes(attrs.type))attributes.push('type="'+attrs.type+'"');
      if(name==='iframe')attributes.push('loading="lazy"','referrerpolicy="strict-origin-when-cross-origin"','sandbox="allow-scripts allow-same-origin allow-presentation"','allowfullscreen');
      for(const key of ['width','height'])if(/^\d{1,4}$/.test(attrs[key]||''))attributes.push(key+'="'+attrs[key]+'"');
    }
    if(['td','th'].includes(name)){for(const key of ['colspan','rowspan'])if(/^[1-9]\d?$/.test(attrs[key]||''))attributes.push(key+'="'+attrs[key]+'"');if(name==='th'&&['row','col','rowgroup','colgroup'].includes(attrs.scope))attributes.push('scope="'+attrs.scope+'"');}
    if(name==='ol'&&/^-?\d{1,6}$/.test(attrs.start||''))attributes.push('start="'+attrs.start+'"');
    out.push('<'+outputName+(attributes.length?' '+attributes.join(' '):'')+'>');
    if(!voids.has(outputName)){stack.push(outputName);if(stack.length>200)cmsError(422,'본문의 중첩 서식이 너무 많습니다.');}
  }
  while(stack.length)out.push('</'+stack.pop()+'>');return out.join('');
}
function cmsText(value,name,max=200){if(typeof value!=='string'||value.length>max)cmsError(422,name+' 형식을 확인해 주세요.');return value.trim();}
function cmsB64(bytes){let v='';for(const b of bytes)v+=String.fromCharCode(b);return btoa(v).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
function cmsBytes(value){return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));}
export async function hashPostPassword(password){
  if(typeof password!=='string'||password.length<8||password.length>128)cmsError(422,'비밀번호는 8~128자로 입력해 주세요.','invalid_password');
  const salt=crypto.getRandomValues(new Uint8Array(16)),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
  const result=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},key,256);return 'pbkdf2-sha256$100000$'+cmsB64(salt)+'$'+cmsB64(new Uint8Array(result));
}
export async function verifyPostPassword(post,password){
  try{if(typeof password!=='string'||password.length>128||!post.passwordHash)return false;const [algorithm,count,salt,expected]=post.passwordHash.split('$');if(algorithm!=='pbkdf2-sha256'||count!=='100000')return false;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']),actual=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:cmsBytes(salt),iterations:100000},key,256)),wanted=cmsBytes(expected);if(actual.length!==wanted.length)return false;let diff=0;for(let i=0;i<actual.length;i++)diff|=actual[i]^wanted[i];return diff===0;}catch{return false;}
}
export function defaultPostSettings(){return {...CMS_DEFAULTS};}
export function normalizePostSettings(input={},current=CMS_DEFAULTS){
  if(!input||typeof input!=='object'||Array.isArray(input))cmsError(422,'게시글 설정 형식을 확인해 주세요.');
  const merged={...CMS_DEFAULTS,...current,...input},result={};
  if(!CMS_VISIBILITY.includes(merged.visibility))cmsError(422,'공개 범위를 확인해 주세요.');result.visibility=merged.visibility;
  if(!['post','page','notice'].includes(merged.kind))cmsError(422,'글 유형을 확인해 주세요.');result.kind=merged.kind;
  result.publishAt=null;
  if(merged.publishAt){if(typeof merged.publishAt!=='string'||!/(?:Z|[+-]\d{2}:\d{2})$/.test(merged.publishAt)||!Number.isFinite(Date.parse(merged.publishAt)))cmsError(422,'예약 발행 시간을 시간대가 포함된 날짜로 입력해 주세요.');result.publishAt=new Date(merged.publishAt).toISOString();}
  for(const key of ['pinned','allowComments','allowLikes','allowSearch','allowShare','allowExternalShare']){if(typeof merged[key]!=='boolean')cmsError(422,key+' 설정을 확인해 주세요.');result[key]=merged[key];}
  result.categoryId=merged.categoryId===null||merged.categoryId===''?null:cmsText(merged.categoryId,'카테고리',100);
  result.topic=cmsText(merged.topic||'','주제',200);
  result.thumbnail=cmsText(merged.thumbnail||'','대표 이미지',2000);
  if(result.thumbnail&&!cmsURL(result.thumbnail,{media:true}))cmsError(422,'대표 이미지는 HTTPS 주소 또는 업로드한 이미지 주소여야 합니다.');if(result.thumbnail)result.thumbnail=cmsURL(result.thumbnail,{media:true});
  if(!['all-rights-reserved','CC-BY','CC-BY-NC','CC-BY-NC-ND'].includes(merged.license))cmsError(422,'저작권 설정을 확인해 주세요.');result.license=merged.license;
  return result;
}
function cmsParseSettings(row){
  let settings={...CMS_DEFAULTS};try{settings=normalizePostSettings(JSON.parse(row?.settings_json||'{}'));}catch{}
  return {settings:{...settings,hasPassword:!!row?.password_hash},format:row?.format==='html'?'html':'markdown',passwordHash:row?.password_hash||''};
}
export async function attachPostDetails(db,post,{includeSecret=false}={}){
  if(!post)return null;const row=await db.prepare('SELECT settings_json,format,password_hash FROM post_settings WHERE post_id=?').bind(post.id).first(),data=cmsParseSettings(row);return {...post,settings:data.settings,format:data.format,...(includeSecret?{passwordHash:data.passwordHash}:{})};
}
export async function attachManyPostDetails(db,posts,{includeSecret=false}={}){
  if(!posts.length)return [];const rows=[];
  for(let i=0;i<posts.length;i+=80){const ids=posts.slice(i,i+80).map(p=>p.id),result=await db.prepare('SELECT post_id,settings_json,format,password_hash FROM post_settings WHERE post_id IN ('+ids.map(()=>'?').join(',')+')').bind(...ids).all();rows.push(...(result.results||[]));}
  const map=new Map(rows.map(row=>[row.post_id,row]));return posts.map(post=>{const data=cmsParseSettings(map.get(post.id));return {...post,settings:data.settings,format:data.format,...(includeSecret?{passwordHash:data.passwordHash}:{})};});
}
export function postIsDue(post,now=Date.now()){return post?.status==='published'&&(!post.settings?.publishAt||Date.parse(post.settings.publishAt)<=now);}
export function postIsPublic(post,now=Date.now()){return postIsDue(post,now)&&(post.settings?.visibility||'public')==='public';}
export async function preparePostDetails(db,data,current={}){
  const format=data.format??current.format??'markdown';if(!['markdown','html'].includes(format))cmsError(422,'본문 형식을 확인해 주세요.');
  let starting=current.settings||CMS_DEFAULTS;
  if(!current.id){try{const row=await db.prepare('SELECT value FROM cms_settings WHERE id=?').bind('default-post-settings').first();if(row)starting=normalizePostSettings(JSON.parse(row.value));}catch{}}
  const settings=normalizePostSettings(data.settings??{},starting);
  if(settings.categoryId&&!await db.prepare('SELECT id FROM cms_categories WHERE id=?').bind(settings.categoryId).first())cmsError(422,'선택한 카테고리가 없습니다.');
  let passwordHash=current.passwordHash||'';
  if(data.settings?.clearPassword===true)passwordHash='';
  if(data.settings?.password)passwordHash=await hashPostPassword(data.settings.password);
  if(settings.visibility==='password'&&(data.status??current.status)==='published'&&!passwordHash)cmsError(422,'비밀번호 공개로 발행하려면 비밀번호를 입력해 주세요.','password_required');
  const body=String(data.body??current.body??'');
  if(body.length>150000)cmsError(422,'본문은 150,000자 이하로 작성해 주세요.');
  return {format,settings,passwordHash,body:format==='html'?sanitizeRichHTML(body):body};
}
export function detailUpsert(db,id,details,conditional=false){
  const sql='INSERT INTO post_settings(post_id,settings_json,format,password_hash) SELECT ?,?,?,?'+(conditional?' WHERE changes()=1':'')+' ON CONFLICT(post_id) DO UPDATE SET settings_json=excluded.settings_json,format=excluded.format,password_hash=excluded.password_hash';
  return db.prepare(sql).bind(id,JSON.stringify(details.settings),details.format,details.passwordHash);
}
export async function publicPostRecord(db,slug,mapPost,{includeProtected=false}={}){
  const post=await attachPostDetails(db,mapPost(await db.prepare('SELECT * FROM posts WHERE slug=? AND status=?').bind(slug,'published').first()),{includeSecret:includeProtected});
  if(!postIsDue(post)||post.settings.visibility==='private'||(!includeProtected&&post.settings.visibility!=='public'))return null;return post;
}
export async function duePostList(db,mapPost,{includeProtected=false,includeBody=false}={}){
  const columns=includeBody?'*':'id,title,slug,excerpt,category,status,bibliography,doi,tags,version,created_at,updated_at,published_at';
  const result=await db.prepare('SELECT '+columns+' FROM posts WHERE status=? ORDER BY published_at DESC,created_at DESC LIMIT 1000').bind('published').all();
  const posts=await attachManyPostDetails(db,(result.results||[]).map(mapPost),{includeSecret:includeProtected});
  return posts.filter(post=>postIsDue(post)&&post.settings.visibility!=='private'&&(includeProtected||post.settings.visibility==='public')).sort((a,b)=>Number(b.settings.pinned)-Number(a.settings.pinned)||String(b.publishedAt||'').localeCompare(String(a.publishedAt||''))).map(post=>{if(!includeBody)delete post.body;return post;});
}
function cmsMediaObject(row){return{id:row.id,name:row.name,mime:row.mime,size:row.size,url:'/media/'+row.id,privateUrl:'/api/admin/media/'+row.id+'/file',createdAt:row.created_at};}
async function cmsReadBytes(request,max){if(Number(request.headers.get('content-length')||0)>max)cmsError(413,'파일 크기가 제한을 초과했습니다.');const reader=request.body?.getReader(),chunks=[];let size=0;if(reader)while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>max){await reader.cancel();cmsError(413,'파일 크기가 제한을 초과했습니다.');}chunks.push(part.value);}const bytes=new Uint8Array(size);let index=0;for(const chunk of chunks){bytes.set(chunk,index);index+=chunk.length;}return bytes;}
function cmsMagic(bytes,mime){const ascii=(a,b)=>String.fromCharCode(...bytes.slice(a,b));if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(mime==='image/png')return [...bytes.slice(0,8)].join(',')==='137,80,78,71,13,10,26,10';if(mime==='image/gif')return ['GIF87a','GIF89a'].includes(ascii(0,6));if(mime==='image/webp')return ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP';if(mime==='application/pdf')return ascii(0,5)==='%PDF-';if(mime==='application/zip')return bytes[0]===80&&bytes[1]===75&&[[3,4],[5,6],[7,8]].some(pair=>bytes[2]===pair[0]&&bytes[3]===pair[1]);if(mime==='audio/mpeg')return ascii(0,3)==='ID3'||(bytes[0]===255&&(bytes[1]&224)===224);if(mime==='video/mp4')return ascii(4,8)==='ftyp';if(mime==='text/calendar'){try{const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return !text.includes('\0')&&text.trim().startsWith('BEGIN:VCALENDAR')&&text.trim().endsWith('END:VCALENDAR');}catch{return false;}}if(['text/plain','text/csv'].includes(mime)){try{const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return !text.includes('\0');}catch{return false;}}return false;}
export async function adminExtraRoutes(request,env,url,context){
  const path=url.pathname,db=env.DB;
  if(!/^\/api\/admin\/(?:categories|templates|settings|media|stats)(?:\/|$)/.test(path))return null;
  const session=await context.authenticate(request);if(!db)cmsError(503,'게시글 저장소가 아직 연결되지 않았습니다.','storage_not_configured');
  const respond=context.json,method=request.method;
  const match=path.match(/^\/api\/admin\/(categories|templates|settings|media|stats)(?:\/([0-9a-f-]{36})(?:\/(file))?)?\/?$/);if(!match)cmsError(404,'관리자 기능을 찾을 수 없습니다.','not_found');const section=match[1],id=match[2];
  if(section==='stats'){
    if(method!=='GET')cmsError(405,'허용되지 않은 요청입니다.','method_not_allowed');
    const today=context.kstDay(),yesterday=context.kstDay(Date.now()-86400000),since=context.kstDay(Date.now()-29*86400000);
    const rows=(await db.prepare('SELECT day_kst,views FROM view_counts WHERE day_kst>=? ORDER BY day_kst').bind(since).all()).results||[],map=new Map(rows.map(row=>[row.day_kst,Number(row.views)]));
    const base=await db.prepare('SELECT COALESCE(SUM(views),0) AS total,MIN(day_kst) AS first_day FROM view_counts').first(),history=[];
    for(let i=29;i>=0;i--){const date=context.kstDay(Date.now()-i*86400000);if(base?.first_day&&date>=base.first_day)history.push({date,views:map.get(date)||0});}
    const tracking=await db.prepare('SELECT value FROM cms_public_security WHERE name=?').bind('traffic-tracked-since').first(),trackedSince=tracking?.value||null,trackedDay=trackedSince?context.kstDay(Date.parse(trackedSince)):null;
    const daily=(await db.prepare('SELECT day_kst,visitors FROM cms_traffic_daily WHERE day_kst>=? ORDER BY day_kst').bind(since).all()).results||[],visitorMap=new Map(daily.map(row=>[row.day_kst,Number(row.visitors)])),visitorTotal=await db.prepare('SELECT COALESCE(SUM(visitors),0) AS total FROM cms_traffic_daily').first(),visitorHistory=[];
    for(let i=29;i>=0;i--){const date=context.kstDay(Date.now()-i*86400000);if(trackedDay&&date>=trackedDay)visitorHistory.push({date,visitors:visitorMap.get(date)||0});}
    const pageRows=(await db.prepare('SELECT path,SUM(views) AS views FROM cms_traffic_pages WHERE day_kst>=? GROUP BY path ORDER BY views DESC,path LIMIT 10').bind(since).all()).results||[];
    const titles={'/':'Overview','/research':'Research','/writing':'Writing','/tools':'Tools','/percentage':'Percentage calculator','/word-counter':'Word & character counter','/number-summary':'Number summary','/mean-vs-median':'Mean vs. median','/about':'About','/privacy':'Privacy'},popular=[];
    for(const row of pageRows){let title=titles[row.path]||row.path;if(row.path.startsWith('/posts/')){const post=await db.prepare('SELECT title FROM posts WHERE slug=?').bind(row.path.slice(7)).first();if(post)title=post.title;}popular.push({path:row.path,title,views:Number(row.views)});}
    const channelRows=(await db.prepare('SELECT channel,SUM(views) AS views FROM cms_traffic_channels WHERE day_kst>=? GROUP BY channel ORDER BY views DESC').bind(since).all()).results||[],channels=channelRows.map(row=>({channel:row.channel,views:Number(row.views)}));
    const readers=await db.prepare('SELECT COUNT(*) AS count FROM cms_readers WHERE active=1').first();
    return respond({views:{today:base?.first_day&&today>=base.first_day?(map.get(today)||0):null,yesterday:base?.first_day&&yesterday>=base.first_day?(map.get(yesterday)||0):null,total:Number(base?.total||0),history,trackedSince:base?.first_day||null},
      visitors:{today:trackedDay&&today>=trackedDay?(visitorMap.get(today)||0):null,yesterday:trackedDay&&yesterday>=trackedDay?(visitorMap.get(yesterday)||0):null,totalDaily:trackedSince?Number(visitorTotal?.total||0):null,trackedSince,history:visitorHistory},
      popular,channels,readersCount:Number(readers?.count||0),referrers:[],notes:['조회수는 한국 시간 기준이며 30분 내 같은 페이지 반복과 기본 봇을 제외합니다.','추정 방문 기기는 일별 IP·브라우저 조합의 비공개 HMAC 집계입니다. 공유 회선, IP 변경, VPN 등으로 실제 사람 수와 다를 수 있습니다.','일별 추정 방문 기기 합계는 날짜를 넘긴 중복을 제거한 전체 순방문자가 아닙니다.','페이지·유입 유형은 새 추적 시작 후의 최근 30일 데이터만 표시합니다. 직접 유입에는 내부 이동이 포함됩니다.']});
  }
  if(section==='settings'){
    if(!['GET','PUT'].includes(method))cmsError(405,'허용되지 않은 요청입니다.','method_not_allowed');
    const row=await db.prepare('SELECT value FROM cms_settings WHERE id=?').bind('default-post-settings').first();let current=CMS_DEFAULTS;try{current=normalizePostSettings(JSON.parse(row?.value||'{}'));}catch{}
    if(method==='GET')return respond({settings:current});
    const data=await context.readAdminJSON(request,session),settings=normalizePostSettings(data.settings??data,current);
    await db.prepare('INSERT INTO cms_settings(id,value) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value').bind('default-post-settings',JSON.stringify(settings)).run();return respond({settings});
  }
  if(section==='media'){
    if(id&&match[3]==='file'&&method==='GET'){const row=await db.prepare('SELECT * FROM cms_media WHERE id=?').bind(id).first();if(!row)cmsError(404,'파일을 찾을 수 없습니다.','not_found');return mediaResponse(row,true);}
    if(id)cmsError(405,'허용되지 않은 파일 요청입니다.','method_not_allowed');
    if(method==='GET'){const rows=(await db.prepare('SELECT id,name,mime,size,created_at FROM cms_media ORDER BY created_at DESC LIMIT 200').all()).results||[];return respond({media:rows.map(cmsMediaObject)});}
    if(method!=='POST')cmsError(405,'허용되지 않은 요청입니다.','method_not_allowed');
    if(request.headers.get('origin')!==CMS_ORIGIN||request.headers.get('x-csrf-token')!==session.csrfToken)cmsError(403,'편집기를 새로고침한 뒤 다시 시도해 주세요.','invalid_csrf');
    if(!/^multipart\/form-data;\s*boundary=/i.test(request.headers.get('content-type')||''))cmsError(415,'파일 업로드 형식을 확인해 주세요.');
    const bytes=await cmsReadBytes(request,1048576+65536),form=await new Request(request.url,{method:'POST',headers:{'content-type':request.headers.get('content-type')},body:bytes}).formData(),file=form.get('file');
    if(!file||typeof file.arrayBuffer!=='function'||file.size<1||file.size>1048576)cmsError(413,'파일은 1MB 이하로 업로드해 주세요.');
    const name=String(file.name||'').replace(/[\u0000-\u001f\u007f]/g,'').slice(0,200),ext=name.split('.').pop().toLowerCase(),mime=CMS_MIME[ext];
    if(!mime||file.type.toLowerCase()!==mime)cmsError(415,'지원하지 않는 파일 형식입니다.');
    const content=new Uint8Array(await file.arrayBuffer());if(!cmsMagic(content,mime))cmsError(415,'확장자와 실제 파일 형식이 일치하지 않습니다.');
    const newId=crypto.randomUUID(),createdAt=new Date().toISOString();await db.prepare('INSERT INTO cms_media(id,name,mime,size,data,created_at) VALUES(?,?,?,?,?,?)').bind(newId,name,mime,content.length,content.buffer,createdAt).run();
    return respond({media:cmsMediaObject({id:newId,name,mime,size:content.length,created_at:createdAt})},201);
  }
  const table=section==='categories'?'cms_categories':'cms_templates';
  if(method==='GET'&&!id){const columns=section==='categories'?'id,name,slug,description':'id,name,body,format',items=(await db.prepare('SELECT '+columns+' FROM '+table+' ORDER BY name').all()).results||[];return respond({[section]:items});}
  if(method==='DELETE'&&id){await context.readAdminJSON(request,session);if(section==='categories')await db.batch([db.prepare("UPDATE post_settings SET settings_json=json_set(settings_json,'$.categoryId',NULL) WHERE json_extract(settings_json,'$.categoryId')=?").bind(id),db.prepare('DELETE FROM cms_categories WHERE id=?').bind(id)]);else await db.prepare('DELETE FROM cms_templates WHERE id=?').bind(id).run();return respond({deleted:true});}
  if(!((method==='POST'&&!id)||(method==='PUT'&&id&&section==='categories')))cmsError(405,'허용되지 않은 요청입니다.','method_not_allowed');
  const data=await context.readAdminJSON(request,session),name=cmsText(data.name||'','이름',100);if(!name)cmsError(422,'이름을 입력해 주세요.');
  if(section==='categories'){
    const slug=cmsText(data.slug||'','카테고리 주소',100),description=cmsText(data.description||'','설명',600);if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))cmsError(422,'카테고리 주소는 영문 소문자, 숫자, 하이픈으로 입력해 주세요.');
    const category={id:id||crypto.randomUUID(),name,slug,description};try{if(id){const result=await db.prepare('UPDATE cms_categories SET name=?,slug=?,description=? WHERE id=?').bind(name,slug,description,id).run();if(!result.meta?.changes)cmsError(404,'카테고리를 찾을 수 없습니다.');}else await db.prepare('INSERT INTO cms_categories(id,name,slug,description) VALUES(?,?,?,?)').bind(category.id,name,slug,description).run();}catch(error){if(/UNIQUE/.test(error.message))cmsError(409,'같은 주소의 카테고리가 이미 있습니다.','slug_conflict');throw error;}return respond({category},id?200:201);
  }
  const format=data.format||'markdown';if(!['html','markdown'].includes(format))cmsError(422,'서식의 본문 형식을 확인해 주세요.');const body=cmsText(data.body||'','본문',150000),template={id:crypto.randomUUID(),name,body:format==='html'?sanitizeRichHTML(body):body,format};await db.prepare('INSERT INTO cms_templates(id,name,body,format) VALUES(?,?,?,?)').bind(template.id,name,template.body,format).run();return respond({template},201);
}
export function mediaResponse(row,privateFile=false){
  let bytes;if(row.data instanceof ArrayBuffer)bytes=new Uint8Array(row.data);else if(ArrayBuffer.isView(row.data))bytes=new Uint8Array(row.data.buffer,row.data.byteOffset,row.data.byteLength);else bytes=Uint8Array.from(row.data||[]);
  return new Response(bytes,{headers:{'content-type':row.mime,'content-length':String(row.size),'content-disposition':(['application/zip','text/plain','text/csv','text/calendar'].includes(row.mime)?'attachment':'inline')+"; filename*=UTF-8''"+encodeURIComponent(row.name),'cache-control':'no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex',...(privateFile?{'referrer-policy':'same-origin'}:{})}});
}
export async function publicMedia(request,env,url,mapPost,canReadPost){
  const id=url.pathname.match(/^\/media\/([0-9a-f-]{36})$/)?.[1];if(!id)return null;if(!['GET','HEAD'].includes(request.method))cmsError(405,'허용되지 않은 요청입니다.');
  const rows=await duePostList(env.DB,mapPost,{includeProtected:true,includeBody:true}),needle='/media/'+id;
  for(const post of rows){if(![post.body,post.settings.thumbnail].some(value=>String(value||'').includes(needle)))continue;if(!await canReadPost(request,post,env))continue;const row=await env.DB.prepare('SELECT * FROM cms_media WHERE id=?').bind(id).first();if(row)return mediaResponse(row);break;}
  cmsError(404,'파일을 찾을 수 없습니다.','not_found');
}
const cmsSearchCache={expires:0,pages:[]};
export async function searchSite(request,env,url,mapPost){
  const q=(url.searchParams.get('q')||'').trim();if(q.length<1||q.length>120)cmsError(422,'검색어는 1~120자로 입력해 주세요.','invalid_query');const term=q.toLocaleLowerCase('en-US'),results=[];
  const posts=await duePostList(env.DB,mapPost,{includeBody:true});
  for(const post of posts){if(!post.settings.allowSearch)continue;const plain=String(post.body||'').replace(/<[^>]*>/g,' '),haystack=[post.title,post.excerpt,plain,post.tags.join(' ')].join(' ').toLocaleLowerCase('en-US');if(haystack.includes(term))results.push({title:post.title,url:'/posts/'+post.slug,excerpt:post.excerpt||plain.slice(0,180),type:post.settings.kind});}
  if(cmsSearchCache.expires<Date.now()){
    const paths=['/','/research','/tools','/percentage','/word-counter','/number-summary','/mean-vs-median','/about','/privacy'],pages=[];
    for(const path of paths){try{const response=await env.ASSETS.fetch(new Request(CMS_ORIGIN+path));if(response.status!==200)continue;const html=await response.text(),title=cmsEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||path).replace(/\s*\| YoungSkylark$/,''),description=cmsEntities(html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)/i)?.[1]||''),plain=cmsEntities(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();pages.push({title,url:path,excerpt:description||plain.slice(0,180),text:plain,type:path==='/research'?'research':'page'});}catch{}}
    cmsSearchCache.pages=pages;cmsSearchCache.expires=Date.now()+300000;
  }
  for(const page of cmsSearchCache.pages)if([page.title,page.excerpt,page.text].join(' ').toLocaleLowerCase('en-US').includes(term))results.push({title:page.title,url:page.url,excerpt:page.excerpt,type:page.type});
  return results.slice(0,20);
}

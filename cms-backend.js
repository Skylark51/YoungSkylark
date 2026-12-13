import { queryPosts,publicSQL,queriedPost } from './cms-query.js';
import { serveStoredMedia } from './cms-storage.js';

const CMS_ORIGIN='https://youngskylark.com';
const CMS_DEFAULTS={visibility:'public',publishAt:null,kind:'post',pinned:false,categoryId:null,seriesId:null,seriesOrder:0,productionMinutes:null,topic:'',thumbnail:'',allowComments:true,allowLikes:true,allowSearch:true,allowShare:true,allowExternalShare:true,license:'all-rights-reserved'};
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
  result.seriesId=merged.seriesId===null||merged.seriesId===''?null:cmsText(merged.seriesId,'연재',100);
  result.seriesOrder=merged.seriesOrder??0;if(!Number.isSafeInteger(result.seriesOrder)||Math.abs(result.seriesOrder)>1000000)cmsError(422,'연재 순서를 확인해 주세요.');
  result.productionMinutes=merged.productionMinutes===null||merged.productionMinutes===''?null:Number(merged.productionMinutes);if(result.productionMinutes!==null&&(!Number.isFinite(result.productionMinutes)||result.productionMinutes<0||result.productionMinutes>1000000))cmsError(422,'제작 시간은 0~1,000,000분으로 입력해 주세요.');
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
export function postIsDue(post,now=Date.now()){return post?.status==='published'&&(!post.publishedAt||Date.parse(post.publishedAt)<=now)&&(!post.settings?.publishAt||Date.parse(post.settings.publishAt)<=now);}
export function postIsPublic(post,now=Date.now()){return postIsDue(post,now)&&(post.settings?.visibility||'public')==='public';}
export async function preparePostDetails(db,data,current={}){
  const format=data.format??current.format??'markdown';if(!['markdown','html'].includes(format))cmsError(422,'본문 형식을 확인해 주세요.');
  let starting=current.settings||CMS_DEFAULTS;
  if(!current.id){try{const row=await db.prepare('SELECT value FROM cms_settings WHERE id=?').bind('default-post-settings').first();if(row)starting=normalizePostSettings(JSON.parse(row.value));}catch{}}
  const settings=normalizePostSettings(data.settings??{},starting);
  if(settings.categoryId&&!await db.prepare('SELECT id FROM cms_categories WHERE id=?').bind(settings.categoryId).first())cmsError(422,'선택한 카테고리가 없습니다.');
  if(settings.seriesId&&!await db.prepare('SELECT id FROM cms_series WHERE id=?').bind(settings.seriesId).first())cmsError(422,'선택한 연재가 없습니다.');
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
export async function publicPostRecord(db,slug,mapPost,{includeProtected=false}={}){const gate=publicSQL('p','s',new Date().toISOString(),{includeProtected});const row=await db.prepare('SELECT p.*,s.settings_json AS _settings_json,s.format AS _format,s.password_hash AS _password_hash FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE p.slug=? AND '+gate.where).bind(slug,...gate.args).first();return queriedPost(row,{includeSecret:includeProtected});}
export async function duePostList(db,mapPost,{includeProtected=false,includeBody=false}={}){const posts=[];let cursor=null;do{const result=await queryPosts(db,{limit:5000,...(cursor?{cursor}:{})},{internal:true,includeProtected,includeBody,includeSecret:includeProtected});posts.push(...result.posts);cursor=result.nextCursor;}while(cursor);return posts;}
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
    const titles={'/':'Overview','/research':'Research','/writing':'Writing','/tools':'Useful Tools','/percentage':'Percentage calculator','/word-counter':'Word & character counter','/number-summary':'Number summary','/mean-vs-median':'Mean vs. median','/about':'About','/privacy':'Privacy',...{"/energy-converter":"Energy unit converter","/relative-energy":"Relative energy calculator","/photon-converter":"Wavelength & photon energy","/boltzmann-population":"Boltzmann populations","/eyring-rate":"Eyring reaction rate","/thermodynamics":"Thermodynamics calculator","/equilibrium-constant":"Equilibrium constant","/reaction-selectivity":"Reaction selectivity","/molarity":"Molarity & solution preparation","/dilution":"Dilution calculator","/molecular-weight":"Molecular weight calculator","/reaction-equivalents":"Reaction equivalents","/reaction-yield":"Reaction yield calculator","/ideal-gas":"Ideal gas calculator","/pressure-temperature":"Pressure & temperature converter","/compound-interest":"Compound interest & recurring investment","/savings-goal":"Savings goal calculator","/cagr":"Annualized growth rate","/inflation":"Inflation & purchasing power","/loan-payment":"Loan repayment calculator","/investment-return":"Profit, return & break-even","/uncertainty":"Error & uncertainty calculator","/linear-regression":"Linear regression","/interpolation":"Linear interpolation","/significant-figures":"Significant figures & notation","/number-list":"Number list formatter","/text-cleaner":"Text cleaner","/text-diff":"Text comparison","/text-case":"Case converter","/duplicate-lines":"Duplicate line remover","/markdown-table":"Markdown table builder","/reading-time":"Reading & speaking time","/date-calculator":"Date difference & offset","/time-zones":"Time zone converter","/time-sum":"Duration sum calculator","/unit-converter":"Everyday unit converter","/ratio-scaler":"Recipe & mixture scaler"}},popular=[];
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
    const newId=crypto.randomUUID(),createdAt=new Date().toISOString();const budget=Math.min(Number(env.MEDIA_STORAGE_BUDGET_BYTES)||9000000000,9000000000),guard=crypto.randomUUID();try{await db.batch([db.prepare("INSERT INTO cms_atomic_guard(id,ok) VALUES(?,CASE WHEN EXISTS(SELECT 1 FROM cms_storage_quota WHERE name='r2' AND completed_bytes+reserved_bytes+?+(SELECT COALESCE(SUM(size),0) FROM cms_media)<=?) THEN 1 ELSE 0 END)").bind(guard,content.length,budget),db.prepare('INSERT INTO cms_media(id,name,mime,size,data,created_at) VALUES(?,?,?,?,?,?)').bind(newId,name,mime,content.length,content.buffer,createdAt),db.prepare('DELETE FROM cms_atomic_guard WHERE id=?').bind(guard)]);}catch(error){if(/CHECK constraint/.test(error.message))cmsError(409,'파일 저장 용량 상한을 넘습니다.','storage_quota');throw error;}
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
export async function publicMedia(request,env,url,mapPost,canReadPost){const id=url.pathname.match(/^\/media\/([0-9a-f-]{36})$/)?.[1];if(!id)cmsError(404,'파일을 찾을 수 없습니다.');if(!['GET','HEAD'].includes(request.method))cmsError(405,'허용되지 않은 요청입니다.');return serveStoredMedia(request,env,id,{canReadPost});}
const cmsSearchCache={expires:0,pages:[]};
export async function searchSite(request,env,url,mapPost){
  const q=(url.searchParams.get('q')||'').trim();if(q.length<1||q.length>120)cmsError(422,'검색어는 1~120자로 입력해 주세요.','invalid_query');const term=q.toLocaleLowerCase('en-US'),results=[];
  const found=await queryPosts(env.DB,{q,limit:20,cursor:url.searchParams.get('cursor')||undefined,page:url.searchParams.get('page')||1},{includeBody:false,search:true});
  for(const post of found.posts)results.push({title:post.title,url:'/posts/'+post.slug,excerpt:post.excerpt,type:post.settings.kind});
  if(cmsSearchCache.expires<Date.now()){
    const paths=['/','/research','/tools','/percentage','/word-counter','/number-summary','/mean-vs-median','/about','/privacy'],pages=[];
    for(const path of paths){try{const response=await env.ASSETS.fetch(new Request(CMS_ORIGIN+path));if(response.status!==200)continue;const html=await response.text(),title=cmsEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||path).replace(/\s*\| YoungSkylark$/,''),description=cmsEntities(html.match(/<meta\b[^>]*name=["']description["'][^>]*content=["']([^"']*)/i)?.[1]||''),plain=cmsEntities(html.replace(/<script\b[\s\S]*?<\/script>/gi,' ').replace(/<style\b[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();pages.push({title,url:path,excerpt:description||plain.slice(0,180),text:plain,type:path==='/research'?'research':'page'});}catch{}}
    pages.push(...[{"title":"Energy unit converter","url":"/energy-converter","excerpt":"Convert Hartree, eV and molar or particle energy units.","text":"Energy unit converter Convert Hartree, eV and molar or particle energy units. Eh hartree kcal kj 전환 에너지","type":"tool"},{"title":"Relative energy calculator","url":"/relative-energy","excerpt":"Paste named structures and compare their energies.","text":"Relative energy calculator Paste named structures and compare their energies. DFT gaussian 상대에너지","type":"tool"},{"title":"Wavelength & photon energy","url":"/photon-converter","excerpt":"Convert wavelength, wavenumber, frequency and photon energy.","text":"Wavelength & photon energy Convert wavelength, wavenumber, frequency and photon energy. 파장 진동수 분광","type":"tool"},{"title":"Boltzmann populations","url":"/boltzmann-population","excerpt":"Find normalized populations from relative energies and degeneracies.","text":"Boltzmann populations Find normalized populations from relative energies and degeneracies. 분포 점유율","type":"tool"},{"title":"Eyring reaction rate","url":"/eyring-rate","excerpt":"Estimate a first-order rate and compare two activation barriers.","text":"Eyring reaction rate Estimate a first-order rate and compare two activation barriers. 반응속도 활성화","type":"tool"},{"title":"Thermodynamics calculator","url":"/thermodynamics","excerpt":"Solve ΔG = ΔH - TΔS for any one quantity.","text":"Thermodynamics calculator Solve ΔG = ΔH - TΔS for any one quantity. 열역학 자유에너지","type":"tool"},{"title":"Equilibrium constant","url":"/equilibrium-constant","excerpt":"Convert standard reaction free energy and equilibrium constant.","text":"Equilibrium constant Convert standard reaction free energy and equilibrium constant. 평형상수","type":"tool"},{"title":"Reaction selectivity","url":"/reaction-selectivity","excerpt":"Estimate a product ratio and enantiomeric excess from barrier differences.","text":"Reaction selectivity Estimate a product ratio and enantiomeric excess from barrier differences. ee 선택성","type":"tool"},{"title":"Molarity & solution preparation","url":"/molarity","excerpt":"Calculate mass, volume or molar concentration.","text":"Molarity & solution preparation Calculate mass, volume or molar concentration. 몰농도 용액","type":"tool"},{"title":"Dilution calculator","url":"/dilution","excerpt":"Find stock and diluent volumes or a resulting concentration.","text":"Dilution calculator Find stock and diluent volumes or a resulting concentration. 희석","type":"tool"},{"title":"Molecular weight calculator","url":"/molecular-weight","excerpt":"Calculate molar mass and elemental mass percentages from a formula.","text":"Molecular weight calculator Calculate molar mass and elemental mass percentages from a formula. 분자량 화학식","type":"tool"},{"title":"Reaction equivalents","url":"/reaction-equivalents","excerpt":"Turn a reagent table into amounts and equivalents.","text":"Reaction equivalents Turn a reagent table into amounts and equivalents. 당량 시약","type":"tool"},{"title":"Reaction yield calculator","url":"/reaction-yield","excerpt":"Calculate theoretical mass, actual mass or percent yield.","text":"Reaction yield calculator Calculate theoretical mass, actual mass or percent yield. 수율","type":"tool"},{"title":"Ideal gas calculator","url":"/ideal-gas","excerpt":"Solve PV = nRT with explicit laboratory units.","text":"Ideal gas calculator Solve PV = nRT with explicit laboratory units. 기체","type":"tool"},{"title":"Pressure & temperature converter","url":"/pressure-temperature","excerpt":"Convert laboratory pressure and absolute temperature units.","text":"Pressure & temperature converter Convert laboratory pressure and absolute temperature units. 압력 온도","type":"tool"},{"title":"Compound interest & recurring investment","url":"/compound-interest","excerpt":"Compare initial savings, monthly contributions and compound growth.","text":"Compound interest & recurring investment Compare initial savings, monthly contributions and compound growth. 복리 적립식 투자","type":"tool"},{"title":"Savings goal calculator","url":"/savings-goal","excerpt":"Find a monthly contribution or the time needed to reach your goal.","text":"Savings goal calculator Find a monthly contribution or the time needed to reach your goal. 목표 금액 저축","type":"tool"},{"title":"Annualized growth rate","url":"/cagr","excerpt":"Calculate compound annual growth from starting and ending values.","text":"Annualized growth rate Calculate compound annual growth from starting and ending values. 연평균 성장률","type":"tool"},{"title":"Inflation & purchasing power","url":"/inflation","excerpt":"Compare future prices and the purchasing power of a future amount.","text":"Inflation & purchasing power Compare future prices and the purchasing power of a future amount. 물가 구매력","type":"tool"},{"title":"Loan repayment calculator","url":"/loan-payment","excerpt":"Compare fixed-payment and fixed-principal schedules.","text":"Loan repayment calculator Compare fixed-payment and fixed-principal schedules. 대출 상환","type":"tool"},{"title":"Profit, return & break-even","url":"/investment-return","excerpt":"Include purchase and sale fees in your investment arithmetic.","text":"Profit, return & break-even Include purchase and sale fees in your investment arithmetic. 손익분기 수익률","type":"tool"},{"title":"Error & uncertainty calculator","url":"/uncertainty","excerpt":"Calculate relative errors and propagate independent uncertainties.","text":"Error & uncertainty calculator Calculate relative errors and propagate independent uncertainties. 오차 불확도","type":"tool"},{"title":"Linear regression","url":"/linear-regression","excerpt":"Fit y = ax + b to paired data and view the fit.","text":"Linear regression Fit y = ax + b to paired data and view the fit. 선형회귀","type":"tool"},{"title":"Linear interpolation","url":"/interpolation","excerpt":"Interpolate a value between two known points.","text":"Linear interpolation Interpolate a value between two known points. 보간","type":"tool"},{"title":"Significant figures & notation","url":"/significant-figures","excerpt":"Count significant figures and round a number without losing trailing zeros.","text":"Significant figures & notation Count significant figures and round a number without losing trailing zeros. 유효숫자 반올림","type":"tool"},{"title":"Number list formatter","url":"/number-list","excerpt":"Sort, deduplicate, change delimiters or transpose numeric tables.","text":"Number list formatter Sort, deduplicate, change delimiters or transpose numeric tables. 숫자 정리 전치","type":"tool"},{"title":"Text cleaner","url":"/text-cleaner","excerpt":"Tidy copied text, whitespace and broken PDF paragraphs.","text":"Text cleaner Tidy copied text, whitespace and broken PDF paragraphs. 텍스트 줄바꿈 공백","type":"tool"},{"title":"Text comparison","url":"/text-diff","excerpt":"Compare two drafts and highlight added and removed lines.","text":"Text comparison Compare two drafts and highlight added and removed lines. 비교 수정 차이","type":"tool"},{"title":"Case converter","url":"/text-case","excerpt":"Convert text to title case, sentence case, upper case or lower case.","text":"Case converter Convert text to title case, sentence case, upper case or lower case. 대소문자","type":"tool"},{"title":"Duplicate line remover","url":"/duplicate-lines","excerpt":"Remove duplicate lines with optional trimming, case folding and sorting.","text":"Duplicate line remover Remove duplicate lines with optional trimming, case folding and sorting. 중복 제거 목록","type":"tool"},{"title":"Markdown table builder","url":"/markdown-table","excerpt":"Turn spreadsheet cells or delimited text into a Markdown table.","text":"Markdown table builder Turn spreadsheet cells or delimited text into a Markdown table. 마크다운 표","type":"tool"},{"title":"Reading & speaking time","url":"/reading-time","excerpt":"Estimate how long a text takes to read or present.","text":"Reading & speaking time Estimate how long a text takes to read or present. 발표 읽기 시간","type":"tool"},{"title":"Date difference & offset","url":"/date-calculator","excerpt":"Count calendar days between dates or add and subtract days.","text":"Date difference & offset Count calendar days between dates or add and subtract days. 날짜 디데이","type":"tool"},{"title":"Time zone converter","url":"/time-zones","excerpt":"Compare local times across cities, including daylight-saving changes.","text":"Time zone converter Compare local times across cities, including daylight-saving changes. 시차 시간대","type":"tool"},{"title":"Duration sum calculator","url":"/time-sum","excerpt":"Add hours, minutes and seconds from a list of durations.","text":"Duration sum calculator Add hours, minutes and seconds from a list of durations. 시간 합산","type":"tool"},{"title":"Everyday unit converter","url":"/unit-converter","excerpt":"Convert length, area, volume and mass.","text":"Everyday unit converter Convert length, area, volume and mass. 단위 길이 면적 질량 부피","type":"tool"},{"title":"Recipe & mixture scaler","url":"/ratio-scaler","excerpt":"Scale every ingredient or mixture component by the same factor.","text":"Recipe & mixture scaler Scale every ingredient or mixture component by the same factor. 레시피 배합 비율","type":"tool"}]);cmsSearchCache.pages=pages;cmsSearchCache.expires=Date.now()+300000;
  }
  for(const page of cmsSearchCache.pages)if([page.title,page.excerpt,page.text].join(' ').toLocaleLowerCase('en-US').includes(term))results.push({title:page.title,url:page.url,excerpt:page.excerpt,type:page.type});
  return results.slice(0,20);
}

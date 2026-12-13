const ORIGIN='https://youngskylark.com';
const OWN_HOSTS=new Set(['youngskylark.com','www.youngskylark.com']);
const DYNAMIC_PATHS=new Set(['/writing','/reader','/feed.xml','/sitemap.xml','/api/site-config','/api/widgets']);
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
function entities(value){return String(value||'').replace(/&(?:amp|quot|apos|lt|gt|nbsp|#\d+|#x[a-f0-9]+);/gi,token=>{const key=token.slice(1,-1).toLowerCase();const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};if(key in named)return named[key];const code=key.startsWith('#x')?parseInt(key.slice(2),16):parseInt(key.slice(1),10);return code>0&&code<=0x10ffff?String.fromCodePoint(code):'';});}
function attribute(tag,name){const m=new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i').exec(tag);return m?entities(m[1]??m[2]??m[3]??''):null;}
function targets(post){
 const found=[],body=String(post.body||'').replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'');let missingAlt=0;
 for(const match of body.matchAll(/<(?:a|img|video|source|iframe)\b[^>]*>/gi)){const tag=match[0],image=/^<img\b/i.test(tag);if(image&&!attribute(tag,'alt')?.trim())missingAlt++;for(const name of ['href','src']){const url=attribute(tag,name);if(url!==null)found.push(url);}if(image&&attribute(tag,'src')===null)found.push('');}
 if(post.format!=='html'){
 const references=new Map();for(const match of body.matchAll(/^\s{0,3}\[([^\]\n]+)\]:\s*(?:<([^>\n]+)>|(\S+))/gm))references.set(match[1].trim().toLowerCase(),match[2]||match[3]);
 for(const match of body.matchAll(/(!?)\[([^\]\n]*)\]\(/g)){let pos=match.index+match[0].length;while(/\s/.test(body[pos]||'')&&pos<body.length)pos++;let url='';if(body[pos]==='<'){const end=body.indexOf('>',pos+1);if(end>=0)url=body.slice(pos+1,end);}else{let depth=0;for(;pos<body.length;pos++){const c=body[pos];if(c==='\\'&&pos+1<body.length){url+=body[++pos];continue;}if(c==='('){depth++;url+=c;}else if(c===')'){if(!depth)break;depth--;url+=c;}else if(/\s/.test(c)&&!depth)break;else url+=c;}}found.push(entities(url));if(match[1]&&!match[2].trim())missingAlt++;}
 for(const match of body.matchAll(/(!?)\[([^\]\n]*)\]\[([^\]\n]*)\]/g)){const key=(match[3]||match[2]).trim().toLowerCase();if(references.has(key))found.push(entities(references.get(key)));else found.push('');if(match[1]&&!match[2].trim())missingAlt++;}
 for(const match of body.matchAll(/<(https?:\/\/[^<>\s]+)>/g))found.push(entities(match[1]));
 }
 if(post.settings?.thumbnail)found.push(post.settings.thumbnail);
 return {urls:found,missingAlt};
}
const short=value=>String(value).slice(0,110);
export async function auditPostContent(posts,env){
 const db=env?.DB,mediaCache=new Map(),postCache=new Map(),assetCache=new Map();let assetChecks=0;
 async function mediaExists(id){if(!mediaCache.has(id))mediaCache.set(id,(async()=>{if(!db)return null;try{const legacy=await db.prepare('SELECT id FROM cms_media WHERE id=?').bind(id).first();if(legacy)return true;return !!await db.prepare("SELECT id FROM cms_objects WHERE id=? AND status='active'").bind(id).first();}catch{return null;}})());return mediaCache.get(id);}
 async function postState(slug){if(!postCache.has(slug))postCache.set(slug,(async()=>{if(!db)return {unchecked:true};try{return await db.prepare('SELECT id,status FROM posts WHERE slug=?').bind(slug).first();}catch{return {unchecked:true};}})());return postCache.get(slug);}
 async function assetState(path){if(assetCache.has(path))return assetCache.get(path);if(assetChecks>=20)return 'limit';assetChecks++;const result=(async()=>{if(!env?.ASSETS?.fetch)return 'unavailable';try{const response=await env.ASSETS.fetch(new Request(ORIGIN+path,{method:'HEAD',redirect:'manual'}));if(response.status===404||response.status===410)return 'missing';if(response.status>=500||response.status===0)return 'unavailable';if(response.status>=400)return 'restricted';return 'exists';}catch{return 'unavailable';}})();assetCache.set(path,result);return result;}
 const items=[];
 for(const post of posts||[]){
 const issues=[],settings=post.settings||{},external=new Set(),seen=new Set(),plain=entities(String(post.body||'').replace(/<[^>]*>/g,'')).trim();
 const add=text=>{if(!issues.includes(text))issues.push(text);};
 if(!String(post.excerpt||'').trim())add('설명 없음');if(!settings.thumbnail)add('대표 이미지 없음');if(String(post.title||'').length>70)add('검색 제목이 김');if(plain.length<300)add('짧은 본문');if(settings.allowSearch===false)add('검색 노출 비활성화');
 const content=targets(post);if(content.missingAlt)add('이미지 대체 텍스트 없음: '+content.missingAlt+'개');
 for(const rawValue of content.urls){
 const raw=String(rawValue||'').trim();if(seen.has(raw))continue;seen.add(raw);
 if(!raw){add('주소가 없는 링크 또는 이미지');continue;}if(raw.startsWith('#'))continue;
 if(/[\u0000-\u001f\u007f]/.test(raw)||/%(?![\da-f]{2})/i.test(raw)){add('주소 형식 오류: '+short(raw));continue;}
 let url;try{url=new URL(raw,ORIGIN+'/posts/'+encodeURIComponent(post.slug||'preview'));decodeURI(url.pathname);}catch{add('주소 형식 오류: '+short(raw));continue;}
 if(url.protocol==='mailto:'){if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(url.pathname))add('이메일 링크 형식 오류: '+short(raw));continue;}
 if(url.protocol==='tel:'){if(!/^[+\d() .-]+$/.test(url.pathname))add('전화 링크 형식 오류: '+short(raw));continue;}
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password){add('허용하지 않는 주소 형식: '+short(raw));continue;}
 if(!OWN_HOSTS.has(url.hostname)){external.add(url.href);if(url.protocol!=='https:')add('HTTPS가 아닌 외부 주소: '+short(raw));continue;}
 const path=url.pathname.replace(/\/+$/,'')||'/';let match;
 if((match=path.match(/^\/(?:media|api\/admin\/media)\/([^/]+)(?:\/file)?$/))){const id=match[1];if(!UUID.test(id)){add('첨부파일 주소 형식 오류: '+short(path));continue;}const exists=await mediaExists(id);if(exists===false)add('없는 첨부파일: '+id);else if(exists===null)add('첨부파일 존재 여부 확인 실패: '+id);continue;}
 if((match=path.match(/^\/posts\/([^/]+)$/))){let slug;try{slug=decodeURIComponent(match[1]);}catch{add('글 주소 형식 오류: '+short(path));continue;}const linked=await postState(slug);if(linked?.unchecked)add('내부 글 존재 여부 확인 실패: '+short(path));else if(!linked)add('없는 내부 글: '+short(path));else if(linked.status==='archived')add('보관된 내부 글 링크: '+short(path));else if(linked.status!=='published')add('미발행 내부 글 링크: '+short(path));continue;}
 if(/^\/(?:admin(?:\.html)?|api\/admin)(?:\/|$)/.test(path)){add('공개 본문에 관리자 전용 주소: '+short(path));continue;}
 if(DYNAMIC_PATHS.has(path))continue;
 const result=await assetState(path);if(result==='missing')add('없는 내부 파일 또는 페이지: '+short(path));else if(result==='unavailable')add('내부 파일 확인 실패: '+short(path));else if(result==='restricted')add('접근 제한이 있는 내부 주소: '+short(path));else if(result==='limit')add('정적 경로 검사는 요청당 최대 20개입니다. 나머지 경로는 미검사 상태입니다.');
 }
 items.push({id:post.id,title:post.title,url:'/posts/'+post.slug,issues,externalLinksUnchecked:external.size});
 }
 return items;
}

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const root=new URL('./',import.meta.url);
const source=await readFile(new URL('cms-public.js',root),'utf8');
const schema=await readFile(new URL('cms-public-schema.sql',root),'utf8');
const postsSchema=await readFile(new URL('cms-schema.sql',root),'utf8');
const sqlite=new DatabaseSync(':memory:');
sqlite.exec(postsSchema);sqlite.exec(schema);
class D1Statement{
  constructor(sql,args=[]){this.sql=sql;this.args=args;}
  bind(...args){return new D1Statement(this.sql,args);}
  async first(){return sqlite.prepare(this.sql).get(...this.args)||null;}
  async all(){return {results:sqlite.prepare(this.sql).all(...this.args)};}
  async run(){const result=sqlite.prepare(this.sql).run(...this.args);return {success:true,meta:{changes:Number(result.changes)}};}
}
const DB={prepare:sql=>new D1Statement(sql),batch:async statements=>{
  sqlite.exec('BEGIN');
  try{const results=[];for(const s of statements)results.push(await (/^\s*(?:SELECT|WITH)\b/i.test(s.sql)?s.all():s.run()));sqlite.exec('COMMIT');return results;}
  catch(error){sqlite.exec('ROLLBACK');throw error;}
}};
let clockNow=Date.now();
class TestDate extends Date{constructor(...args){super(...(args.length?args:[clockNow]));}static now(){return clockNow;}}
const sandbox={crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,URL,Response,Request,Headers,Date:TestDate,console};
vm.createContext(sandbox);vm.runInContext(source.replace(/export /g,'')+'\nglobalThis.testAPI={canReadPost,handlePublicFeatures};',sandbox);
const {canReadPost,handlePublicFeatures}=sandbox.testAPI;
const ORIGIN='https://youngskylark.com';
const digest=async input=>Buffer.from(await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(input))).toString('hex');
const env={DB};
const publicId='10000000-0000-4000-8000-000000000001';
const passwordId='10000000-0000-4000-8000-000000000002';
const neighborId='10000000-0000-4000-8000-000000000003';
const mutualId='10000000-0000-4000-8000-000000000004';
const privateId='10000000-0000-4000-8000-000000000005';
const draftId='10000000-0000-4000-8000-000000000006';
const futureId='10000000-0000-4000-8000-000000000007';
const posts=new Map();
function addPost(id,slug,visibility='public',extra={}){
 const post={id,slug,title:'Research <img src=x onerror=alert(1)>',body:'CONFIDENTIAL_BODY_'+slug,status:'published',publishedAt:'2026-01-01T00:00:00.000Z',settings:{visibility,allowComments:true,allowLikes:true},...extra};
 posts.set(slug,post);
 sqlite.prepare('INSERT INTO posts(id,title,slug,status,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?)').run(id,post.title,slug,post.status,'2026-01-01','2026-01-01',post.publishedAt);
 return post;
}
const pub=addPost(publicId,'public-post');
const protectedPost=addPost(passwordId,'protected-post','password',{passwordHash:'SECRET_PASSWORD_HASH'});
const neighbor=addPost(neighborId,'neighbors','neighbors');
const mutual=addPost(mutualId,'mutual','mutual');
const privatePost=addPost(privateId,'private-post','private');
const draft=addPost(draftId,'draft-post','public',{status:'draft'});
const future=addPost(futureId,'future-post','public',{publishedAt:'2999-01-01T00:00:00.000Z'});
let verifyCalls=0;
const context={
 getPublicPost:async slug=>posts.get(slug)||null,
 renderPost:post=>'<html><head></head><body><article>'+post.body+'</article></body></html>',
 authenticate:async request=>{
  if(request.headers.get('cookie')!=='admin=valid')throw Object.assign(new Error('관리자 인증이 필요합니다.'),{publicStatus:401});
  return {csrf:'mock-csrf'};
 },
 readAdminJSON:async(request,session)=>{
  if(new URL(request.url).origin!==ORIGIN||request.headers.get('origin')!==ORIGIN||request.headers.get('x-csrf-token')!==session.csrf)throw Object.assign(new Error('요청 출처를 확인해 주세요.'),{publicStatus:403});
  return request.json();
 },
 verifyPassword:async(post,password)=>{verifyCalls++;return post.id===passwordId&&password==='MOCK_ONLY_PASSWORD';}
};
function request(route,method='GET',data,options={}){
 const headers={...((method==='POST'||method==='PUT')?{'origin':ORIGIN,'content-type':'application/json'}:{}),...(options.admin?{'cookie':'admin=valid','x-csrf-token':'mock-csrf'}:{}),...options.headers};
 return new Request((options.origin||ORIGIN)+route,{method,headers,...(data!==undefined?{body:typeof data==='string'?data:JSON.stringify(data)}:{})});
}
const handle=(route,method='GET',data,options)=>{const req=request(route,method,data,options);return handlePublicFeatures(req,env,new URL(req.url),context);};
let checks=0;
async function expectStatus(route,method,data,status,options,language){
 const response=await handle(route,method,data,options);assert.equal(response.status,status,route);
 const text=await response.text();if(language==='en')assert.ok(!/[가-힣]/.test(text),route+' should have an English error');if(language==='ko')assert.match(text,/[가-힣]/);
 checks++;return JSON.parse(text);
}
function check(ok,message){assert.ok(ok,message);checks++;}

// Public/private/draft/future visibility, protected body and title boundaries.
check(await canReadPost(request('/'),pub,env),'public post is readable');
for(const post of [protectedPost,neighbor,mutual,privatePost,draft,future]){
 check(!await canReadPost(request('/'),post,env),'restricted or unpublished post denied');
}
for(const slug of ['private-post','draft-post','future-post'])check(await handle('/posts/'+slug)===null,slug+' does not expose a gate or title');
let r=await handle('/posts/protected-post');let html=await r.text();
check(!html.includes(protectedPost.body),'password gate excludes the article body');
check(html.includes('&lt;img'),'password gate escapes the title');
check(!html.includes('SECRET_PASSWORD_HASH'),'password gate excludes password material');
check(r.headers.get('cache-control').includes('no-store'),'restricted gate is not cached');
r=await handle('/posts/protected-post','HEAD');check((await r.text())==='','HEAD protected article is bodyless');
await expectStatus('/api/post-interactions/protected-post','GET',undefined,403,undefined,'en');
await expectStatus('/api/post-interactions/private-post','GET',undefined,404,undefined,'en');

// Redirect defenses include literal/encoded backslashes, controls and scheme-relative URLs.
for(const next of ['//evil.example/','/\\evil.example/','/\n/evil.example/','https://evil.example/']){
 r=await handle('/reader?next='+encodeURIComponent(next));html=await r.text();check(html.includes('data-next="/"'),'unsafe reader redirect normalized');
}
r=await handle('/reader?next='+encodeURIComponent('/posts/public-post?x=1#result'));html=await r.text();
check(html.includes('data-next="/posts/public-post?x=1#result"'),'safe local reader redirect retained');

// Strict public write origin, content type, body length and English validation.
await expectStatus('/api/reader/login','POST',{code:'a'.repeat(64)},403,{headers:{origin:'https://evil.example'}},'en');
await expectStatus('/api/reader/login','POST',{code:'a'.repeat(64)},403,{origin:'https://youngskylark.pages.dev'},'en');
await expectStatus('/api/reader/login','POST',{},415,{headers:{'content-type':'text/plain'}},'en');
await expectStatus('/api/reader/login','POST','{broken',400,undefined,'en');
await expectStatus('/api/reader/login','POST',{},400,undefined,'en');
await expectStatus('/api/reader/login','POST',{code:{}},400,undefined,'en');
await expectStatus('/api/reader/login','POST',{code:'z'.repeat(1001)},413,undefined,'en');
await expectStatus('/api/reader/login','POST',{code:'invalid'},403,undefined,'en');

// Password verification, session cookie, hashing, expiry, and password rotation.
await expectStatus('/api/post-access/protected-post','POST',{password:'wrong'},403,undefined,'en');
r=await handle('/api/post-access/protected-post','POST',{password:'MOCK_ONLY_PASSWORD'});assert.equal(r.status,200);
const passwordCookie=r.headers.get('set-cookie');check(/Secure; HttpOnly; SameSite=Lax/.test(passwordCookie),'protected cookie attributes');
const token=passwordCookie.match(/=([a-f0-9]{64});/)[1];
const session=sqlite.prepare('SELECT * FROM cms_post_sessions WHERE post_id=?').get(passwordId);
check(session.token_hash!==token,'raw session token is not stored');
const unlocked=request('/posts/protected-post','GET',undefined,{headers:{cookie:passwordCookie.split(';')[0]}});
check(await canReadPost(unlocked,protectedPost,env),'valid password session accepted');
protectedPost.passwordHash='ROTATED_HASH';check(!await canReadPost(unlocked,protectedPost,env),'password rotation invalidates existing session');
protectedPost.passwordHash='SECRET_PASSWORD_HASH';
sqlite.prepare('UPDATE cms_post_sessions SET expires_at=?').run(Date.now()-1000);
check(!await canReadPost(unlocked,protectedPost,env),'expired password session denied');

// Admin-only reader issuance and no hashes/codes in listing.
await expectStatus('/api/admin/readers','GET',undefined,401,undefined,'ko');
await expectStatus('/api/admin/readers','POST',{label:'Example',tier:'neighbor'},403,{admin:true,headers:{origin:'https://evil.example'}},'ko');
await expectStatus('/api/admin/readers','POST',{label:'',tier:'neighbor'},400,{admin:true},'ko');
r=await handle('/api/admin/readers','POST',{label:'Mock reader only',tier:'neighbor'},{admin:true});assert.equal(r.status,201);
const issued=await r.json();check(/^[a-f0-9]{64}$/.test(issued.code),'reader code generated only in authenticated mock response');
const stored=sqlite.prepare('SELECT * FROM cms_readers WHERE id=?').get(issued.reader.id);check(stored.code_hash!==issued.code,'reader code stored only as a hash');
r=await handle('/api/admin/readers','GET',undefined,{admin:true});const readerList=await r.text();check(!readerList.includes(issued.code)&&!readerList.includes(stored.code_hash),'admin list contains no raw code or hash');
r=await handle('/api/reader/login','POST',{code:issued.code});assert.equal(r.status,200);
const readerCookie=r.headers.get('set-cookie').split(';')[0];
const readerRequest=request('/posts/neighbors','GET',undefined,{headers:{cookie:readerCookie}});
check(await canReadPost(readerRequest,neighbor,env),'neighbor reader granted neighbor post');
check(!await canReadPost(readerRequest,mutual,env),'neighbor cannot read mutual post');
await expectStatus('/api/admin/readers/'+issued.reader.id,'PUT',{active:'false'},400,{admin:true},'ko');
r=await handle('/api/admin/readers/'+issued.reader.id,'PUT',{tier:'mutual'},{admin:true});assert.equal(r.status,200);
check(await canReadPost(readerRequest,mutual,env),'mutual reader granted mutual post');
r=await handle('/api/admin/readers/'+issued.reader.id,'PUT',{active:false},{admin:true});assert.equal(r.status,200);
check(!await canReadPost(readerRequest,neighbor,env),'revoked reader code denied immediately');
await expectStatus('/api/reader/login','POST',{code:issued.code},403,undefined,'en');

// Comments are pending by default, private email never leaves public API, moderation validates before writes.
await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'',body:'Text'},400,undefined,'en');
await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'A',email:'not-email',body:'Text'},400,undefined,'en');
await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'A',body:'Text',website:'https://spam.invalid'},400,undefined,'en');
const commentData={author:'Mock reader',email:'private@example.invalid',body:'<img src=x onerror=alert(1)> test comment'};
r=await handle('/api/post-interactions/public-post/comments','POST',commentData);assert.equal(r.status,201);
let comment=sqlite.prepare('SELECT * FROM cms_comments WHERE post_id=?').get(publicId);check(comment.status==='pending','comment moderation defaults to pending');
r=await handle('/api/post-interactions/public-post');let interaction=await r.json();check(interaction.comments.length===0,'pending comments are not public');
await expectStatus('/api/post-interactions/public-post/comments','POST',commentData,429,undefined,'en');
await expectStatus('/api/admin/comments/'+comment.id,'PUT',{status:'approved',reply:'x'.repeat(3001)},400,{admin:true},'ko');
check(sqlite.prepare('SELECT status FROM cms_comments WHERE id=?').get(comment.id).status==='pending','invalid reply does not partially change moderation state');
await expectStatus('/api/admin/comments/'+comment.id,'PUT',{status:'rejected',reply:'Reply'},400,{admin:true},'ko');
r=await handle('/api/admin/comments/'+comment.id,'PUT',{status:'approved',reply:'Owner reply'},{admin:true});assert.equal(r.status,200);
r=await handle('/api/post-interactions/public-post');interaction=await r.json();check(interaction.comments.length===2,'approved comment and reply are public');
check(interaction.comments.some(c=>c.parentId===comment.id),'reply retains parent id');
check(!JSON.stringify(interaction).includes('private@example.invalid'),'comment email excluded publicly');
check(!JSON.stringify(interaction).includes('code_hash')&&!JSON.stringify(interaction).includes('passwordHash'),'private auth fields excluded publicly');
pub.settings.allowComments=false;
await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'A',body:'Text'},403,undefined,'en');
r=await handle('/api/post-interactions/public-post');check((await r.json()).comments.length===0,'disabled comments hidden');
pub.settings.allowComments=true;

// Like toggle and protected access.
r=await handle('/api/post-interactions/public-post/like','POST',{});assert.equal(r.status,200);
const likeCookie=r.headers.get('set-cookie').split(';')[0];let like=await r.json();check(like.liked&&like.likes===1,'like added');
r=await handle('/api/post-interactions/public-post/like','POST',{}, {headers:{cookie:likeCookie}});like=await r.json();check(!like.liked&&like.likes===0,'like toggled off without duplication');
pub.settings.allowLikes=false;
await expectStatus('/api/post-interactions/public-post/like','POST',{},403,undefined,'en');
pub.settings.allowLikes=true;
await expectStatus('/api/post-interactions/protected-post/like','POST',{},403,undefined,'en');

// Public article additions, HEAD semantics, and fallthrough.
r=await handle('/posts/public-post');html=await r.text();check(html.includes('post-interactions.js')&&html.includes('Discussion'),'public article gets interaction controls');
r=await handle('/posts/public-post','HEAD');check((await r.text())==='','HEAD public article is bodyless');
check(await handle('/unrelated')===null,'unrelated routes pass through');
// Persistent HMAC request limits: no production credentials or network calls.
const rateOptions=ip=>({headers:{'CF-Connecting-IP':ip}});
const rateIP='192.0.2.10',rateReaderIP='192.0.2.11',rateCommentIP='192.0.2.12',rateLikeIP='192.0.2.13';
const beforeVerify=verifyCalls;
for(let i=0;i<10;i++)await expectStatus('/api/post-access/protected-post','POST',{password:'wrong'},403,rateOptions(rateIP),'en');
r=await handle('/api/post-access/protected-post','POST',{password:'wrong'},rateOptions(rateIP));
check(r.status===429,'password requests limited after ten attempts');
check(Number(r.headers.get('retry-after'))>0,'rate limit includes Retry-After');
check(!/[가-힣]/.test(await r.text()),'rate limit errors are English');
check(verifyCalls===beforeVerify+10,'password rate limit runs before password verification');
await expectStatus('/api/post-access/protected-post','POST',{password:'wrong'},403,rateOptions('192.0.2.20'),'en');
const otherPassword=addPost('10000000-0000-4000-8000-000000000008','second-protected','password',{passwordHash:'SECOND_MOCK_HASH'});
await expectStatus('/api/post-access/second-protected','POST',{password:'wrong'},403,rateOptions(rateIP),'en');
for(let i=0;i<10;i++)await expectStatus('/api/reader/login','POST',{code:'f'.repeat(64)},403,rateOptions(rateReaderIP),'en');
await expectStatus('/api/reader/login','POST',{code:'f'.repeat(64)},429,rateOptions(rateReaderIP),'en');
await expectStatus('/api/reader/login','POST',{code:'f'.repeat(64)},403,rateOptions(rateIP),'en');
for(let i=0;i<5;i++)await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'Rate test',body:'Unique mock comment '+i},201,rateOptions(rateCommentIP),'en');
await expectStatus('/api/post-interactions/public-post/comments','POST',{author:'Rate test',body:'Sixth mock comment'},429,rateOptions(rateCommentIP),'en');
let rateLikeCookie='';
for(let i=0;i<30;i++){
 r=await handle('/api/post-interactions/public-post/like','POST',{}, {headers:{'CF-Connecting-IP':rateLikeIP,...(rateLikeCookie?{cookie:rateLikeCookie}:{})}});
 assert.equal(r.status,200);rateLikeCookie=r.headers.get('set-cookie').split(';')[0];checks++;
}
await expectStatus('/api/post-interactions/public-post/like','POST',{},429,rateOptions(rateLikeIP),'en');
const seed=sqlite.prepare('SELECT value FROM cms_public_security WHERE name=?').get('rate-limit-salt').value;
check(/^[a-f0-9]{64}$/.test(seed),'persistent internal salt has 256 bits of entropy');
check(sqlite.prepare('SELECT COUNT(*) AS n FROM cms_public_security').get().n===1,'one persistent salt serves all request limits');
const storedLimits=sqlite.prepare('SELECT * FROM cms_request_limits').all();
check(storedLimits.every(row=>/^[a-f0-9]{64}$/.test(row.key)&&Number.isInteger(row.attempts)&&row.expires_at>clockNow),'only HMAC keys and counters persist');
check(!JSON.stringify(storedLimits).includes(rateIP),'raw client IP is not stored');
r=await handle('/api/post-interactions/public-post');const publicState=await r.text();
check(!publicState.includes(seed)&&!publicState.includes('rate-limit-salt'),'internal hash seed is not exposed publicly');
const expiredKey=storedLimits[0].key;
clockNow+=900001;
await expectStatus('/api/post-access/protected-post','POST',{password:'wrong'},403,rateOptions(rateIP),'en');
check(verifyCalls===beforeVerify+13,'new rate window permits password verification again');
check(!sqlite.prepare('SELECT key FROM cms_request_limits WHERE key=?').get(expiredKey),'expired request counters are cleaned up');

// A fresh Worker isolate reads the same persisted seed and shares the limit.
const secondSandbox={crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,URL,Response,Request,Headers,Date:TestDate,console};
vm.createContext(secondSandbox);vm.runInContext(source.replace(/export /g,'')+'\nglobalThis.testAPI={canReadPost,handlePublicFeatures};',secondSandbox);
for(let i=0;i<9;i++){
 const req=request('/api/post-access/protected-post','POST',{password:'wrong'},rateOptions(rateIP));
 const handler=i%2?handlePublicFeatures:secondSandbox.testAPI.handlePublicFeatures;
 const response=await handler(req,env,new URL(req.url),context);check(response.status===403,'request count shared across Worker isolates');
}
const isolatedReq=request('/api/post-access/protected-post','POST',{password:'wrong'},rateOptions(rateIP));
r=await secondSandbox.testAPI.handlePublicFeatures(isolatedReq,env,new URL(isolatedReq.url),context);
check(r.status===429,'fresh Worker isolate cannot reset the rate limit');
check(sqlite.prepare('SELECT value FROM cms_public_security WHERE name=?').get('rate-limit-salt').value===seed,'Worker restart preserves the shared HMAC seed');

// Tool counts are global, isolated from posts, and writes are idempotent.
r=await handle('/api/tool-interactions/relative-energy');assert.equal((await r.json()).likes,0);
r=await handle('/api/tool-interactions/relative-energy','POST',{liked:true});assert.equal(r.status,200);
const toolCookie=r.headers.get('set-cookie').split(';')[0];assert.equal((await r.json()).likes,1);
for(let i=0;i<2;i++){r=await handle('/api/tool-interactions/relative-energy','POST',{liked:true},{headers:{cookie:toolCookie}});assert.equal((await r.json()).likes,1);}
r=await handle('/api/tool-interactions/relative-energy','GET',undefined,{headers:{cookie:toolCookie}});assert.equal((await r.json()).liked,true);
r=await handle('/api/tool-interactions/relative-energy');assert.equal((await r.json()).likes,1);
r=await handle('/api/tool-interactions/percentage');assert.equal((await r.json()).likes,0);
r=await handle('/api/tool-interactions/relative-energy','POST',{liked:false},{headers:{cookie:toolCookie}});assert.equal((await r.json()).likes,0);
await expectStatus('/api/tool-interactions/not-a-tool','GET',undefined,404,undefined,'en');
await expectStatus('/api/tool-interactions/relative-energy','POST',{},400,undefined,'en');
await expectStatus('/api/tool-interactions/relative-energy','POST',{liked:true},403,{headers:{origin:'https://other.example'}},'en');
sqlite.exec("CREATE TABLE IF NOT EXISTS cms_traffic_pages(day_kst TEXT,path TEXT,views INTEGER,PRIMARY KEY(day_kst,path))");
const statsToday=new TestDate(clockNow+32400000).toISOString().slice(0,10);
sqlite.prepare('INSERT INTO cms_traffic_pages VALUES(?,?,?)').run(statsToday,'/relative-energy',12);
sqlite.prepare('INSERT INTO cms_traffic_pages VALUES(?,?,?)').run(statsToday,'/relative-energy.html',3);
sqlite.prepare('INSERT INTO cms_traffic_pages VALUES(?,?,?)').run('2001-01-01','/relative-energy',8);
sqlite.prepare('INSERT INTO cms_traffic_pages VALUES(?,?,?)').run(statsToday,'/about',100);
await expectStatus('/api/admin/tool-stats','GET',undefined,401,undefined,'ko');
r=await handle('/api/tool-interactions/relative-energy','POST',{liked:true},{headers:{cookie:toolCookie}});
r=await handle('/api/admin/tool-stats','GET',undefined,{admin:true});assert.equal(r.status,200);
const toolStats=await r.json();assert.equal(toolStats.tools.length,40);
const energyStats=toolStats.tools.find(t=>t.id==='relative-energy');assert.equal(energyStats.likes,1);assert.equal(energyStats.todayViews,15);assert.equal(energyStats.monthViews,15);assert.equal(energyStats.totalViews,23);
assert.equal(toolStats.tools.find(t=>t.id==='percentage').totalViews,0);
assert.ok(toolStats.tools.every(t=>t.id!=='about'));
await expectStatus('/api/admin/tool-stats','POST',{},405,{admin:true},'en');
console.log('Admin tool statistics checks passed');
console.log('Tool like checks passed');
console.log('cms-public checks passed: '+checks);


sqlite.close();

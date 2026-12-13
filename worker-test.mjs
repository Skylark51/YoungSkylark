import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const workerSource = await readFile(new URL('./_worker.js',import.meta.url),'utf8');
const templateSource = await readFile(new URL('./site-template.js',import.meta.url),'utf8');
const schema = await readFile(new URL('./cms-schema.sql',import.meta.url),'utf8');
const keyPair = await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk = await webcrypto.subtle.exportKey('jwk',keyPair.publicKey);jwk.kid='test-key';jwk.alg='RS256';jwk.use='sig';
const issuer='https://youngskylark-test.cloudflareaccess.com',aud='a'.repeat(64),email='lys112768@gmail.com';
let keyFetches=0,fxFetches=0,fxMode='success';
const context={AbortController,setTimeout,clearTimeout,crypto:webcrypto,URL,Request,Response,Headers,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,atob,btoa,console,fetch:async (url,options)=>{if(url==='https://api.frankfurter.dev/v1/latest?from=USD&to=KRW'){fxFetches++;assert.equal(options.redirect,'manual');if(fxMode==='failure')throw new Error('Upstream unavailable');return Response.json({amount:1,base:'USD',date:'2026-12-11',rates:{KRW:fxMode==='invalid'?-5:1325.5}});}keyFetches++;assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(options.redirect,'manual');return Response.json({keys:[jwk]});}};
vm.createContext(context);
vm.runInContext(templateSource.replace('export const renderSite','globalThis.renderSite'),context);
vm.runInContext(workerSource.replace(/^import \{ renderSite \} from '\.\/site-template\.js';\n/,'').replace(/export default /,'globalThis.worker = ').replace(/export (async )?function /g,'$1function ')+'\nglobalThis.helpers={safeMarkdown,validatePost,kstDay};',context);
const worker=context.worker;
const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);
const db={prepare(sql){return{bind(...values){return statement(sql,values);},...statement(sql,[])}},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(stmt=>{const prepared=sqlite.prepare(stmt.sql);if(/^\s*SELECT/i.test(stmt.sql))return{results:prepared.all(...stmt.args),meta:{changes:0}};const value=prepared.run(...stmt.args);return{meta:{changes:Number(value.changes)}};});sqlite.exec('COMMIT');return result;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
function statement(sql,args){return{sql,args,bind(...values){return statement(sql,values);},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return{results:sqlite.prepare(sql).all(...args)};},async run(){const result=sqlite.prepare(sql).run(...args);return{meta:{changes:Number(result.changes)}};}};}
const env={ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:aud,ADMIN_EMAIL:email,DB:db,ASSETS:{fetch:async request=>new Response('asset:'+new URL(request.url).pathname)}};
function encoded(value){return Buffer.from(typeof value==='string'?value:JSON.stringify(value)).toString('base64url');}
async function token(overrides={},privateKey=keyPair.privateKey){const now=Math.floor(Date.now()/1000),head=encoded({alg:'RS256',kid:'test-key',typ:'JWT'}),body=encoded({iss:issuer,aud:[aud],exp:now+600,nbf:now-1,email,...overrides});return head+'.'+body+'.'+Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(head+'.'+body))).toString('base64url');}
const jwt=await token();let csrf;
async function call(path,{method='GET',body,jwtOverride=jwt,origin='https://youngskylark.com',csrfOverride=csrf,host='https://youngskylark.com'}={}){
 const headers={'Cf-Access-Jwt-Assertion':jwtOverride};if(method!=='GET'){headers.origin=origin;headers['content-type']='application/json';headers['x-csrf-token']=csrfOverride||'';}
 return worker.fetch(new Request(host+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)}),env);
}
assert.equal((await worker.fetch(new Request('https://youngskylark.com/api/admin/session'),{})).status,503);
assert.equal((await call('/api/admin/session',{jwtOverride:''})).status,401);
assert.equal((await call('/api/admin/session',{host:'https://youngskylark.pages.dev'})).status,403);
for(const claim of [{iss:'https://attacker.example'},{aud:['b'.repeat(64)]},{exp:1},{nbf:Math.floor(Date.now()/1000)+600}])assert.equal((await call('/api/admin/session',{jwtOverride:await token(claim)})).status,401);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({email:'attacker@example.com'})})).status,403);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({email_verified:false})})).status,403);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({nbf:undefined})})).status,200);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({nbf:null})})).status,401);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({nbf:'0'})})).status,401);
const impostor=await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
assert.equal((await call('/api/admin/session',{jwtOverride:await token({},impostor.privateKey)})).status,401);
var diagnosticResponse=await call('/api/admin/session',{jwtOverride:'not-a-jwt'});assert.equal((await diagnosticResponse.json()).code,'invalid_session_parse_parts');
for(const [override,code] of [[{iss:'https://attacker.example'},'claims_issuer'],[{aud:['b'.repeat(64)]},'claims_audience'],[{exp:1},'claims_expiry'],[{nbf:Math.floor(Date.now()/1000)+600},'claims_not_before']]){var diagnosticResponse=await call('/api/admin/session',{jwtOverride:await token(override)});const diagnostic=await diagnosticResponse.json();assert.equal(diagnostic.code,'invalid_session_'+code);assert.ok(!diagnostic.error.includes('attacker.example'));assert.ok(!diagnostic.error.includes(email));}
var diagnosticResponse=await call('/api/admin/session',{jwtOverride:await token({},impostor.privateKey)});assert.equal((await diagnosticResponse.json()).code,'invalid_session_signature_verify');

let response=await call('/api/admin/session');assert.equal(response.status,200);const session=await response.json();assert.equal(session.email,email);csrf=session.csrfToken;assert.ok(csrf.length>40);
assert.equal((await call('/admin')).status,200);
assert.equal((await call('/ad%6din.html',{jwtOverride:''})).status,401);
assert.equal((await call('//admin.html',{jwtOverride:''})).status,401);
assert.equal((await call('/api%2fadmin/session',{jwtOverride:''})).status,401);
assert.equal((await call('/admin.html/',{jwtOverride:''})).status,401);assert.equal(await(await call('/admin')).text(),'asset:/admin');
assert.equal((await call('/api/admin/posts',{method:'POST',body:{},origin:'https://evil.example'})).status,403);
assert.equal((await call('/api/admin/posts',{method:'POST',body:{},csrfOverride:'wrong'})).status,403);
assert.equal((await call('/api/admin/posts',{method:'POST',body:{title:'x',slug:'bad slug'}})).status,400);
assert.equal((await call('/api/admin/posts',{method:'POST',body:{title:'x',slug:'x',status:'published'}})).status,400);
response=await call('/api/admin/posts',{method:'POST',body:{title:'Test <script>',slug:'test-research',body:'# Introduction\nHello **world**. H<sub>2</sub>O.\n\n<script>alert(1)</script>',excerpt:'Short example',category:'research',tags:['test'],doi:'10.1000/example'}});
assert.equal(response.status,201);let post=(await response.json()).post;const id=post.id;assert.equal(post.status,'draft');assert.equal(post.version,1);assert.equal(post.doi,'https://doi.org/10.1000/example');
assert.equal((await call('/posts/test-research')).status,404);
assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/posts/test-research'));
response=await call('/api/admin/preview/'+id);assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');let html=await response.text();assert.ok(html.includes('<sub>2</sub>'));assert.ok(!html.includes('<script>alert(1)</script>'));assert.ok(html.includes('&lt;script&gt;'));
response=await call('/api/admin/posts/'+id,{method:'PUT',body:{version:1,status:'published'}});assert.equal(response.status,200);post=(await response.json()).post;assert.equal(post.version,2);
assert.equal((await call('/api/admin/posts/'+id,{method:'PUT',body:{version:1,title:'Stale'}})).status,409);
response=await call('/posts/test-research');assert.equal(response.status,200);html=await response.text();assert.ok(html.includes('rel="canonical" href="https://youngskylark.com/posts/test-research"'));assert.ok(html.includes('<strong>world</strong>'));
assert.ok((await(await call('/sitemap.xml')).text()).includes('/posts/test-research'));assert.ok((await(await call('/writing')).text()).includes('Test &lt;script&gt;'));
const publicPosts=(await(await call('/api/posts')).json()).posts;assert.equal(publicPosts.length,1);assert.equal(publicPosts[0].status,undefined);assert.equal(publicPosts[0].body,undefined);
response=await call('/api/admin/posts',{method:'POST',body:{title:'Duplicate',slug:'test-research'}});assert.equal(response.status,409);
response=await call('/api/admin/posts/'+id,{method:'DELETE',body:{version:2}});assert.equal(response.status,200);post=(await response.json()).post;assert.equal(post.status,'archived');assert.equal(post.version,3);assert.equal((await call('/posts/test-research')).status,404);
response=await call('/api/admin/posts/'+id+'/restore',{method:'POST',body:{version:3}});assert.equal(response.status,200);post=(await response.json()).post;assert.equal(post.status,'draft');assert.equal(post.version,4);
assert.equal((await call('/api/admin/posts?status=archived')).status,200);assert.equal((await call('/api/admin/posts?status=wrong')).status,400);
const md=context.helpers.safeMarkdown;
assert.equal(md('`**literal**`'),'<p><code>**literal**</code></p>');
assert.ok(!md('[evil](javascript:alert) ![bad](http://evil.example/x)').includes('href="javascript:'));
assert.ok(!md('<img src=x onerror=alert(1)>').includes('<img'));
assert.ok(md('## Heading\n\n- A\n- B\n\n```\n<script>\n```').includes('<pre><code>&lt;script&gt;</code></pre>'));
assert.equal(md('x<sup>-1</sup> H<sub>2</sub>O'),'<p>x<sup>-1</sup> H<sub>2</sub>O</p>');
assert.ok((await(await call('/writing')).text()).includes('/mean-vs-median'));
assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/publications'));
assert.equal((await call('/app.js')).status,200);assert.ok(keyFetches>=1&&keyFetches<3);
const adEnv={...env,ADSENSE_CLIENT:'ca-pub-1234567890123456',ADSENSE_SIDEBAR_SLOT:'1234567890',ADSENSE_ARTICLE_SLOT:'9876543210',ADSENSE_ENABLED:'true',SHOULD_NEVER_LEAK:'secret-value'};
response=await worker.fetch(new Request('https://youngskylark.com/api/site-settings'),adEnv);
assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
const siteSettings=await response.json();assert.equal(JSON.stringify(siteSettings),JSON.stringify({adsenseClient:'ca-pub-1234567890123456',slots:{sidebar:'1234567890',article:'9876543210'},adsEnabled:true}));
assert.ok(!JSON.stringify(siteSettings).includes('secret-value'));assert.equal(siteSettings.ADMIN_EMAIL,undefined);assert.equal(siteSettings.ACCESS_AUD,undefined);
response=await worker.fetch(new Request('https://youngskylark.com/api/site-settings'),{ADSENSE_CLIENT:'ca-pub-nope',ADSENSE_SIDEBAR_SLOT:'<script>',ADSENSE_ARTICLE_SLOT:'1.23',ADSENSE_ENABLED:'TRUE'});
assert.equal(JSON.stringify(await response.json()),JSON.stringify({adsenseClient:'',slots:{sidebar:'',article:''},adsEnabled:false}));
for(let i=0;i<6;i++){const id=webcrypto.randomUUID(),status=i===0?'draft':i===1?'archived':'published',date='2026-01-'+String(i+1).padStart(2,'0')+'T00:00:00.000Z';sqlite.prepare('INSERT INTO posts(id,title,slug,excerpt,body,status,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,i===5?'Latest <img src=x onerror="alert(1)">':'Seed '+i,'seed-'+i,'Seed excerpt','Private body',status,date,date,date);}
const homeSource='<!doctype html><main><div id="recent-posts"></div></main>';
const homeEnv={...env,ASSETS:{fetch:async()=>new Response(homeSource,{headers:{'content-type':'text/html','etag':'static-old'}})}};
response=await worker.fetch(new Request('https://youngskylark.com/'),homeEnv);assert.equal(response.status,200);html=await response.text();
assert.equal((html.match(/recent-post-card/g)||[]).length,3);assert.ok(html.includes('/posts/seed-5'));assert.ok(html.includes('/posts/seed-4'));assert.ok(html.includes('/posts/seed-3'));assert.ok(!html.includes('/posts/seed-2'));assert.ok(!html.includes('/posts/seed-0'));assert.ok(!html.includes('/posts/seed-1'));assert.ok(html.includes('Latest &lt;img'));assert.ok(!html.includes('<img'));assert.ok(!html.includes('Private body'));assert.equal(response.headers.get('etag'),null);
response=await worker.fetch(new Request('https://youngskylark.com/index.html'),homeEnv);assert.equal((await response.text()).match(/recent-post-card/g).length,3);
response=await worker.fetch(new Request('https://youngskylark.com/'),{...homeEnv,DB:{prepare(){throw new Error('Database unavailable');}}});assert.equal(response.status,200);assert.equal(await response.text(),homeSource);
response=await worker.fetch(new Request('https://youngskylark.com/'),{...homeEnv,DB:null});assert.equal(await response.text(),homeSource);


const viewAsset=async request=>new Response('<!doctype html><title>Known page</title>',{headers:{'content-type':'text/html; charset=utf-8'}});
const viewEnv={...env,VIEW_COUNT_SALT:'test-only-view-hash-key-not-a-production-secret',ASSETS:{fetch:viewAsset}};
async function viewCall(page,{origin='https://youngskylark.com',ua='Mozilla/5.0 Chrome/120.0',ip='203.0.113.10',host='https://youngskylark.com',contentType='application/json',site='same-origin'}={}){
 return worker.fetch(new Request(host+'/api/views',{method:'POST',headers:{origin,'content-type':contentType,'sec-fetch-site':site,'user-agent':ua,'CF-Connecting-IP':ip},body:JSON.stringify({path:page})}),viewEnv);
}
assert.equal(context.helpers.kstDay(Date.parse('2026-12-13T14:59:59Z')),'2026-12-13');
assert.equal(context.helpers.kstDay(Date.parse('2026-12-13T15:00:00Z')),'2026-12-14');
response=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);let widgets=await response.json();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(widgets.views.today,0);assert.equal(widgets.views.total,0);assert.equal(widgets.exchange.rate,1325.5);assert.equal(widgets.exchange.base,'USD');assert.equal(widgets.exchange.quote,'KRW');assert.equal(widgets.exchange.date,'2026-12-11');assert.equal(fxFetches,1);
await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);assert.equal(fxFetches,1);
assert.equal((await viewCall('/',{origin:'https://attacker.example'})).status,403);assert.equal((await viewCall('/',{site:'cross-site'})).status,403);assert.equal((await viewCall('/',{host:'https://youngskylark.pages.dev'})).status,403);assert.equal((await viewCall('/',{contentType:'text/plain'})).status,415);
assert.equal((await(await viewCall('/')).json()).recorded,true);assert.equal((await(await viewCall('/')).json()).recorded,false);assert.equal((await(await viewCall('/index.html')).json()).recorded,false);
assert.equal((await(await viewCall('/tools')).json()).recorded,true);assert.equal((await(await viewCall('/',{ip:'203.0.113.11'})).json()).recorded,true);
assert.equal((await(await viewCall('/posts/seed-5')).json()).recorded,true);
for(const page of ['/admin','/admin.html','/api/posts','/styles.css','/not-a-real-page','/posts/test-research','/posts/seed-0','/posts/seed-1','https://attacker.example/','//attacker.example/'])assert.equal((await(await viewCall(page)).json()).recorded,false);
assert.equal((await(await viewCall('/about',{ua:'Googlebot/2.1'})).json()).recorded,false);
response=await worker.fetch(new Request('https://youngskylark.com/api/views'),viewEnv);assert.equal(response.status,405);
response=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);widgets=await response.json();assert.equal(widgets.views.today,4);assert.equal(widgets.views.total,4);
assert.equal(widgets.views.history.length,1);assert.equal(widgets.views.history[0].total,4);
const storedFingerprints=JSON.stringify(sqlite.prepare('SELECT * FROM view_dedup').all());assert.ok(!storedFingerprints.includes('203.0.113'));assert.ok(!storedFingerprints.includes('Mozilla'));assert.ok(!storedFingerprints.includes('/tools'));
sqlite.prepare('INSERT INTO view_counts(day_kst,views) VALUES(?,?)').run('1900-01-01',5);
response=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);widgets=await response.json();assert.equal(widgets.views.today,4);assert.equal(widgets.views.total,9);
assert.equal(widgets.views.history.length,30);assert.equal(widgets.views.history[0].total,5);assert.equal(widgets.views.history[29].total,9);
const dayBefore=new Date(Date.parse(context.helpers.kstDay()+'T00:00:00Z')-2*86400000).toISOString().slice(0,10);
sqlite.prepare('INSERT INTO view_counts(day_kst,views) VALUES(?,?)').run(dayBefore,3);
let historyResult=await(await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv)).json();
assert.equal(historyResult.views.total,12);assert.equal(historyResult.views.history[27].total,8);assert.equal(historyResult.views.history[28].total,8);assert.equal(historyResult.views.history[29].total,12);
const unavailableView=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),{...viewEnv,DB:null});const unavailableData=await unavailableView.json();assert.equal(unavailableData.views.today,null);assert.equal(unavailableData.views.total,null);
vm.runInContext('exchangeCache={data:null,expires:0};',context);fxMode='failure';
response=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);widgets=await response.json();assert.equal(widgets.exchange.rate,null);assert.equal(widgets.exchange.date,null);assert.equal(widgets.views.today,4);
vm.runInContext('exchangeCache={data:null,expires:0};',context);fxMode='invalid';
response=await worker.fetch(new Request('https://youngskylark.com/api/widgets'),viewEnv);widgets=await response.json();assert.equal(widgets.exchange.rate,null);

sqlite.close();
console.log('Passed CMS checks for authentication, CSRF, host restrictions, CRUD, version conflicts, archive/restore, draft isolation, sitemap, safe rendering, and static assets.');

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const workerSource = await readFile(new URL('./_worker.js',import.meta.url),'utf8');
const templateSource = await readFile(new URL('./site-template.js',import.meta.url),'utf8');
const backendSource = await readFile(new URL('./cms-backend.js',import.meta.url),'utf8');
const publicSource = await readFile(new URL('./cms-public.js',import.meta.url),'utf8');
const publicSchema = await readFile(new URL('./cms-public-schema.sql',import.meta.url),'utf8');
const schema = await readFile(new URL('./cms-schema.sql',import.meta.url),'utf8');
const keyPair = await webcrypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk = await webcrypto.subtle.exportKey('jwk',keyPair.publicKey);jwk.kid='test-key';jwk.alg='RS256';jwk.use='sig';
const issuer='https://youngskylark-test.cloudflareaccess.com',aud='a'.repeat(64),email='owner@example.test';
let keyFetches=0,fxFetches=0,fxMode='success';
const context={AbortController,setTimeout,clearTimeout,crypto:webcrypto,URL,Request,Response,Headers,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,atob,btoa,console,fetch:async (url,options)=>{if(url==='https://api.frankfurter.dev/v1/latest?from=USD&to=KRW'){fxFetches++;assert.equal(options.redirect,'manual');if(fxMode==='failure')throw new Error('Upstream unavailable');return Response.json({amount:1,base:'USD',date:'2026-12-11',rates:{KRW:fxMode==='invalid'?-5:1325.5}});}keyFetches++;assert.equal(url,issuer+'/cdn-cgi/access/certs');assert.equal(options.redirect,'manual');return Response.json({keys:[jwk]});}};
vm.createContext(context);
for(const moduleSource of [templateSource,...await Promise.all(['cms-query.js','research-data.js','cms-research.js','cms-storage.js','cms-backend.js','cms-public.js','google-integrations.js','cms-metrics.js','cms-audit.js','cms-platform.js','sitemap-public.js','portal-public.js'].map(name=>readFile(new URL('./'+name,import.meta.url),'utf8')))]){const names=[...moduleSource.matchAll(/^export (?:(?:async )?function|const) (\w+)/gm)].map(match=>match[1]);const exports=vm.runInContext('(function(){'+moduleSource.replace(/^import .*;\n/gm,'').replace(/^export /gm,'')+'\nreturn {'+names.join(',')+'};})()',context);Object.assign(context,exports);context.e=context.escapePortal;}
vm.runInContext(workerSource.replace('const known=error instanceof HttpError','if(!error.status)console.error(error.stack);const known=error instanceof HttpError').replace(/^import .*;\n/gm,'').replace(/export default /,'globalThis.worker = ').replace(/export (async )?function /g,'$1function ')+'\nglobalThis.helpers={safeMarkdown,validatePost,kstDay};',context);
const worker=context.worker;
const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);sqlite.exec(publicSchema);sqlite.exec(await readFile(new URL('./cms-platform-migration.sql',import.meta.url),'utf8'));
const db={prepare(sql){return{bind(...values){return statement(sql,values);},...statement(sql,[])}},async batch(statements){sqlite.exec('BEGIN');try{const result=statements.map(stmt=>{const prepared=sqlite.prepare(stmt.sql);if(/^\s*SELECT/i.test(stmt.sql))return{results:prepared.all(...stmt.args),meta:{changes:0}};const value=prepared.run(...stmt.args.map(normalizeBinding));return{meta:{changes:Number(value.changes)}};});sqlite.exec('COMMIT');return result;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
function normalizeBinding(value){return value instanceof ArrayBuffer?new Uint8Array(value):value;}
function statement(sql,args){return{sql,args,bind(...values){return statement(sql,values);},async first(){return sqlite.prepare(sql).get(...args.map(normalizeBinding))||null;},async all(){return{results:sqlite.prepare(sql).all(...args.map(normalizeBinding))};},async run(){const result=sqlite.prepare(sql).run(...args.map(normalizeBinding));return{meta:{changes:Number(result.changes)}};}};}
const env={ACCESS_TEAM_DOMAIN:issuer,ACCESS_AUD:aud,ADMIN_EMAIL:email,DB:db,ASSETS:{fetch:async request=>new URL(request.url).pathname==='/research'?new Response('<title>Research | YoungSkylark</title><meta name="description" content="Research papers"><main>UniqueStaticDOI 10.1000/research-keyword</main>',{headers:{'content-type':'text/html'}}):new Response('asset:'+new URL(request.url).pathname)}};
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
assert.equal((await call('/api/admin/posts?status=archived')).status,200);assert.equal((await call('/api/admin/posts?status=wrong')).status,422);
const md=context.helpers.safeMarkdown;
assert.equal(md('`**literal**`'),'<p><code>**literal**</code></p>');
assert.ok(!md('[evil](javascript:alert) ![bad](http://evil.example/x)').includes('href="javascript:'));
assert.ok(!md('<img src=x onerror=alert(1)>').includes('<img'));
assert.ok(md('## Heading\n\n- A\n- B\n\n```\n<script>\n```').includes('<pre><code>&lt;script&gt;</code></pre>'));
assert.equal(md('x<sup>-1</sup> H<sub>2</sub>O'),'<p>x<sup>-1</sup> H<sub>2</sub>O</p>');
assert.ok((await(await call('/writing')).text()).includes('Writing')||(await(await call('/writing')).text()).includes('All posts'));
assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/publications'));
assert.equal((await call('/app.js')).status,200);assert.ok(keyFetches>=1&&keyFetches<3);
const adEnv={...env,ADSENSE_CLIENT:'ca-pub-1234567890123456',ADSENSE_SIDEBAR_SLOT:'1234567890',ADSENSE_ARTICLE_SLOT:'9876543210',ADSENSE_ENABLED:'true',SHOULD_NEVER_LEAK:'secret-value'};
response=await worker.fetch(new Request('https://youngskylark.com/api/site-settings'),adEnv);
assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
const siteSettings=await response.json();assert.equal(JSON.stringify(siteSettings),JSON.stringify({adsenseClient:'ca-pub-1234567890123456',adsEnabled:true,slots:{articleTop:'',articleMiddle:'',articleBottom:'9876543210',sidebar:'1234567890',article:'9876543210'}}));
assert.ok(!JSON.stringify(siteSettings).includes('secret-value'));assert.equal(siteSettings.ADMIN_EMAIL,undefined);assert.equal(siteSettings.ACCESS_AUD,undefined);
response=await worker.fetch(new Request('https://youngskylark.com/api/site-settings'),{ADSENSE_CLIENT:'ca-pub-nope',ADSENSE_SIDEBAR_SLOT:'<script>',ADSENSE_ARTICLE_SLOT:'1.23',ADSENSE_ENABLED:'TRUE'});
assert.equal(JSON.stringify(await response.json()),JSON.stringify({adsenseClient:'',adsEnabled:false,slots:{articleTop:'',articleMiddle:'',articleBottom:'',sidebar:'',article:''}}));
for(let i=0;i<6;i++){const id=webcrypto.randomUUID(),status=i===0?'draft':i===1?'archived':'published',date='2026-01-'+String(i+1).padStart(2,'0')+'T00:00:00.000Z';sqlite.prepare('INSERT INTO posts(id,title,slug,excerpt,body,status,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,i===5?'Latest <img src=x onerror="alert(1)">':'Seed '+i,'seed-'+i,'Seed excerpt','Private body',status,date,date,date);}
const homeSource='<!doctype html><main><div id="recent-posts"></div></main>';
const homeEnv={...env,ASSETS:{fetch:async()=>new Response(homeSource,{headers:{'content-type':'text/html','etag':'static-old'}})}};
response=await worker.fetch(new Request('https://youngskylark.com/'),homeEnv);assert.equal(response.status,200);html=await response.text();
assert.ok(html.includes('/posts/seed-5'));assert.ok(html.includes('/posts/seed-2'));assert.ok(!html.includes('/posts/seed-0'));assert.ok(!html.includes('/posts/seed-1'));assert.ok(html.includes('Latest &lt;img'));assert.ok(!html.includes('Private body'));assert.equal(response.headers.get('etag'),null);
response=await worker.fetch(new Request('https://youngskylark.com/index.html'),homeEnv);assert.ok((await response.text()).includes('/posts/seed-5'));
response=await worker.fetch(new Request('https://youngskylark.com/'),{...homeEnv,DB:{prepare(){throw new Error('Database unavailable');}}});assert.equal(response.status,200);assert.equal(await response.text(),homeSource);
response=await worker.fetch(new Request('https://youngskylark.com/'),{...homeEnv,DB:null});assert.equal(await response.text(),homeSource);


const viewAsset=async request=>new Response('<!doctype html><title>Known page</title>',{headers:{'content-type':'text/html; charset=utf-8'}});
const viewEnv={...env,VIEW_COUNT_SALT:'test-only-view-hash-key-not-a-production-secret',ASSETS:{fetch:viewAsset}};
async function viewCall(page,{origin='https://youngskylark.com',ua='Mozilla/5.0 Chrome/120.0',ip='203.0.113.10',host='https://youngskylark.com',contentType='application/json',site='same-origin',referrer=''}={}){
 return worker.fetch(new Request(host+'/api/views',{method:'POST',headers:{origin,'content-type':contentType,'sec-fetch-site':site,'user-agent':ua,'CF-Connecting-IP':ip},body:JSON.stringify({path:page,referrer})}),viewEnv);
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



const rich='<p style="text-align:center;color:#123456;font-size:18px;position:fixed;background:url(javascript:alert(1))">Water H<sub>2</sub>O and x<sup>-1</sup> <strong>bold</strong></p><table style="border-collapse:collapse"><tr><th colspan="2">Header</th></tr><tr><td>A</td><td>B</td></tr></table><blockquote>Quote</blockquote><span data-latex="\\alpha + 1">formula</span><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe><iframe src="https://evil.example/embed/x"></iframe><script>alert(1)</script><img src="javascript:alert(1)" onerror="alert(1)">';
response=await call('/api/admin/preview',{method:'POST',body:{title:'미저장 미리보기',format:'html',body:rich,settings:{visibility:'password'}}});assert.equal(response.status,200);html=await response.text();assert.ok(html.includes('text-align:center'));assert.ok(html.includes('<sub>2</sub>'));assert.ok(html.includes('data-latex='));assert.ok(html.includes('www.youtube-nocookie.com/embed/'));assert.ok(!html.includes('evil.example/embed'));assert.ok(!html.includes('position:fixed'));assert.ok(!html.includes('javascript:alert'));assert.ok(!html.includes('<script>alert(1)</script>'));assert.ok(html.includes('<table'));assert.equal((html.match(/<script\b/g)||[]).length,1);assert.ok(html.includes('https://youngskylark.com/math-render.js'));
response=await call('/api/admin/categories',{method:'POST',body:{name:'연구노트',slug:'research-notes',description:'연구 메모'}});assert.equal(response.status,201);const category=(await response.json()).category;assert.ok(category.id);
response=await call('/api/admin/categories/'+category.id,{method:'PUT',body:{name:'계산화학',slug:'computational-chemistry',description:'계산과 해석'}});assert.equal(response.status,200);
response=await call('/api/admin/templates',{method:'POST',body:{name:'논문 소개',format:'html',body:'<h2>Summary</h2><script>bad()</script><p>Text</p>'}});assert.equal(response.status,201);const template=(await response.json()).template;assert.equal(template.format,'html');assert.ok(!template.body.includes('<script>'));response=await call('/api/admin/templates');assert.ok((await response.json()).templates.some(t=>t.id===template.id));assert.equal((await call('/api/admin/templates/'+template.id,{method:'DELETE',body:{}})).status,200);
response=await call('/api/admin/settings',{method:'PUT',body:{settings:{kind:'notice',allowComments:false,license:'CC-BY'}}});assert.equal(response.status,200);const defaults=(await response.json()).settings;assert.equal(defaults.kind,'notice');assert.equal(defaults.allowComments,false);
response=await call('/api/admin/posts',{method:'POST',body:{title:'서식 테스트',slug:'rich-test',format:'html',body:rich,tags:Array.from({length:30},(_,i)=>'tag'+i),settings:{categoryId:category.id,visibility:'private',topic:'유기금속',thumbnail:'https://example.com/image.png'}}});assert.equal(response.status,201);let richPost=(await response.json()).post;assert.equal(richPost.format,'html');assert.equal(richPost.tags.length,30);assert.equal(richPost.settings.kind,'notice');assert.equal(richPost.settings.allowComments,false);assert.equal(richPost.settings.visibility,'private');assert.ok(!richPost.body.includes('<script>'));assert.equal(richPost.passwordHash,undefined);
response=await call('/api/admin/posts/'+richPost.id,{method:'PUT',body:{version:richPost.version,status:'published'}});assert.equal(response.status,200);richPost=(await response.json()).post;assert.equal((await call('/posts/rich-test')).status,404);assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/posts/rich-test'));assert.ok(!(await(await call('/feed.xml')).text()).includes('/posts/rich-test'));
response=await call('/api/admin/posts/'+richPost.id,{method:'PUT',body:{version:1,settings:{visibility:'public'}}});assert.equal(response.status,409);response=await call('/api/admin/posts/'+richPost.id);assert.equal((await response.json()).post.settings.visibility,'private');
response=await call('/api/admin/posts',{method:'POST',body:{title:'예약 비밀 검색어',slug:'scheduled-test',body:'future content',status:'published',settings:{visibility:'public',publishAt:'2099-01-01T00:00:00Z'}}});assert.equal(response.status,201);let futurePost=(await response.json()).post;assert.equal((await call('/posts/scheduled-test')).status,404);assert.ok(!(await(await call('/writing')).text()).includes('예약 비밀 검색어'));assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/posts/scheduled-test'));assert.ok(!(await(await call('/rss.xml')).text()).includes('/posts/scheduled-test'));
response=await call('/api/admin/posts',{method:'POST',body:{title:'암호글',slug:'password-test',body:'protected needle content',status:'published',settings:{visibility:'password',password:'test-password-123'}}});assert.equal(response.status,201);let protectedPost=(await response.json()).post;assert.equal(protectedPost.settings.hasPassword,true);assert.equal(protectedPost.passwordHash,undefined);assert.ok(!JSON.stringify(protectedPost).includes('test-password-123'));let storedHash=sqlite.prepare('SELECT password_hash FROM post_settings WHERE post_id=?').get(protectedPost.id).password_hash;assert.ok(storedHash.startsWith('pbkdf2-sha256$100000$'));assert.ok(!storedHash.includes('test-password-123'));
response=await call('/posts/password-test');assert.equal(response.status,200);assert.ok(!(await response.text()).includes('protected needle content'));assert.ok(!(await(await call('/api/posts')).text()).includes('password-test'));
response=await worker.fetch(new Request('https://youngskylark.com/api/post-access/password-test',{method:'POST',headers:{origin:'https://youngskylark.com','content-type':'application/json'},body:JSON.stringify({password:'test-password-123'})}),env);assert.equal(response.status,200);const accessCookie=response.headers.get('set-cookie').split(';')[0];
response=await worker.fetch(new Request('https://youngskylark.com/posts/password-test',{headers:{cookie:accessCookie}}),env);assert.equal(response.status,200);assert.ok((await response.text()).includes('protected needle content'));
response=await call('/api/admin/posts/'+protectedPost.id,{method:'PUT',body:{version:protectedPost.version,settings:{password:'replacement-12345'}}});assert.equal(response.status,200);protectedPost=(await response.json()).post;response=await worker.fetch(new Request('https://youngskylark.com/posts/password-test',{headers:{cookie:accessCookie}}),env);assert.equal(response.status,200);assert.ok(!(await response.text()).includes('protected needle content'));
response=await call('/api/admin/posts',{method:'POST',body:{title:'이웃글',slug:'neighbor-test',body:'neighbor-only content',status:'published',settings:{visibility:'neighbors'}}});assert.equal(response.status,201);response=await call('/posts/neighbor-test');assert.equal(response.status,200);assert.ok(!(await response.text()).includes('neighbor-only content'));assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/posts/neighbor-test'));
response=await call('/api/admin/posts',{method:'POST',body:{title:'검색 허용 글',slug:'searchable-test',body:'UniqueSearchToken chemical methods',status:'published',settings:{visibility:'public',allowSearch:true,publishAt:'2020-01-01T00:00:00Z',kind:'post'}}});assert.equal(response.status,201);const searchable=(await response.json()).post;
response=await call('/api/search?q=UniqueSearchToken');assert.equal(response.status,200);let searchResults=(await response.json()).results;assert.ok(searchResults.some(item=>item.url==='/posts/searchable-test'));assert.equal(searchResults[0].passwordHash,undefined);assert.equal(searchResults[0].body,undefined);
assert.equal((await call('/api/search?q=')).status,422);assert.equal((await call('/api/search?q='+encodeURIComponent('x'.repeat(121)))).status,422);response=await call('/api/search?q=protected%20needle');assert.equal((await response.json()).results.length,0);
response=await call('/api/admin/posts/'+searchable.id,{method:'PUT',body:{version:searchable.version,settings:{allowSearch:false}}});assert.equal(response.status,200);response=await call('/api/search?q=UniqueSearchToken');assert.equal((await response.json()).results.length,0);assert.ok(!(await(await call('/sitemap.xml')).text()).includes('/posts/searchable-test'));assert.ok(!(await(await call('/feed.xml')).text()).includes('/posts/searchable-test'));
const imageBytes=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iSAAAAABJRU5ErkJggg==','base64'));
async function upload(name,type,content=imageBytes){const boundary='youngskylark-test-boundary',body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="file"; filename="'+name+'"\r\nContent-Type: '+type+'\r\n\r\n'),Buffer.from(content),Buffer.from('\r\n--'+boundary+'--\r\n')]);return worker.fetch(new Request('https://youngskylark.com/api/admin/media',{method:'POST',headers:{'Cf-Access-Jwt-Assertion':jwt,origin:'https://youngskylark.com','x-csrf-token':csrf,'content-type':'multipart/form-data; boundary='+boundary},body}),env);}
response=await upload('pixel.png','image/png');assert.equal(response.status,201);const media=(await response.json()).media;assert.ok(media.url.startsWith('/media/'));assert.ok(media.privateUrl.endsWith('/file'));response=await call(media.privateUrl);assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');assert.equal((await response.arrayBuffer()).byteLength,imageBytes.length);assert.equal((await call(media.url)).status,404);
assert.equal((await upload('fake.png','image/png',new TextEncoder().encode('<script>evil()</script>'))).status,415);assert.equal((await upload('big.txt','text/plain',new Uint8Array(1048577).fill(65))).status,413);assert.equal((await upload('calendar.ics','text/calendar',new TextEncoder().encode('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n'))).status,201);
response=await call('/api/admin/posts',{method:'POST',body:{title:'미디어 초안',slug:'media-test',format:'html',body:'<img src="'+media.privateUrl+'" alt="Test">',settings:{thumbnail:media.url}}});assert.equal(response.status,201);let mediaPost=(await response.json()).post;assert.ok(mediaPost.body.includes(media.url));assert.ok(!mediaPost.body.includes('/api/admin/media/'));assert.equal((await call(media.url)).status,404);
response=await call('/api/admin/posts/'+mediaPost.id,{method:'PUT',body:{version:mediaPost.version,status:'published',settings:{visibility:'public',publishAt:'2099-01-01T00:00:00Z'}}});assert.equal(response.status,200);mediaPost=(await response.json()).post;assert.equal((await call(media.url)).status,404);
response=await call('/api/admin/posts/'+mediaPost.id,{method:'PUT',body:{version:mediaPost.version,settings:{publishAt:null}}});assert.equal(response.status,200);mediaPost=(await response.json()).post;assert.equal((await call(media.url)).status,200);
response=await call('/api/admin/posts/'+mediaPost.id,{method:'PUT',body:{version:mediaPost.version,settings:{visibility:'password',password:'media-password-123'}}});assert.equal(response.status,200);assert.equal((await call(media.url)).status,404);
response=await call('/api/admin/stats');assert.equal(response.status,200);const stats=(await response.json());assert.equal(stats.views.history.length,30);assert.ok(stats.popular.length>0);assert.ok(stats.referrers.some(r=>r.host==='direct'));
assert.equal((await call('/api/admin/categories/'+category.id,{method:'DELETE',body:{}})).status,409);response=await call('/api/admin/posts/'+richPost.id);assert.equal((await response.json()).post.settings.categoryId,category.id);
assert.equal((await call('/api/admin/posts',{method:'POST',body:{title:'Too many tags',slug:'too-many-tags',tags:Array.from({length:31},(_,i)=>'tag'+i)}})).status,400);


response=await call('/api/search?q=UniqueStaticDOI');assert.ok((await response.json()).results.some(item=>item.url==='/research'));
response=await call('/api/admin/posts',{method:'POST',body:{title:'경쟁 수정',slug:'race-protection',body:'original',settings:{visibility:'private'}}});const racePost=(await response.json()).post;
const racingDB={...db,async batch(statements){sqlite.prepare('UPDATE posts SET version=version+1,body=? WHERE id=?').run('other writer',racePost.id);sqlite.prepare("UPDATE post_settings SET settings_json=json_set(settings_json,'$.visibility','neighbors') WHERE post_id=?").run(racePost.id);return db.batch(statements);}};
response=await worker.fetch(new Request('https://youngskylark.com/api/admin/posts/'+racePost.id,{method:'PUT',headers:{'Cf-Access-Jwt-Assertion':jwt,origin:'https://youngskylark.com','content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({version:racePost.version,body:'stale body',settings:{visibility:'public'}})}),{...env,DB:racingDB});assert.equal(response.status,409);assert.equal(sqlite.prepare('SELECT body FROM posts WHERE id=?').get(racePost.id).body,'other writer');assert.equal(JSON.parse(sqlite.prepare('SELECT settings_json FROM post_settings WHERE post_id=?').get(racePost.id).settings_json).visibility,'neighbors');
for(let i=0;i<25;i++){const stamp=new Date().toISOString();sqlite.prepare('INSERT INTO posts(id,title,slug,body,status,created_at,updated_at,published_at) VALUES(?,?,?,?,?,?,?,?)').run(webcrypto.randomUUID(),'Searchlimit '+i,'searchlimit-'+i,'LimitNeedle','published',stamp,stamp,stamp);}
response=await call('/api/search?q=LimitNeedle');assert.equal((await response.json()).results.length,20);

const absoluteMediaHTML=context.sanitizeRichHTML('<img src="https://youngskylark.com/api/admin/media/11111111-1111-4111-8111-111111111111/file">');assert.ok(absoluteMediaHTML.includes('src="/media/11111111-1111-4111-8111-111111111111"'));assert.ok(!absoluteMediaHTML.includes('/api/admin/media/'));
response=await call('/api/admin/preview',{method:'POST',body:{title:'Media preview',format:'html',body:'<img src="'+media.url+'">'}});html=await response.text();assert.ok(html.includes('https://youngskylark.com'+media.privateUrl));assert.equal((html.match(/<script\b/g)||[]).length,1);

assert.equal((await(await viewCall('/about',{referrer:'https://www.google.com/search?q=private-query',ip:'203.0.113.12'})).json()).recorded,true);
assert.equal((await(await viewCall('/privacy',{referrer:'https://www.reddit.com/r/science/comments/secret',ip:'203.0.113.12'})).json()).recorded,true);
assert.equal((await(await viewCall('/research',{referrer:'https://example.org/private-path?token=never-store-this',ip:'203.0.113.13'})).json()).recorded,true);
assert.equal((await(await viewCall('/percentage',{referrer:'https://youngskylark.com/research',ip:'203.0.113.12'})).json()).recorded,true);
assert.equal((await(await viewCall('/about',{referrer:'https://example.org/duplicate',ip:'203.0.113.12'})).json()).recorded,false);
response=await call('/api/admin/stats');const trafficStats=await response.json();assert.equal(trafficStats.visitors.today,4);assert.equal(trafficStats.visitors.yesterday,null);assert.equal(trafficStats.visitors.totalDaily,4);assert.equal(trafficStats.visitors.history.length,1);assert.ok(trafficStats.visitors.trackedSince);assert.equal(trafficStats.readersCount,0);assert.equal(trafficStats.channels.find(c=>c.channel==='search').views,1);assert.equal(trafficStats.channels.find(c=>c.channel==='social').views,1);assert.equal(trafficStats.channels.find(c=>c.channel==='referral').views,1);assert.ok(trafficStats.popular.some(p=>p.path==='/about'&&p.title==='About'&&p.views===1));
const storedTraffic=JSON.stringify(['cms_traffic_pages','cms_traffic_channels','cms_traffic_visitors','cms_traffic_daily'].map(table=>sqlite.prepare('SELECT * FROM '+table).all()));for(const raw of ['203.0.113.12','Mozilla/5.0','private-query','never-store-this','www.google.com','example.org'])assert.ok(!storedTraffic.includes(raw));
const originalSalt=sqlite.prepare('SELECT value FROM cms_public_security WHERE name=?').get('traffic-salt').value;vm.runInContext('trafficConfiguration=null;',context);assert.equal((await(await viewCall('/about',{ip:'203.0.113.12'})).json()).recorded,false);assert.equal(sqlite.prepare('SELECT value FROM cms_public_security WHERE name=?').get('traffic-salt').value,originalSalt);
const actualDate=vm.runInContext('Date',context),futureNow=Date.now()+86400000;class TomorrowDate extends actualDate{constructor(...args){super(...(args.length?args:[futureNow]));}static now(){return futureNow;}}context.Date=TomorrowDate;assert.equal((await(await viewCall('/about',{ip:'203.0.113.12'})).json()).recorded,true);const tomorrowDay=context.helpers.kstDay(futureNow);assert.equal(sqlite.prepare('SELECT visitors FROM cms_traffic_daily WHERE day_kst=?').get(tomorrowDay).visitors,1);context.Date=actualDate;

sqlite.prepare('DELETE FROM view_counts WHERE day_kst<>?').run(context.helpers.kstDay());response=await call('/api/admin/stats');const limitedHistory=(await response.json()).views;assert.equal(limitedHistory.history.length,1);assert.equal(limitedHistory.yesterday,null);assert.equal(limitedHistory.history[0].date,context.helpers.kstDay());

const toolkitSearch=await(await call('/api/search?q=Hartree')).json();
assert.ok(toolkitSearch.results.some(item=>item.url==='/energy-converter'));
const toolkitSitemap=await(await call('/sitemap.xml')).text();
for(const slug of ['energy-converter','compound-interest','molecular-weight','time-zones','ratio-scaler'])assert.ok(toolkitSitemap.includes('/'+slug));
assert.equal((await(await viewCall('/energy-converter',{ip:'203.0.113.50'})).json()).recorded,true);
assert.ok((await(await call('/writing')).text()).includes('Useful Tools'));
// SQLite stays open for cms-platform-test.mjs integration fixtures.
export {context,sqlite,db,env,call,jwt,csrf};
console.log('Passed CMS, widgets, rich editing, scheduled visibility, protected media, search, and administrator feature tests.');

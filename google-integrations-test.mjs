import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
let mode='ok',calls=[],tokenCalls=0;
const context={URL,URLSearchParams,AbortController,setTimeout,clearTimeout,Date,Number,Object,Map,Error,JSON,console,fetch:async(url,init)=>{
 calls.push({url:String(url),init});
 if(String(url)==='https://oauth2.googleapis.com/token'){tokenCalls++;assert.equal(init.method,'POST');assert.equal(init.redirect,'manual');if(mode==='auth-error')return Response.json({error:'secret-fake upstream text'},{status:400});return Response.json({access_token:'access-fake',token_type:'Bearer',expires_in:3600});}
 assert.equal(init.headers.authorization,'Bearer access-fake');
 if(mode==='denied')return Response.json({error:'secret-fake upstream text'},{status:403});
 if(String(url).includes('analyticsdata.googleapis.com')){assert.equal(init.method,'POST');const body=JSON.parse(init.body);assert.equal(body.dateRanges[0].startDate,'2026-12-01');return Response.json({rowCount:1,metadata:{timeZone:'Asia/Seoul'},rows:[{dimensionValues:[{value:'20261201'},{value:'/test'},{value:'South Korea'},{value:'desktop'},{value:'Organic Search'}],metricValues:[{value:'10'},{value:'4'},{value:'3'},{value:'100'},{value:'25'},{value:'0.5'}]}]});}
 if(String(url).includes('www.googleapis.com/webmasters')){const body=JSON.parse(init.body);assert.equal(body.type,'web');assert.equal(body.rowLimit,25000);const keywords=body.dimensions[0]==='query';return Response.json({rows:[{keys:keywords?['chemistry','https://youngskylark.com/test']:['2026-12-01','https://youngskylark.com/test','chemistry','kor','DESKTOP'],clicks:2,impressions:10,ctr:0.2,position:3}]});}
 const u=new URL(url);assert.equal(u.hostname,'adsense.googleapis.com');assert.equal(init.method,'GET');assert.equal(init.body,undefined);assert.equal(u.searchParams.get('currencyCode'),'KRW');assert.equal(u.searchParams.get('startDate.year'),'2026');assert.equal(u.searchParams.get('endDate.day'),'13');assert.equal(JSON.stringify(u.searchParams.getAll('metrics')),JSON.stringify(['ESTIMATED_EARNINGS','PAGE_VIEWS','PAGE_VIEWS_RPM','CLICKS']));assert.equal(u.searchParams.get('filters'),'OWNED_SITE_DOMAIN_NAME==youngskylark.com');return Response.json({totalMatchedRows:1,headers:['DATE','PAGE_URL','ESTIMATED_EARNINGS','PAGE_VIEWS','PAGE_VIEWS_RPM','CLICKS'].map(name=>({name})),rows:[{cells:['2026-12-01','https://youngskylark.com/test','150','50','3000','2'].map(value=>({value}))}],totals:{cells:['','','150','50','3000','2'].map(value=>({value}))}});
}};
vm.createContext(context);
const source=await fs.readFile(new URL('./google-integrations.js',import.meta.url),'utf8');
vm.runInContext(source.replace(/export (async )?function /g,'$1function ')+';globalThis.helpers={googleIntegrationStatus,fetchGoogleReport};',context);
const {googleIntegrationStatus,fetchGoogleReport}=context.helpers;
const empty=googleIntegrationStatus({});
for(const key of ['ga4','search-console','adsense']){assert.equal(empty[key].status,'not_connected');assert.equal(empty[key].configured,false);}
let result=await fetchGoogleReport({},{service:'ga4',start:'2026-12-01',end:'2026-12-13'});assert.equal(result.status,'not_connected');assert.equal(calls.length,0);
await assert.rejects(fetchGoogleReport({},{service:'bad',start:'2026-12-01',end:'2026-12-13'}),e=>e.status===400);
for(const range of [['2026-02-30','2026-12-13'],['2026-12-13','2026-12-01'],['2020-01-01','2026-12-13']])await assert.rejects(fetchGoogleReport({},{service:'ga4',start:range[0],end:range[1]}),e=>e.status===400);
const env={GOOGLE_CLIENT_ID:'client-fake',GOOGLE_CLIENT_SECRET:'secret-fake',GOOGLE_REFRESH_TOKEN:'refresh-fake',GA4_PROPERTY_ID:'12345',GSC_SITE_URL:'sc-domain:youngskylark.com',ADSENSE_ACCOUNT_ID:'pub-1234567890123456',UNRELATED_SECRET:'never-expose'};
const status=JSON.stringify(googleIntegrationStatus(env));assert.ok(!status.includes('secret-fake'));assert.ok(!status.includes('refresh-fake'));assert.ok(!status.includes('never-expose'));assert.equal(googleIntegrationStatus(env).ga4.status,'ready');
result=await fetchGoogleReport(env,{service:'ga4',start:'2026-12-01',end:'2026-12-13'});assert.equal(result.status,'connected');assert.equal(result.rows[0].metrics.screenPageViews,10);assert.equal(result.rows[0].dimensions.country,'South Korea');assert.equal(result.timezone,'Asia/Seoul');assert.equal(result.truncated,false);
result=await fetchGoogleReport(env,{service:'search-console',start:'2026-12-01',end:'2026-12-13'});assert.equal(result.rows[0].clicks,2);assert.equal(result.rows[0].dimensions.query,'chemistry');assert.equal(result.timezone,'America/Los_Angeles');
result=await fetchGoogleReport(env,{service:'search-console',start:'2026-12-01',end:'2026-12-13',view:'keywords',page:'https://youngskylark.com/test'});
assert.equal(result.rows[0].dimensions.query,'chemistry');assert.equal(result.rows[0].dimensions.page,'https://youngskylark.com/test');assert.equal(result.rows[0].ctr,0.2);
const keywordBody=JSON.parse(calls.at(-1).init.body);assert.deepEqual(keywordBody.dimensions,['query','page']);assert.deepEqual(keywordBody.dimensionFilterGroups,[{filters:[{dimension:'page',operator:'equals',expression:'https://youngskylark.com/test'}]}]);
const metricsSource=await fs.readFile(new URL('./cms-metrics.js',import.meta.url),'utf8');
vm.runInContext(metricsSource.replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'')+';globalThis.metricsHandler=handleMetrics;',context);
const reportUrl=new URL('https://youngskylark.com/api/admin/integrations/google/report?service=search-console&start=2026-12-01&end=2026-12-13&view=keywords&page=https%3A%2F%2Fyoungskylark.com%2Ftest');
const routeEnv={...env,DB:{prepare:()=>({first:async()=>null})}},routeContext={authenticate:async()=>({}),json:value=>value};
const routed=await context.metricsHandler(new Request(reportUrl),routeEnv,reportUrl,routeContext);assert.equal(routed.rows[0].dimensions.query,'chemistry');assert.deepEqual(JSON.parse(calls.at(-1).init.body).dimensions,['query','page']);assert.deepEqual(JSON.parse(calls.at(-1).init.body).dimensionFilterGroups,keywordBody.dimensionFilterGroups);
const beforeUnauthorized=calls.length;await assert.rejects(context.metricsHandler(new Request(reportUrl),routeEnv,reportUrl,{...routeContext,authenticate:async()=>{throw new Error('Unauthorized');}}),/Unauthorized/);assert.equal(calls.length,beforeUnauthorized);
for(const options of [{view:'invalid'},{service:'ga4',view:'keywords'},{page:'https://evil.example/test'},{page:'https://youngskylark.com@evil.example/test'}])await assert.rejects(fetchGoogleReport(env,{service:'search-console',start:'2026-12-01',end:'2026-12-13',...options}),e=>[400,422].includes(e.status));
result=await fetchGoogleReport(env,{service:'adsense',start:'2026-12-01',end:'2026-12-13'});assert.equal(result.estimated,true);assert.equal(result.currency,'KRW');assert.equal(result.rows[0].ESTIMATED_EARNINGS,150);assert.equal(result.totals.PAGE_VIEWS_RPM,3000);assert.equal(tokenCalls,1);
for(const [service,overrides]of [['ga4',{GA4_PROPERTY_ID:'../../evil'}],['adsense',{ADSENSE_ACCOUNT_ID:'bad'}],['search-console',{GSC_SITE_URL:'https://evil.example/'}]])await assert.rejects(fetchGoogleReport({...env,...overrides},{service,start:'2026-12-01',end:'2026-12-13'}),e=>e.status===422);
mode='denied';await assert.rejects(fetchGoogleReport(env,{service:'ga4',start:'2026-12-01',end:'2026-12-13'}),e=>e.status===403&&!e.message.includes('secret-fake'));
mode='auth-error';await assert.rejects(fetchGoogleReport({...env,GOOGLE_REFRESH_TOKEN:'refresh-new'},{service:'ga4',start:'2026-12-01',end:'2026-12-13'}),e=>e.status===401&&!e.message.includes('secret-fake'));
console.log('Google adapter checks passed: missing setup, dates, property validation, request contracts, token caching, reports, and secret-safe errors.');

// Exercise the actual admin keyword renderer without browser packages or disk output.
class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.textContent='';this.value='';this.events={};this.attrs={};}
 append(...nodes){this.children.push(...nodes);}prepend(...nodes){this.children.unshift(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}setAttribute(key,value){this.attrs[key]=value;}
 addEventListener(name,fn){this.events[name]=fn;}
}
const adminSource=await fs.readFile(new URL('./admin-extensions.js',import.meta.url),'utf8');
let adminResult={status:'not_connected',missing:['Google 읽기 전용 계정 인증']},adminCalls=[],adminError=false;
const ui={document:{createElement:tag=>new Element(tag)},URLSearchParams,Date,Number,String,Math,Array,encodeURIComponent,
 api:async path=>{adminCalls.push(path);if(path.startsWith('/api/admin/posts/'))return {post:{slug:'chemistry'}};if(adminError)throw new Error('계정 연결 오류');return adminResult;},
 errorMessage:e=>e.message,message:()=>{}};
vm.createContext(ui);
const single=name=>adminSource.split('\n').find(line=>line.startsWith('function '+name+'('));
vm.runInContext([single('n'),single('metric'),single('empty'),single('action'),adminSource.slice(adminSource.indexOf('function table('),adminSource.indexOf('function statsControls(')),adminSource.slice(adminSource.indexOf('async function searchKeywords('),adminSource.indexOf('async function analytics(')),'globalThis.renderKeywords=searchKeywords;'].join('\n'),ui);
const descendants=root=>[root,...root.children.flatMap(descendants)],textOf=root=>descendants(root).map(el=>el.textContent).join(' '),range={from:'2026-12-01',to:'2026-12-13'};
let host=new Element('div');await ui.renderKeywords(host,range);assert.match(textOf(host),/계정 연결이 필요/);assert.equal(descendants(host).some(el=>el.tagName==='table'),false);
adminResult={status:'connected',rows:[]};host=new Element('div');await ui.renderKeywords(host,range);assert.match(textOf(host),/검색어 데이터가 없/);
adminResult={status:'connected',truncated:true,rows:Array.from({length:51},(_,i)=>({dimensions:{query:i===50?'<script>keyword</script>':'chemistry '+i,page:'https://youngskylark.com/posts/chemistry'},clicks:2,impressions:10,ctr:0.2,position:3}))};
host=new Element('div');await ui.renderKeywords(host,range,'post-id');assert.ok(adminCalls.some(path=>path.includes('page=https%3A%2F%2Fyoungskylark.com%2Fposts%2Fchemistry')));assert.match(textOf(host),/20%/);assert.match(textOf(host),/25,000/);assert.match(textOf(host),/51행/);
assert.equal(descendants(host).filter(el=>el.tagName==='tbody')[0].children.length,50);
const next=descendants(host).find(el=>el.tagName==='button'&&el.textContent==='다음');await next.events.click();assert.match(textOf(host),/<script>keyword<\/script>/);assert.equal(descendants(host).some(el=>el.tagName==='script'),false);
const input=descendants(host).find(el=>el.tagName==='input');input.value='keyword';input.events.input();assert.equal(descendants(host).filter(el=>el.tagName==='tbody')[0].children.length,1);
input.value='absent';input.events.input();assert.match(textOf(host),/일치하는 검색어/);
adminError=true;host=new Element('div');await ui.renderKeywords(host,range);assert.match(textOf(host),/계정 연결 오류/);assert.match(textOf(host),/다시 불러오기/);
console.log('Admin keyword checks passed: connection and empty states, exact post filter, CTR, row cap, pagination, search, text-safe rendering and recoverable errors.');


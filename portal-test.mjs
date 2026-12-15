import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderSite,renderCategories,renderPortalSidebar,portalConfig,portalURL} from './site-template.js';
import {handlePortal,decoratePost,renderPagination} from './portal-public.js';
let checks=0;const ok=(value,message)=>{assert.ok(value,message);checks++;};
const publicPost={id:'p1',slug:'real-published-post',title:'A real published <title>',excerpt:'Actual excerpt & details',body:'One two three',status:'published',publishedAt:'2026-01-01T00:00:00Z',updatedAt:'2026-02-02T00:00:00Z',category:'article',tags:['Research & data'],settings:{visibility:'public',thumbnail:'/portrait.jpg',categoryId:'c1'}};
const hidden=[{...publicPost,slug:'private-secret',title:'PRIVATE_SECRET',settings:{visibility:'private'}},{...publicPost,slug:'draft-secret',title:'DRAFT_SECRET',status:'draft'},{...publicPost,slug:'future-secret',title:'FUTURE_SECRET',publishedAt:'2999-01-01'},{...publicPost,slug:'bad-date',title:'INVALID_DATE_SECRET',publishedAt:'invalid'}];
const categories=[{id:'c1',name:'Science',slug:'science',parentId:null,count:2},{id:'c2',name:'Chemistry',slug:'chemistry',parentId:'c1',count:1}];
let captured;
const context={getPortalData:async filter=>{captured=filter;return {posts:[publicPost,...hidden],featured:[publicPost,...hidden],pinned:[],total:25,totalPosts:25,page:filter.page,pageSize:12,categories,popular:[{...publicPost,url:'/posts/'+publicPost.slug}],recentComments:[{author:'<script>bad</script>',body:'<img src=x>',slug:publicPost.slug}],tags:[{name:'Research & data',count:1}],series:[{id:'s1',slug:'real-series',title:'Actual series',count:1}],config:{siteTitle:'YoungSkylark',tagline:'Knowledge, ideas and everyday resources.'}};}};
async function call(route,method='GET',ctx=context){const request=new Request('https://youngskylark.com'+route,{method});return handlePortal(request,{},new URL(request.url),ctx);}
let response=await call('/');let html=await response.text();
ok(response.status===200,'home renders');ok(html.includes('Knowledge, ideas and everyday resources.'),'approved home claim');
for(const post of hidden)ok(!html.includes(post.title),'hidden or invalid published date excluded from home');
ok(html.includes('A real published &lt;title&gt;'),'published title escaped');ok(!html.includes('<script>bad</script>'),'comment author escaped');
ok(html.includes('post-card-image'),'real thumbnail rendered');ok(html.includes('Popular posts'),'real popular articles rendered');
ok(html.indexOf('class="portal-popular-main"')<html.indexOf('class="portal-latest"'),'popular precedes latest');
ok(html.indexOf('class="portal-latest"')<html.indexOf('class="portal-research-link"')&&html.indexOf('class="portal-research-link"')<html.indexOf('class="portal-explore"'),'research and tools follow latest');
ok(!html.includes('How to fix common Excel printing problems'),'report mock articles never published');
ok(html.indexOf('class="site-search"')<html.indexOf('class="rail-block portal-popular"'),'right rail search comes before sidebar popular');
response=await call('/','HEAD');ok((await response.text())==='','HEAD home excludes body');
response=await call('/category/chemistry?page=2');html=await response.text();ok(captured.category==='chemistry'&&captured.page===2,'category and pagination delivered to DB context');ok(html.includes('aria-current="page">2</a>'),'current archive page shown');ok(html.includes('Chemistry'),'DB child category rendered');
response=await call('/tag/Research%20%26%20data');ok(captured.tag==='Research & data','encoded tag is decoded for the database query');
response=await call('/series/real-series');ok(captured.series==='real-series','series filter delivered');
for(const route of ['/posts','/writing','/resources','/contact','/categories','/tags','/series','/saved']){response=await call(route);ok(response?.status===200,route+' renders');}
response=await call('/search?q=%3Cscript%3E&page=3');html=await response.text();ok(captured.q==='<script>'&&captured.page===3,'search query and page delivered');ok(!html.includes('value="<script>"'),'search query escaped');ok(response.headers.get('x-robots-tag')==='noindex,follow','search page is noindex');
response=await call('/api/portal/chrome');const chrome=await response.json();ok(chrome.categoriesHtml.includes('Chemistry')&&chrome.sidebarHtml.includes('Recent comments'),'legacy static pages receive live public navigation');
ok(await call('/energy-converter')===null,'40 calculator routes pass through');ok(await call('/research')===null,'research page and original TOC figures pass through');ok(await call('/','POST')===null,'mutations pass through to backend');
response=await call('/', 'GET', {});html=await response.text();ok(html.includes('New writing on chemistry, computing and mathematics is on its way.'),'no-post homepage shows honest empty state');ok(!html.includes('Featured articles'),'no fabricated featured section');
const cyc=renderCategories([{id:'a',name:'A',slug:'a',parentId:'b'},{id:'b',name:'B',slug:'b',parentId:'a'}]);ok(cyc.includes('All posts'),'cyclic taxonomy does not recurse forever');
ok(portalURL('javascript:alert(1)','')==='','unsafe URL scheme rejected');ok(portalConfig({sidebarWidgets:[null,'unknown','views'],menuItems:[null,{}],skin:{accent:'red;}</style><script>',font:'other'}}).skin.accent==='#171719','unsafe skin values rejected');
const legacy=renderSite('Legacy tool','A description','<div id="calculator">Preserved body</div>','tools',[], '<p>Tool help</p>');ok(legacy.includes('id="calculator"')&&legacy.includes('Tool help'),'six-argument tool template contract preserved');
const body='<div class="post-body"><h2>One</h2><p>Original <sub>2</sub> and <sup>-1</sup> markup.</p><h2>Two</h2><p>Content two</p><h2>Three</h2><p>Content three</p><h2>Four</h2><p>Content four</p></div>';
const base='<html><body><article class="article cms-article"><p class="eyebrow">article · date</p><h1>Article</h1>'+body+'<section class="ad-placement" data-ad-placement="article" hidden></section><p class="post-tags"><span>Research & data</span></p></article></body></html>';
html=decoratePost(publicPost,base,{related:[publicPost,...hidden],previous:hidden[0],next:{...publicPost,slug:'real-next',title:'Actual next article'},series:{title:'Real series',slug:'real-series',posts:[publicPost,...hidden]},categories});
ok(html.match(/<div class="post-body">[\s\S]*?<\/div>/)?.[0].replace(/<section\b[^>]*data-ad-placement="article-middle"[^>]*>[\s\S]*?<\/section>/g,'')===body,'article body and actual sub/sup markup preserved around safe mid placement');
ok(html.includes('article-breadcrumb')&&html.includes('Youngseob Lee')&&html.includes('Updated'),'article metadata rendered');
ok(html.includes('/tag/Research%20%26%20data'),'tags link to real archive');ok(html.includes('Actual next article'),'next article rendered');ok(!html.includes('PRIVATE_SECRET'),'private related and series records suppressed');ok(html.includes('Saved articles on this browser'),'saved list discoverable');
for(const placement of ['article-top','article-middle','article-bottom'])ok((html.match(new RegExp('data-ad-placement="'+placement+'"','g'))||[]).length===1,placement+' has one slot');
ok(!html.includes('data-ad-placement="article"'),'legacy article ad removed');
const shortBase='<article class="article cms-article"><h1>Short</h1><div class="post-body"><p>Short content</p></div></article>';
html=decoratePost(publicPost,shortBase);ok(!html.includes('data-ad-placement="article-middle"'),'short article has no middle ad');ok(html.includes('data-post-public="true"'),'only publicly readable articles are recorded automatically locally');
html=decoratePost({...publicPost,settings:{visibility:'password'}},shortBase);ok(html.includes('data-post-public="false"')&&html.includes('noindex,follow'),'protected article excluded from automatic recent history and search');
ok(renderPagination({total:0,page:1,pageSize:12},new URL('https://youngskylark.com/posts'))==='','no fake pagination on empty archives');
for(const name of ['site-template.js','portal-public.js','post-enhancements.js','site-search.js','site-widgets.js']){const source=await readFile(new URL(name,import.meta.url),'utf8');ok(!/https?:\/\/[^'"\s]*example\./.test(source),name+' contains no fake external provider');}
const badges=renderCategories([],null);ok(!/Useful Tools<\/span><span class="category-count">/.test(badges),'static tools link has no fabricated zero badge');ok(!/Research<\/span><span class="category-count">/.test(badges),'research page link has no fabricated zero badge');ok(!/All posts<\/span><span class="category-count">/.test(badges),'unknown total omits its badge');
const reordered=renderPortalSidebar({config:{sidebarWidgets:['subscribe','exchange','comments','views','popular','clocks','ad']}});
ok(reordered.indexOf('site-search')<reordered.indexOf('subscription-block'),'search always precedes configurable widgets');
ok(reordered.indexOf('subscription-block')<reordered.indexOf('portal-live-widgets')&&reordered.indexOf('portal-live-widgets')<reordered.indexOf('Recent comments')&&reordered.indexOf('Recent comments')<reordered.indexOf('portal-popular'),'configured sidebar order is rendered');
ok(reordered.indexOf('portal-about')>reordered.indexOf('portal-popular'),'about always follows configurable widgets');
ok((reordered.match(/class="portal-live-widgets"/g)||[]).length===3,'live utilities have independent slots');
ok(reordered.indexOf('data-widget="exchange"')<reordered.indexOf('Recent comments')&&reordered.indexOf('Recent comments')<reordered.indexOf('data-widget="views"')&&reordered.indexOf('data-widget="views"')<reordered.indexOf('portal-popular')&&reordered.indexOf('portal-popular')<reordered.indexOf('data-widget="clocks"'),'live utilities keep their individual configured positions');
ok(!renderPortalSidebar({config:{sidebarWidgets:[]}}).includes('portal-live-widgets'),'all disabled live widgets omit their host');
// Exercise slot insertion and renumbering, including hidden widgets.
const {runInNewContext}=await import('node:vm');
const admin=await readFile(new URL('./admin-extensions.js',import.meta.url),'utf8');
let widgetRows=[];
const node=(tag,cls,text)=>({tag,text,value:'',children:[],append(...items){this.children.push(...items);},replaceChildren(...items){this.children=items;}});
function rowFor(key,checked=true){const checkbox={checked},select=node('select');return {dataset:{widgetRow:key},querySelector:selector=>selector==='[data-widget]'?checkbox:select,before(item){widgetRows.splice(widgetRows.indexOf(item),1);widgetRows.splice(widgetRows.indexOf(this),0,item);},after(item){widgetRows.splice(widgetRows.indexOf(item),1);widgetRows.splice(widgetRows.indexOf(this)+1,0,item);}};}
const preview=node('ol'),fields={querySelectorAll:()=>widgetRows,querySelector:()=>preview};
const helpers=runInNewContext('const widgetNames={views:"Views",clocks:"Clocks",exchange:"Exchange",popular:"Popular"};'+admin.slice(admin.indexOf('function widgetPositions('),admin.indexOf('async function appearance('))+';({widgetPositions,widgetMove})',{n:node});
widgetRows=[rowFor('popular'),rowFor('views'),rowFor('exchange',false),rowFor('clocks')];helpers.widgetPositions(fields);
ok(widgetRows[1].querySelector('select').value==='2','slot selector shows enabled position');ok(widgetRows[2].querySelector('select').disabled,'hidden widget has no slot');
const clockRow=widgetRows[3];helpers.widgetMove(fields,clockRow,1);ok(widgetRows[0]===clockRow,'move to first slot inserts ahead of existing widgets');ok(preview.children.map(item=>item.text).join(',')==='Clocks,Popular,Views','preview follows visible slots');
helpers.widgetMove(fields,clockRow,3);ok(widgetRows.filter(row=>row.querySelector('[data-widget]').checked).at(-1)===clockRow,'move to last slot shifts others up');
const hiddenRow=widgetRows.find(row=>row.dataset.widgetRow==='exchange');hiddenRow.querySelector('[data-widget]').checked=true;helpers.widgetPositions(fields);ok(hiddenRow.querySelector('select').value!=='','newly enabled widget receives a slot');
widgetRows.forEach(row=>row.querySelector('[data-widget]').checked=false);helpers.widgetPositions(fields);ok(preview.children.length===1&&widgetRows.every(row=>row.querySelector('select').disabled),'all disabled widgets retain an honest empty preview');
console.log('portal checks passed: '+checks);


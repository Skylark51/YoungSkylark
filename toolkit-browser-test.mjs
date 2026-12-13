
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=path.dirname(fileURLToPath(import.meta.url));
const server=http.createServer(async(req,res)=>{
 try{const u=new URL(req.url,'http://localhost');if(u.pathname.startsWith('/api/')){res.setHeader('content-type','application/json');res.end(JSON.stringify(u.pathname==='/api/posts'?{posts:[]}:u.pathname==='/api/site-settings'?{adsEnabled:false}:{}));return;}
 let name=decodeURIComponent(u.pathname);if(name==='/')name='/index.html';else if(!path.extname(name))name+='.html';
 const target=path.resolve(root,'.'+name);if(!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 const data=await readFile(target);res.setHeader('content-type',({'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.svg':'image/svg+xml','.jpg':'image/jpeg'}[path.extname(name)]||'application/octet-stream'));res.end(data);
 }catch{res.writeHead(404).end('Not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let browser,checks=0;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE || undefined});
 const context=await browser.newContext({viewport:{width:1440,height:1000},permissions:['clipboard-read','clipboard-write']});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/tools');
 await page.waitForFunction(()=>globalThis.YoungSkylarkCatalog);
 const tools=await page.evaluate(()=>globalThis.YoungSkylarkCatalog.tools);
 assert.equal(await page.locator('.tool-tile:visible').count(),40);checks++;
 assert.equal(await page.locator('.tool-grid').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),5);checks++;
 await page.locator('#toolkit-search').fill('Hartree');assert.equal(await page.locator('.tool-tile:visible').count(),1);checks++;
 await page.locator('#toolkit-search').fill('不存在');assert.equal(await page.locator('#toolkit-empty').isVisible(),true);checks++;
 await page.locator('#toolkit-search').fill('');await page.locator('[data-tool-filter=finance]').click();assert.equal(await page.locator('.tool-tile:visible').count(),6);checks++;
 await page.locator('[data-tool-filter=all]').click();await page.screenshot({path:path.join(root,'tools-desktop.png'),fullPage:true});
 for(const t of tools.filter(t=>t.fields.length)){
  await page.goto(base+'/'+t.id);await page.locator('#calculator-example').click();assert.equal(await page.locator('#calculator-error').isVisible(),false,t.id+': '+await page.locator('#calculator-error').textContent());assert.equal(await page.locator('#calculator-output').isVisible(),true,t.id);assert.equal(await page.locator('#calculator-copy').isEnabled(),true);checks+=3;
  const selectors=t.fields.filter(f=>f.type==='select'&&['solve','mode','kind','reference','operation'].includes(f.key));
  for(const f of selectors)for(const [v] of f.options){await page.locator('#calculator-example').click();await page.locator('[name="'+f.key+'"]').selectOption(v);await page.getByRole('button',{name:'Calculate',exact:true}).click();assert.equal(await page.locator('#calculator-error').isVisible(),false,t.id+' '+f.key+'='+v+': '+await page.locator('#calculator-error').textContent());checks++;}
 }
 await page.goto(base+'/energy-converter');await page.locator('#calculator-example').click();assert.match(await page.locator('#calculator-output').textContent(),/627.509/);checks++;
 await page.locator('#calculator-copy').click();await page.waitForFunction(()=>document.querySelector('#calculator-copy-status').textContent.length>0);assert.match(await page.locator('#calculator-copy-status').textContent(),/Copied/);checks++;
 const dl=page.waitForEvent('download');await page.locator('#calculator-download').click();assert.equal((await dl).suggestedFilename(),'energy-converter.txt');checks++;
 await page.locator('[name=value]').fill('');await page.getByRole('button',{name:'Calculate',exact:true}).click();assert.equal(await page.locator('#calculator-error').isVisible(),true);assert.equal(await page.locator('#calculator-copy').isEnabled(),false);checks+=2;
 await page.goto(base+'/relative-energy');await page.locator('[name=data]').fill('<img src=x onerror=alert(1)>\t0\nOther\t1');await page.getByRole('button',{name:'Calculate',exact:true}).click();assert.equal(await page.locator('#calculator-output img').count(),0);checks++;
 await page.goto(base+'/compound-interest');await page.locator('#calculator-example').click();assert.equal(await page.locator('#calculator-output svg').count(),1);checks++;
 await page.screenshot({path:path.join(root,'compound-interest-desktop.png'),fullPage:true});
 await page.goto(base+'/percentage');await page.locator('#percentage-form button[type=submit]').click();assert.equal(await page.locator('#percent-error').isVisible(),false);checks++;
 await page.goto(base+'/word-counter');assert.equal(await page.locator('#word-metrics').isVisible(),true);checks++;
 await page.goto(base+'/number-summary');await page.locator('#summary-example').click();assert.equal(await page.locator('#summary-result').isVisible(),true);checks++;
 await page.setViewportSize({width:390,height:844});await page.goto(base+'/tools');assert.equal(await page.locator('.tool-grid').first().evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),2);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);checks+=2;await page.screenshot({path:path.join(root,'tools-mobile.png'),fullPage:true});
 for(const id of ['energy-converter','relative-energy','loan-payment','time-zones','linear-regression','text-diff']){await page.goto(base+'/'+id);await page.locator('#calculator-example').click();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,id+' overflows mobile');checks++;}
 await page.goto(base+'/');assert.equal(await page.locator('.tool-grid .tool-tile').count(),10);checks++;
 assert.deepEqual(errors,[]);checks++;
 console.log(checks+' browser checks passed, including every new calculator and mode, existing tools, filtering, copying, downloads, injection escaping, charts and mobile overflow.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}

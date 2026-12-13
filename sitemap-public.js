import {publicSQL} from './cms-query.js';
const ORIGIN='https://youngskylark.com',CHUNK_SIZE=1000;
export const STATIC_DISCOVERY_PATHS=['/','/posts','/writing','/research','/tools','/energy-converter','/relative-energy','/photon-converter','/boltzmann-population','/eyring-rate','/thermodynamics','/equilibrium-constant','/reaction-selectivity','/molarity','/dilution','/molecular-weight','/reaction-equivalents','/reaction-yield','/ideal-gas','/pressure-temperature','/compound-interest','/savings-goal','/cagr','/inflation','/loan-payment','/investment-return','/percentage','/number-summary','/uncertainty','/linear-regression','/interpolation','/significant-figures','/number-list','/word-counter','/text-cleaner','/text-diff','/text-case','/duplicate-lines','/markdown-table','/reading-time','/date-calculator','/time-zones','/time-sum','/unit-converter','/ratio-scaler','/mean-vs-median','/about','/privacy','/resources','/contact','/categories','/tags','/series'];
const xml=value=>String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function response(request,body,type='application/xml; charset=utf-8',status=200){return new Response(request.method==='HEAD'?null:body,{status,headers:{'content-type':type,'cache-control':'public,max-age=0,must-revalidate','x-content-type-options':'nosniff'}});}
function isoDate(value){const date=new Date(value||'');return Number.isFinite(date.getTime())?date.toISOString():'';}
function postURL(row){return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(row.slug||'')?ORIGIN+'/posts/'+row.slug:null;}
const urlset=items=>'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+items.join('')+'</urlset>';
const staticURLs=()=>STATIC_DISCOVERY_PATHS.map(path=>'<url><loc>'+ORIGIN+path+'</loc></url>');
function postURLs(rows){return rows.map(row=>{const url=postURL(row);if(!url)return '';const modified=isoDate(row.updated_at)||isoDate(row.published_at);return '<url><loc>'+xml(url)+'</loc>'+(modified?'<lastmod>'+modified+'</lastmod>':'')+'</url>';});}
export async function handleDiscoveryFeeds(request,env,url){
 if(!['GET','HEAD'].includes(request.method))return null;
 const path=url.pathname,chunk=path.match(/^\/sitemap-posts-(\d+)\.xml$/),feed=path==='/feed.xml'||path==='/rss.xml';
 if(!feed&&path!=='/sitemap.xml'&&path!=='/sitemap-static.xml'&&!chunk)return null;
 if(path==='/sitemap-static.xml')return response(request,urlset(staticURLs()));
 const filter=publicSQL('p','s',new Date().toISOString(),{search:true}),join=' FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE '+filter.where;
 const db=env.DB;
 if(feed){const rows=db?(await db.prepare('SELECT p.title,p.slug,p.excerpt,p.published_at,p.created_at'+join+' ORDER BY p.published_at DESC,p.id LIMIT ?').bind(...filter.args,50).all()).results||[]:[];
  const items=rows.map(row=>{const link=postURL(row);if(!link)return '';const published=isoDate(row.published_at)||isoDate(row.created_at);return '<item><title>'+xml(row.title)+'</title><link>'+xml(link)+'</link><guid isPermaLink="true">'+xml(link)+'</guid><description>'+xml(row.excerpt||'')+'</description>'+(published?'<pubDate>'+new Date(published).toUTCString()+'</pubDate>':'')+'</item>';}).join('');
  return response(request,'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>YoungSkylark</title><link>'+ORIGIN+'</link><description>Knowledge, ideas and everyday resources.</description><language>en</language>'+items+'</channel></rss>','application/rss+xml; charset=utf-8');
 }
 const total=db?Number((await db.prepare('SELECT COUNT(*) AS count'+join).bind(...filter.args).first())?.count||0):0;
 const pages=Math.ceil(total/CHUNK_SIZE);
 if(path==='/sitemap.xml'&&total>CHUNK_SIZE){const locs=['/sitemap-static.xml',...Array.from({length:pages},(_,i)=>'/sitemap-posts-'+(i+1)+'.xml')];return response(request,'<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+locs.map(loc=>'<sitemap><loc>'+ORIGIN+loc+'</loc></sitemap>').join('')+'</sitemapindex>');}
 const page=chunk?Number(chunk[1]):1;if(chunk&&(!Number.isSafeInteger(page)||page<1||page>pages))return response(request,'Sitemap not found.','text/plain; charset=utf-8',404);
 const rows=db?(await db.prepare('SELECT p.slug,p.updated_at,p.published_at'+join+' ORDER BY p.id LIMIT ? OFFSET ?').bind(...filter.args,CHUNK_SIZE,(page-1)*CHUNK_SIZE).all()).results||[]:[];
 return response(request,urlset([...(chunk?[]:staticURLs()),...postURLs(rows)]));
}

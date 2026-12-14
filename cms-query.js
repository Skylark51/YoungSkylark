
const QUERY_ORIGIN='https://youngskylark.com';
function queryError(status,message,code='invalid_query'){throw Object.assign(new Error(message),{status,code});}
const queryDefaults={visibility:'public',publishAt:null,kind:'post',pinned:false,categoryId:null,seriesId:null,seriesOrder:0,productionMinutes:null,topic:'',thumbnail:'',allowComments:true,allowLikes:true,allowSearch:true,allowShare:true,allowExternalShare:true,license:'all-rights-reserved'};
function queryJSON(value,fallback){try{return JSON.parse(value);}catch{return fallback;}}
export function queriedPost(row,{includeSecret=false}={}){
  if(!row)return null;const settings={...queryDefaults,...queryJSON(row._settings_json||'{}',{})},post={id:row.id,title:row.title,slug:row.slug,excerpt:row.excerpt,body:row.body,category:row.category,status:row.status,bibliography:row.bibliography,doi:row.doi,tags:queryJSON(row.tags||'[]',[]),version:row.version,createdAt:row.created_at,updatedAt:row.updated_at,publishedAt:row.published_at,settings:{...settings,hasPassword:!!row._password_hash||!!row._has_password},format:row._format==='html'?'html':'markdown'};
  if(includeSecret)post.passwordHash=row._password_hash||'';if(post.body===undefined)delete post.body;return post;
}
export function publicSQL(alias='p',settings='s',now=new Date().toISOString(),{includeProtected=false,search=false}={}){
  const json="COALESCE("+settings+".settings_json,'{}')",visibility="COALESCE(json_extract("+json+",'$.visibility'),'public')",due="json_extract("+json+",'$.publishAt')";
  return {where:alias+".status='published' AND "+visibility+(includeProtected?" IN ('public','password','neighbors','mutual')":"='public'")+" AND ("+due+" IS NULL OR "+due+"='' OR "+due+"<=?)"+" AND ("+alias+".published_at IS NULL OR "+alias+".published_at<=?)"+(search?" AND COALESCE(json_extract("+json+",'$.allowSearch'),1)=1":''),args:[now,now]};
}
function queryOffset(params){
  if(params.cursor){try{const data=JSON.parse(atob(String(params.cursor).replace(/-/g,'+').replace(/_/g,'/')));if(Number.isSafeInteger(data.offset)&&data.offset>=0)return data.offset;}catch{}queryError(422,'목록 커서 형식이 올바르지 않습니다.');}
  const page=Number(params.page||1);if(!Number.isSafeInteger(page)||page<1)queryError(422,'페이지 번호를 확인해 주세요.');return (page-1)*Number(params.pageSize||params.limit||12);
}
function queryFTS(q){const words=String(q).match(/[\p{L}\p{N}_-]+/gu)||[];return words.slice(0,16).map(word=>'"'+word.replace(/"/g,'""')+'"*').join(' AND ');}
export async function queryPosts(db,params={},options={}){
  const admin=!!options.admin,maximum=options.internal?5000:100,pageSize=Math.min(maximum,Math.max(1,Number(params.pageSize||params.limit||12)));
  if(!Number.isInteger(pageSize))queryError(422,'페이지 크기를 확인해 주세요.');
  const offset=queryOffset({...params,pageSize}),where=[],args=[],json="COALESCE(s.settings_json,'{}')";let join=' LEFT JOIN post_settings s ON s.post_id=p.id ',score=false;
  if(!admin){const filter=publicSQL('p','s',new Date().toISOString(),{includeProtected:!!options.includeProtected,search:!!params.q||!!options.search});where.push(filter.where);args.push(...filter.args);}
  else if(params.status&&params.status!=='all'){if(params.status==='scheduled'){where.push("p.status='published' AND json_extract("+json+",'$.publishAt')>?");args.push(new Date().toISOString());}else if(['draft','published','archived'].includes(params.status)){where.push('p.status=?');args.push(params.status);}else queryError(422,'게시글 상태를 확인해 주세요.');}
  if(params.q){if(typeof params.q!=='string'||params.q.length>120)queryError(422,'검색어는 120자 이하로 입력해 주세요.');const expression=queryFTS(params.q);if(!expression)return {posts:[],total:0,page:Math.floor(offset/pageSize)+1,pageSize,nextCursor:null};join+=' JOIN cms_posts_fts ON cms_posts_fts.id=p.id ';where.push('cms_posts_fts MATCH ?');args.push(expression);score=true;}
  const category=params.categoryId||params.category;
  if(category){where.push("json_extract("+json+",'$.categoryId') IN (WITH RECURSIVE descendants(id) AS (SELECT id FROM cms_categories WHERE id=? OR slug=? UNION SELECT c.id FROM cms_categories c JOIN descendants d ON c.parent_id=d.id) SELECT id FROM descendants)");args.push(String(category),String(category));}
  if(params.tag){where.push('EXISTS(SELECT 1 FROM json_each(p.tags) WHERE value=?)');args.push(String(params.tag));}
  const series=params.seriesId||params.series;if(series){where.push("json_extract("+json+",'$.seriesId') IN(SELECT id FROM cms_series WHERE id=? OR slug=?)");args.push(String(series),String(series));}
  if(params.kind){where.push("COALESCE(json_extract("+json+",'$.kind'),'post')=?");args.push(String(params.kind));}
  if(params.pinned===true){where.push("COALESCE(json_extract("+json+",'$.pinned'),0)=1");}
  if(params.ids){if(!Array.isArray(params.ids)||params.ids.length>50)queryError(422,'게시글 선택 수를 확인해 주세요.');if(!params.ids.length)return{posts:[],total:0,page:1,pageSize,nextCursor:null};where.push('p.id IN('+params.ids.map(()=>'?').join(',')+')');args.push(...params.ids);}
  if(params.excludeId){where.push('p.id<>?');args.push(String(params.excludeId));}
  for(const [key,operator] of [['scheduledFrom','>='],['scheduledTo','<=']])if(params[key]){if(!Number.isFinite(Date.parse(params[key])))queryError(422,'예약 날짜 범위를 확인해 주세요.');where.push("json_extract("+json+",'$.publishAt')"+operator+'?');args.push(new Date(params[key]).toISOString());}
  const condition=where.length?' WHERE '+where.join(' AND '):'',total=Number((await db.prepare('SELECT COUNT(*) AS count FROM posts p '+join+condition).bind(...args).first())?.count||0);
  const columns=options.includeBody?'p.*':'p.id,p.title,p.slug,p.excerpt,p.category,p.status,p.bibliography,p.doi,p.tags,p.version,p.created_at,p.updated_at,p.published_at';
  let order=admin?'p.updated_at DESC,p.id':'COALESCE(json_extract('+json+",'$.pinned'),0) DESC,p.published_at DESC,p.id";
  if(score)order='bm25(cms_posts_fts),p.published_at DESC';
  if(params.sort==='oldest')order='p.published_at ASC,p.id';if(params.sort==='title')order='p.title COLLATE NOCASE,p.id';if(params.sort==='series')order="COALESCE(json_extract("+json+",'$.seriesOrder'),0),p.published_at,p.id";
  const rows=(await db.prepare('SELECT '+columns+",s.settings_json AS _settings_json,s.format AS _format,CASE WHEN LENGTH(COALESCE(s.password_hash,''))>0 THEN 1 ELSE 0 END AS _has_password"+(options.includeSecret?',s.password_hash AS _password_hash':'')+' FROM posts p '+join+condition+' ORDER BY '+order+' LIMIT ? OFFSET ?').bind(...args,pageSize,offset).all()).results||[];
  return {posts:rows.map(row=>queriedPost(row,{includeSecret:!!options.includeSecret})),total,page:Math.floor(offset/pageSize)+1,pageSize,nextCursor:offset+rows.length<total?btoa(JSON.stringify({offset:offset+rows.length})).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''):null};
}
export async function queryCategories(db,{admin=false}={}){
  const rows=(await db.prepare('SELECT id,name,slug,description,parent_id,sort_order FROM cms_categories ORDER BY sort_order,name').all()).results||[],filter=publicSQL();
  const counts=(await db.prepare("SELECT json_extract(COALESCE(s.settings_json,'{}'),'$.categoryId') AS category_id,COUNT(*) AS count FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE "+filter.where+' GROUP BY category_id').bind(...filter.args).all()).results||[],map=new Map(counts.map(row=>[row.category_id,Number(row.count)]));
  return rows.map(row=>({id:row.id,name:row.name,slug:row.slug,description:row.description,parentId:row.parent_id||null,sortOrder:Number(row.sort_order||0),count:map.get(row.id)||0}));
}
export async function queryTags(db,{admin=false,limit=100,offset=0}={}){
  const filter=publicSQL(),where=admin?'':(' WHERE '+filter.where),args=admin?[]:filter.args;
  const rows=(await db.prepare('SELECT t.value AS name,COUNT(DISTINCT p.id) AS count FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id CROSS JOIN json_each(p.tags) t'+where+' GROUP BY t.value ORDER BY count DESC,t.value LIMIT ? OFFSET ?').bind(...args,Math.min(1000,Number(limit)||100),Math.max(0,Number(offset)||0)).all()).results||[];
  return rows.map(row=>({name:row.name,count:Number(row.count)}));
}
export async function querySeries(db,{admin=false}={}){
  const rows=(await db.prepare('SELECT * FROM cms_series ORDER BY sort_order,title').all()).results||[],filter=publicSQL();
  const counts=(await db.prepare("SELECT json_extract(COALESCE(s.settings_json,'{}'),'$.seriesId') AS series_id,COUNT(*) AS count FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE "+filter.where+' GROUP BY series_id').bind(...filter.args).all()).results||[],map=new Map(counts.map(row=>[row.series_id,Number(row.count)]));
  return rows.map(row=>({id:row.id,title:row.title,slug:row.slug,description:row.description,sortOrder:Number(row.sort_order||0),count:map.get(row.id)||0}));
}
const siteDefaults={siteTitle:'Group Resolution',tagline:'Seeing the world more clearly, together.',homeLayout:'magazine',featuredPostIds:[],menuItems:[{label:'All posts',url:'/posts',enabled:true},{label:'Research',url:'/research',enabled:true},{label:'Useful Tools',url:'/tools',enabled:true}],sidebarWidgets:['popular','comments','ad','views','clocks','exchange','recentlyRead'],skin:{accent:'#171719',font:'system',density:'comfortable'},seo:{title:'Group Resolution',description:'Seeing the world more clearly, together.'},subscriptionUrl:''};
export function normalizeSiteConfig(input={}){
  if(!input||typeof input!=='object'||Array.isArray(input))queryError(422,'사이트 설정 형식을 확인해 주세요.');
  const text=(value,max,fallback)=>typeof value==='string'?value.slice(0,max):fallback;
  const safeURL=value=>{if(typeof value!=='string'||!value.trim())return '';try{const url=new URL(value,QUERY_ORIGIN);if(url.username||url.password||url.protocol!=='https:')return '';return String(value).startsWith('/')&&!String(value).startsWith('//')?url.pathname+url.search+url.hash:url.href;}catch{return '';}};
  const result={siteTitle:text(input.siteTitle,100,siteDefaults.siteTitle),tagline:text(input.tagline,250,siteDefaults.tagline),homeLayout:['magazine','list'].includes(input.homeLayout)?input.homeLayout:siteDefaults.homeLayout,featuredPostIds:Array.isArray(input.featuredPostIds)?input.featuredPostIds.filter(id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)).slice(0,20):[],menuItems:[],sidebarWidgets:[],skin:{},seo:{},subscriptionUrl:safeURL(input.subscriptionUrl||'')};
  result.menuItems=(Array.isArray(input.menuItems)?input.menuItems:siteDefaults.menuItems).slice(0,20).map(item=>({label:text(item.label,80,''),url:safeURL(item.url||''),enabled:item.enabled!==false})).filter(item=>item.label&&item.url);
  const widgets=['search','categories','popular','comments','ad','subscribe','views','clocks','exchange','recentlyRead','about','tools'];result.sidebarWidgets=[...new Set((Array.isArray(input.sidebarWidgets)?input.sidebarWidgets:siteDefaults.sidebarWidgets).filter(key=>widgets.includes(key)))];
  result.skin={accent:/^#[0-9a-f]{6}$/i.test(input.skin?.accent||'')?input.skin.accent:siteDefaults.skin.accent,font:['system','serif'].includes(input.skin?.font)?input.skin.font:siteDefaults.skin.font,density:['comfortable','compact'].includes(input.skin?.density)?input.skin.density:siteDefaults.skin.density};
  result.seo={title:text(input.seo?.title,150,result.siteTitle),description:text(input.seo?.description,350,result.tagline)};return result;
}
export async function getSiteConfig(db){
 const row=await db.prepare('SELECT value FROM cms_settings WHERE id=?').bind('site-config').first(),config=normalizeSiteConfig(queryJSON(row?.value||'{}',{}));
 if(config.siteTitle==='YoungSkylark')config.siteTitle='Group Resolution';
 if(config.tagline==='Knowledge, ideas and everyday resources.')config.tagline='Seeing the world more clearly, together.';
 if(config.seo.title==='YoungSkylark')config.seo.title=config.siteTitle;
 if(config.seo.description==='Knowledge, ideas and everyday resources.')config.seo.description=config.tagline;
 return config;
}
export async function getPortalData(env,params={}){
  const db=env.DB,listing=await queryPosts(db,params),config=await getSiteConfig(db),categories=await queryCategories(db),tags=await queryTags(db),series=await querySeries(db),pinned=(await queryPosts(db,{pinned:true,pageSize:6})).posts,featured=config.featuredPostIds.length?(await queryPosts(db,{ids:config.featuredPostIds,pageSize:20})).posts:[];
  const filter=publicSQL(),popularRows=(await db.prepare("SELECT p.id,SUM(v.views) AS views FROM cms_traffic_pages v JOIN posts p ON v.path='/posts/'||p.slug LEFT JOIN post_settings s ON s.post_id=p.id WHERE v.day_kst BETWEEN ? AND ? AND "+filter.where+' GROUP BY p.id ORDER BY views DESC LIMIT 10').bind(new Date(Date.now()+9*3600000-29*86400000).toISOString().slice(0,10),new Date(Date.now()+9*3600000).toISOString().slice(0,10),...filter.args).all()).results||[],popularPosts=popularRows.length?(await queryPosts(db,{ids:popularRows.map(row=>row.id),pageSize:10})).posts:[],popular=popularRows.map(row=>({...popularPosts.find(post=>post.id===row.id),views:Number(row.views)})).filter(post=>post.id);
  const recentComments=(await db.prepare("SELECT c.id,c.author,c.body,c.created_at,p.title,p.slug FROM cms_comments c JOIN posts p ON p.id=c.post_id LEFT JOIN post_settings s ON s.post_id=p.id WHERE c.status='approved' AND "+filter.where+" AND COALESCE(json_extract(COALESCE(s.settings_json,'{}'),'$.allowComments'),1)=1 ORDER BY c.created_at DESC LIMIT 5").bind(...filter.args).all()).results||[];
  const globalGate=publicSQL(),totalPosts=Number((await db.prepare('SELECT COUNT(*) AS n FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE '+globalGate.where).bind(...globalGate.args).first())?.n||0);
  return {...listing,totalPosts,categories,tags,series,pinned,featured,popular,recentComments:recentComments.map(row=>({id:row.id,author:row.author,body:row.body.slice(0,180),createdAt:row.created_at,title:row.title,slug:row.slug,postSlug:row.slug,url:'/posts/'+row.slug})),config};
}
export async function getPostDiscovery(env,post){
  const related=(await queryPosts(env.DB,{categoryId:post.settings?.categoryId||undefined,excludeId:post.id,pageSize:6})).posts,filter=publicSQL(),json="COALESCE(s.settings_json,'{}')";let series=null,previous=null,next=null;
  if(post.settings?.seriesId){const row=await env.DB.prepare('SELECT * FROM cms_series WHERE id=?').bind(post.settings.seriesId).first();if(row){const list=await queryPosts(env.DB,{seriesId:row.id,sort:'series',pageSize:100});series={title:row.title,slug:row.slug,posts:list.posts,total:list.total,nextCursor:list.nextCursor};}
    for(const [name,op,sort] of [['previous','<','DESC'],['next','>','ASC']]){const row=await env.DB.prepare("SELECT p.*,s.settings_json AS _settings_json,s.format AS _format FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE "+filter.where+" AND json_extract("+json+",'$.seriesId')=? AND COALESCE(json_extract("+json+",'$.seriesOrder'),0)"+op+"? ORDER BY COALESCE(json_extract("+json+",'$.seriesOrder'),0) "+sort+',p.id LIMIT 1').bind(...filter.args,post.settings.seriesId,Number(post.settings.seriesOrder||0)).first();if(name==='previous')previous=queriedPost(row);else next=queriedPost(row);}
  }else for(const [name,op,sort] of [['previous','<','DESC'],['next','>','ASC']]){const row=await env.DB.prepare('SELECT p.*,s.settings_json AS _settings_json,s.format AS _format FROM posts p LEFT JOIN post_settings s ON s.post_id=p.id WHERE '+filter.where+' AND p.published_at'+op+'? ORDER BY p.published_at '+sort+',p.id LIMIT 1').bind(...filter.args,post.publishedAt).first();if(name==='previous')previous=queriedPost(row);else next=queriedPost(row);}
  return {related,previous,next,series};
}


import {handleWatch} from './watch.js';
import {createAuth} from './auth.js';
import {normalize} from '../public/model.js';
const MAX_STATE=1_000_000, MAX_FILE=1_000_000;
const json=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
const empty=()=>normalize({schemaVersion:3,tasks:[],projects:[]});
export async function handleAPI(request,env){
 const url=new URL(request.url),path=url.pathname;
 // Each site uses host-only cookies and accepts writes only from its own origin.
 if(url.origin!==env.APP_ORIGIN && url.origin!==env.MOBILE_ORIGIN)return json({error:'站点未配置'},403);
 if(path==='/api/health')return json({ready:!!(env.DB&&env.BETTER_AUTH_SECRET),version:3});
 if(!env.DB||!env.BETTER_AUTH_SECRET)return json({error:'账户服务尚未配置'},503);
 if(!['GET','HEAD'].includes(request.method)){
   if(request.headers.get('origin')!==url.origin)return json({error:'请求来源不正确'},403);
   if(Number(request.headers.get('content-length')||0)>MAX_STATE*2)return json({error:'请求内容过大'},413);
 }
 const auth=createAuth(env,url.origin);
 if(path.startsWith('/api/auth/'))return auth.handler(request);
 const session=await auth.api.getSession({headers:request.headers});if(!session)return json({error:'请先登录'},401);const owner=session.user.id;if(request.headers.get('x-workspace-owner')&&request.headers.get('x-workspace-owner')!==owner)return json({error:'账户已切换，请刷新页面'},403);
 if(path==='/api/watch')return handleWatch(request,env,owner,json,MAX_STATE);
 if(path==='/api/state'){
  if(request.method==='GET'){const row=await env.DB.prepare('SELECT revision,data,updated_at FROM workspace WHERE owner=?').bind(owner).first();return json(row?{owner,revision:row.revision,data:JSON.parse(row.data),updatedAt:row.updated_at}:{owner,revision:0,data:empty()});}
  if(request.method==='PUT'){
   const text=await request.text();if(new TextEncoder().encode(text).length>MAX_STATE)return json({error:'任务数据超过 1MB，请导出并清理历史任务'},413);
   let input,data;try{input=JSON.parse(text);if(input.owner!==owner)return json({error:'账户已切换，请刷新页面'},403);if(!Number.isSafeInteger(input.revision)||input.revision<0)throw Error('版本号不正确');data=normalize(input.data);}catch(e){return json({error:e.message},400)}
   const statement=input.revision===0
    ?env.DB.prepare('INSERT INTO workspace(owner,revision,data) VALUES(?,1,?) ON CONFLICT(owner) DO NOTHING').bind(owner,JSON.stringify(data))
    :env.DB.prepare("UPDATE workspace SET data=?,revision=revision+1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE owner=? AND revision=?").bind(JSON.stringify(data),owner,input.revision);
   const result=await statement.run();if(!result.meta.changes)return json({error:'云端已更新，请合并后重试'},409);
   await env.DB.prepare("DELETE FROM attachment WHERE owner=? AND task_id NOT IN (SELECT json_extract(value,'$.id') FROM json_each(?,'$.tasks'))").bind(owner,JSON.stringify(data)).run();
   return json({revision:input.revision+1});
  }
 }
 if(path==='/api/backups'&&request.method==='GET'){const r=await env.DB.prepare('SELECT revision,saved_at FROM workspace_backup WHERE owner=? ORDER BY revision DESC LIMIT 20').bind(owner).all();return json(r.results);}
 if(path.startsWith('/api/backups/')&&request.method==='GET'){const revision=Number(path.split('/').pop());if(!Number.isSafeInteger(revision))return json({error:'快照编号错误'},400);const r=await env.DB.prepare('SELECT data FROM workspace_backup WHERE owner=? AND revision=?').bind(owner,revision).first();return r?json({data:JSON.parse(r.data)}):json({error:'快照不存在'},404);}
 if(path==='/api/attachments'&&request.method==='GET'){
  const id=url.searchParams.get('task');if(!id)return json({error:'缺少任务编号'},400);const result=await env.DB.prepare('SELECT id,name,mime,size,created_at FROM attachment WHERE owner=? AND task_id=? ORDER BY created_at').bind(owner,id).all();return json(result.results);
 }
 if(path==='/api/attachments'&&request.method==='POST'){if(request.headers.get('x-workspace-owner')!==owner)return json({error:'账户已切换，请刷新页面'},403);
  const task=url.searchParams.get('task'),name=(request.headers.get('x-file-name')||'').slice(0,800);let filename;try{filename=decodeURIComponent(name).replace(/[\r\n\x00]/g,'').slice(0,200)}catch{return json({error:'文件名错误'},400)}
  if(!task||!filename)return json({error:'缺少任务或文件名'},400);const state=await env.DB.prepare('SELECT data FROM workspace WHERE owner=?').bind(owner).first();if(!state||!JSON.parse(state.data).tasks.some(t=>t.id===task))return json({error:'任务不存在，请先同步'},404);
  const body=await request.arrayBuffer();if(!body.byteLength||body.byteLength>MAX_FILE)return json({error:'附件需在 1MB 以内'},413);const id=crypto.randomUUID();const result=await env.DB.prepare('INSERT INTO attachment(id,owner,task_id,name,mime,size,body) SELECT ?,?,?,?,?,?,? WHERE (SELECT COALESCE(SUM(size),0) FROM attachment WHERE owner=?) + ? <= 20000000').bind(id,owner,task,filename,request.headers.get('content-type')||'application/octet-stream',body.byteLength,Array.from(new Uint8Array(body)),owner,body.byteLength).run();return result.meta.changes?json({id},201):json({error:'账户附件总量超过 20MB'},413);
 }
 if(path.startsWith('/api/attachments/')){
  const id=path.split('/').pop();if(request.method==='DELETE'){await env.DB.prepare('DELETE FROM attachment WHERE owner=? AND id=?').bind(owner,id).run();return json({ok:true})}
  if(request.method==='GET'){const row=await env.DB.prepare('SELECT name,mime,body FROM attachment WHERE owner=? AND id=?').bind(owner,id).first();if(!row)return json({error:'附件不存在'},404);return new Response(row.body,{headers:{'content-type':row.mime,'content-disposition':`attachment; filename*=UTF-8''${encodeURIComponent(row.name)}`,'cache-control':'no-store','content-security-policy':"default-src 'none'; sandbox",'x-content-type-options':'nosniff'}})}
 }
 return json({error:'接口不存在'},404);
}
export default {async fetch(request,env){try{if(new URL(request.url).pathname.startsWith('/api/'))return await handleAPI(request,env);return env.ASSETS.fetch(request)}catch{return json({error:'服务暂时不可用，请稍后重试'},500)}}};

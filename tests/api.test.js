import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {getMigrations} from 'better-auth/db/migration';
import {createAuth} from '../server/auth.js';
import {localD1} from '../server/local-db.js';
import {handleAPI} from '../server/worker.js';
const origin='http://127.0.0.1:4173';
async function fixture(){const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');const env={DB:localD1(sql),AUTH_DB:sql,APP_ORIGIN:origin,BETTER_AUTH_SECRET:randomBytes(48).toString('hex')};await(await getMigrations(createAuth(env).options)).runMigrations();sql.exec(readFileSync('migrations/0002_workspace.sql','utf8').replace(/^\uFEFF/,''));return {sql,env};}
function request(env,path,options={},site=env.APP_ORIGIN){return handleAPI(new Request(site+path,{...options,headers:{origin:site,'content-type':'application/json','x-forwarded-for':options.ip||'127.0.0.1',...options.headers}}),env)}
async function register(env,email){const password=randomBytes(18).toString('base64url');const r=await request(env,'/api/auth/sign-up/email',{method:'POST',body:JSON.stringify({name:'测试账户',email,password})});assert.equal(r.status,200,await r.clone().text());return {cookie:r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '),password,user:(await r.json()).user};}
const state=title=>({schemaVersion:3,tasks:[{id:'a',title}],projects:[]});
test('注册、哈希密码、会话、账户隔离、版本冲突、云端快照',async()=>{const {sql,env}=await fixture();try{const a=await register(env,'first@example.test'),b=await register(env,'second@example.test');const hash=sql.prepare('SELECT password FROM account WHERE userId=?').get(a.user.id).password;assert.notEqual(hash,a.password);assert.ok(hash.length>40);
 let r=await request(env,'/api/state');assert.equal(r.status,401);
 r=await request(env,'/api/state',{headers:{cookie:a.cookie}});assert.equal((await r.json()).revision,0);
 r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:a.user.id,revision:0,data:state('第一版')})});assert.equal(r.status,200,await r.clone().text());assert.equal((await r.json()).revision,1);
 r=await request(env,'/api/state',{headers:{cookie:b.cookie}});assert.equal((await r.json()).data.tasks.length,0);
 r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:a.user.id,revision:0,data:state('过期覆盖')})});assert.equal(r.status,409);
 r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:a.user.id,revision:1,data:state('第二版')})});assert.equal(r.status,200);assert.equal((await r.json()).revision,2);
 r=await request(env,'/api/backups/1',{headers:{cookie:a.cookie}});assert.equal((await r.json()).data.tasks[0].title,'第一版');
 r=await request(env,'/api/backups/1',{headers:{cookie:b.cookie}});assert.equal(r.status,404);
 r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie,origin:'https://evil.example'},body:'{}'});assert.equal(r.status,403);
 r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:a.user.id,revision:2,data:state('')})});assert.equal(r.status,400);r=await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:b.user.id,revision:2,data:state('错误账户')})});assert.equal(r.status,403);
 }finally{sql.close()}});
test('附件按账户隔离，支持上传下载删除',async()=>{const {sql,env}=await fixture();try{const a=await register(env,'files@example.test'),b=await register(env,'outsider@example.test');await request(env,'/api/state',{method:'PUT',headers:{cookie:a.cookie},body:JSON.stringify({owner:a.user.id,revision:0,data:state('附件任务')})});let r=await request(env,'/api/attachments?task=a',{method:'POST',headers:{cookie:a.cookie,'content-type':'text/plain','x-file-name':encodeURIComponent('备注.txt'),'x-workspace-owner':a.user.id},body:'hello'});assert.equal(r.status,201,await r.clone().text());const id=(await r.json()).id;r=await request(env,'/api/attachments/'+id,{headers:{cookie:b.cookie}});assert.equal(r.status,404);r=await request(env,'/api/attachments/'+id,{headers:{cookie:a.cookie}});assert.equal(await r.text(),'hello');assert.ok(r.headers.get('content-disposition').startsWith('attachment;'));await request(env,'/api/attachments/'+id,{method:'DELETE',headers:{cookie:a.cookie}});r=await request(env,'/api/attachments/'+id,{headers:{cookie:a.cookie}});assert.equal(r.status,404);}finally{sql.close()}});

test('未登录、退出和会话过期都禁止访问工作台数据',async()=>{
 const {sql,env}=await fixture();
 try {
  const privatePaths=['/api/state','/api/backups','/api/backups/1','/api/attachments?task=a','/api/attachments/example'];
  async function assertLocked(cookie=''){
   const headers={cookie};
   const session=await request(env,'/api/auth/get-session',{headers});
   assert.equal(await session.json(),null);
   for(const path of privatePaths){
    const response=await request(env,path,{headers});
    assert.equal(response.status,401,path);
   }
   const write=await request(env,'/api/state',{headers,method:'PUT',body:'{}'});
   assert.equal(write.status,401);
  }
  await assertLocked();
  const {cookie,user}=await register(env,'session@example.test');
  const active=await request(env,'/api/auth/get-session',{headers:{cookie}});
  assert.equal((await active.json()).user.id,user.id);
  const logout=await request(env,'/api/auth/sign-out',{headers:{cookie},method:'POST',body:'{}'});
  assert.equal(logout.status,200);
  await assertLocked(cookie);
  const other=await register(env,'expired@example.test');
  sql.prepare('UPDATE session SET expiresAt=? WHERE userId=?').run(1,other.user.id);
  await assertLocked(other.cookie);
 }finally{sql.close()}
});

test('主站和手机站分别登录，共用项目与任务，拒绝跨站写入', async () => {
  const {sql,env}=await fixture();
  try {
    env.APP_ORIGIN='https://taskoranow.com';
    env.MOBILE_ORIGIN='https://app.taskoranow.com';
    const email='mobile-test@example.test';
    const desktop=await register(env,email);
    const owner=desktop.user.id;
    const write=(cookie,revision,data)=>({
      method:'PUT',headers:{cookie},body:JSON.stringify({owner,revision,data})
    });
    const initial=state('电脑安排的任务');
    initial.projects.push({id:'p',name:'工作'});
    initial.tasks[0].project='p';
    initial.tasks[0].planned='2026-12-17';
    assert.equal((await request(env,'/api/state',write(desktop.cookie,0,initial))).status,200);
    const mobile=(path,options={})=>request(env,path,options,env.MOBILE_ORIGIN);
    assert.equal((await mobile('/api/state')).status,401);
    const signIn=await mobile('/api/auth/sign-in/email',{
      method:'POST',body:JSON.stringify({email,password:desktop.password})
    });
    assert.equal(signIn.status,200);
    assert.equal((await signIn.json()).user.id,owner);
    const cookies=signIn.headers.getSetCookie();
    assert.ok(cookies.length);
    for (const cookie of cookies) assert.doesNotMatch(cookie,/;\s*Domain=/i);
    const cookie=cookies.map(c=>c.split(';')[0]).join('; ');
    const current=await (await mobile('/api/state',{headers:{cookie}})).json();
    assert.equal(current.data.tasks[0].title,'电脑安排的任务');
    assert.equal(current.data.projects[0].name,'工作');
    current.data.tasks[0].done=true;
    const update=write(cookie,current.revision,current.data);
    assert.equal((await mobile('/api/state',{...update,headers:{cookie,origin:env.APP_ORIGIN}})).status,403);
    assert.equal((await request(env,'/api/state',update,'https://unknown.taskoranow.com')).status,403);
    assert.equal((await mobile('/api/state',update)).status,200);
    const desktopState=await (await request(env,'/api/state',{headers:{cookie:desktop.cookie}})).json();
    assert.equal(desktopState.data.tasks[0].done,true);
    assert.equal(desktopState.revision,2);
  } finally { sql.close(); }
});

test('Watch 读取当前账号待办、离线回放和重复任务幂等，保留网页修改',async()=>{
 const {sql,env}=await fixture();
 try{
  const a=await register(env,'watch@example.test'),owner=a.user.id;
  const headers={cookie:a.cookie,'x-workspace-owner':owner};
  const send=(command,h=headers)=>request(env,'/api/watch',{method:command?'POST':'GET',headers:h,body:command?JSON.stringify(command):undefined});
  assert.equal((await send(null,{})).status,401);
  assert.equal((await send(null,{...headers,'x-workspace-owner':'wrong'})).status,403);
  const add={op:'add',id:crypto.randomUUID(),title:'听写记录'};
  let reply=await (await send(add)).json();
  assert.equal(reply.rows[0].plan,'');
  assert.equal((await (await send(add)).json()).rows.length,1);
  const data=state('日常');
  data.tasks[0].repeat={unit:'day',interval:1,from:'schedule'};
  data.tasks[0].planned='2026-12-18';
  data.tasks[0].note='网页端修改';
  data.tasks[0].project='p';
  data.projects.push({id:'p',name:'办公',due:'2026-12-20',flagged:true});
  data.tasks.push({id:'drop',title:'放弃',status:'dropped'},{id:'done',title:'完成',done:true});
  assert.equal((await request(env,'/api/state',{method:'PUT',headers,body:JSON.stringify({owner,revision:1,data})})).status,200);
  reply=await (await send()).json();
  assert.equal(reply.rows.length,1);
  assert.equal(reply.rows[0].due,'2026-12-20');
  assert.equal(reply.rows[0].flagged,true);
  const plan={op:'plan',id:'a',date:'2026-12-19',title:'日常',previous:''};
  assert.equal((await (await send(plan)).json()).conflict,true);
  assert.equal((await send({...plan,date:'bad'})).status,400);
  assert.equal((await (await send({...plan,previous:'2026-12-18'})).json()).rows[0].plan,plan.date);
  const finish={...plan,op:'complete'};
  for(let i=0;i<2;i++){
    reply=await (await send(finish)).json();
    assert.equal(reply.rows.length,1);
    assert.equal(reply.rows[0].plan,'2026-12-20');
    assert.equal(reply.doneByDay[plan.date],1);
    assert.equal(reply.rows[0].note,'网页端修改');
  }
  const saved=await (await request(env,'/api/state',{headers})).json();
  assert.equal(saved.revision,4);
  assert.equal(saved.data.tasks.length,4);
  assert.equal(saved.data.tasks[0].done,true);
 }finally{sql.close()}
});

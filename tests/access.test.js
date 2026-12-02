import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, readdirSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {validateHtmlFile} from '../src/security.js';
const admin='00000000-0000-0000-0000-000000000001', a='00000000-0000-0000-0000-000000000002', b='00000000-0000-0000-0000-000000000003';
let db,cid;
async function as(role,id,sql){
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub','${id||''}',false);`);
  try{return await db.exec(sql);}finally{await db.exec('reset role');}
}
before(async()=>{
  db=new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to anon,authenticated; grant execute on function auth.uid() to anon,authenticated;`);
  await db.exec(readFileSync(new URL('../supabase/schema.sql',import.meta.url),'utf8'));
  await db.exec(`insert into auth.users values('${admin}','admin@example.com'),('${a}','a@example.com'),('${b}','b@example.com');update public.profiles set role='admin' where id='${admin}';`);
  const r=await as('authenticated',admin,`select public.add_concept('ROMACO','Private','pharma','Concept','<h1>secret</h1>') id`);cid=r[0].rows[0].id;
  await as('authenticated',admin,`insert into public.concept_grants values('${cid}','${a}')`);
});
after(async()=>{await db?.close();});
test('anonymous cannot read metadata or HTML',async()=>{
  for(const table of ['concepts','concept_documents','profiles','concept_grants'])await assert.rejects(as('anon',null,`select * from public.${table}`),/permission denied/);
});
test('viewer sees only explicitly granted concept and HTML',async()=>{
  for(const table of ['concepts','concept_documents']){
    assert.equal((await as('authenticated',a,`select * from public.${table}`))[0].rows.length,1);
    assert.equal((await as('authenticated',b,`select * from public.${table}`))[0].rows.length,0);
  }
});
test('viewer cannot create concepts, grant access, or promote self',async()=>{
  await assert.rejects(as('authenticated',b,`select public.add_concept('x','','pharma','Concept','secret')`),/Admin required/);
  await assert.rejects(as('authenticated',b,`insert into public.concept_grants values('${cid}','${b}')`),/row-level security/);
  await assert.rejects(as('authenticated',b,`update public.profiles set role='admin' where id='${b}'`),/permission denied/);
  await assert.rejects(as('authenticated',b,`select public.set_user_role('${b}','admin')`),/Admin required/);
});
test('admin can delegate role and cannot demote self',async()=>{
  await as('authenticated',admin,`select public.set_user_role('${b}','admin')`);
  assert.equal((await as('authenticated',b,'select * from public.concept_documents'))[0].rows.length,1);
  await as('authenticated',admin,`select public.set_user_role('${b}','viewer')`);
  await assert.rejects(as('authenticated',admin,`select public.set_user_role('${admin}','viewer')`),/own role/);
});
test('revoke removes both metadata and HTML access',async()=>{
  await as('authenticated',admin,`delete from public.concept_grants where concept_id='${cid}' and user_id='${a}'`);
  for(const table of ['concepts','concept_documents'])assert.equal((await as('authenticated',a,`select * from public.${table}`))[0].rows.length,0);
});
test('failed HTML insertion rolls back metadata atomically',async()=>{
  const count=(await db.query('select count(*) n from public.concepts')).rows[0].n;
  await assert.rejects(as('authenticated',admin,`select public.add_concept('invalid','','pharma','Concept','')`),/check constraint/);
  assert.equal((await db.query('select count(*) n from public.concepts')).rows[0].n,count);
});
test('upload rejects wrong extension, empty and oversized file',()=>{
  for(const f of [{name:'x.js',size:1},{name:'x.html',size:0},{name:'x.htm',size:2097153}])assert.throws(()=>validateHtmlFile(f));
  assert.doesNotThrow(()=>validateHtmlFile({name:'x.HTML',size:100}));
});
test('viewer uses opaque sandbox and HTML is not a public static page',()=>{
  const html=readFileSync('index.html','utf8');
  assert.match(html,/sandbox="allow-scripts allow-forms"/);assert.doesNotMatch(html,/allow-same-origin|allow-top-navigation/);
  assert.equal(existsSync('clients/romaco/index.html'),false);
  if(existsSync('dist')){
    assert.equal(existsSync('dist/private'),false);assert.equal(existsSync('dist/clients'),false);
    for(const f of readdirSync('dist/assets'))assert.ok(!readFileSync(`dist/assets/${f}`,'utf8').includes('Metformin doesn\'t like to be pressed.'));
  }
});

test('profile email follows verified Auth email, without changing role',async()=>{
  await db.exec(`update auth.users set email='new@example.com' where id='${b}'`);
  const rows=(await as('authenticated',b,'select email,role from public.profiles'))[0].rows;
  assert.deepEqual(rows,[{email:'new@example.com',role:'viewer'}]);
});

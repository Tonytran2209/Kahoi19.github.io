import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Run the actual app with a minimal DOM and a controlled Supabase response.
const source = readFileSync(new URL('../src/app.js',import.meta.url),'utf8')
  .replace(/^import .*;\n/gm,'').replaceAll('import.meta.env','env');
function app() {
  const nodes = new Map(), listeners = {}, timers = [];
  let authCallback, requests = 0;
  let respond = () => Promise.resolve({data:{id:'admin',email:'admin@example.com',role:'admin'}});
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, {
      hidden:true, value:'', textContent:'', children:[], resets:0, open:false,
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; },
      reset() { this.resets++; this.value = ''; },
      removeAttribute(name) { delete this[name]; },
      setAttribute() {}, addEventListener() {}, querySelectorAll() { return []; }
    });
    return nodes.get(selector);
  };
  const client = {
    auth:{onAuthStateChange(callback) { authCallback = callback; }},
    from() {
      const query = {
        select() { return query; }, eq() { return query; },
        single() { requests++; return respond(); },
        order:async () => ({data:[]}),
        then(resolve,reject) { return Promise.resolve({data:[]}).then(resolve,reject); }
      };
      return query;
    }
  };
  const context = vm.createContext({
    env:{VITE_SUPABASE_URL:'https://example.com',VITE_SUPABASE_PUBLISHABLE_KEY:'test'},
    createClient:() => client, URL, location:{href:'https://example.com/'},
    document:{querySelector:node,createElement:tag => node(Symbol(tag)),hidden:false,
      documentElement:{classList:{toggle() {},add() {}}},
      body:{classList:{remove() {}}},
      addEventListener:(event,callback) => { listeners[event] = callback; }},
    window:{addEventListener() {}}, setTimeout:callback => timers.push(callback)
  });
  vm.runInContext(source,context);
  const settle = async () => { for(let i=0;i<30;i++) await Promise.resolve(); };
  return {
    node, context, requests:() => requests,
    respond(fn) { respond = fn; },
    async event(event,user='admin') {
      authCallback(event,user ? {user:{id:user,email:`${user}@example.com`}} : null);
      while(timers.length) timers.shift()();
      await settle();
    },
    async visible() { listeners.visibilitychange(); await settle(); }
  };
}

test('initial session uses loading status instead of flashing sign in',async()=>{
  const a = app();
  a.respond(() => new Promise(() => {}));
  await a.event('INITIAL_SESSION');
  assert.equal(a.node('#auth').hidden,true);
  assert.equal(a.node('#notice').textContent,'Checking your session…');
  await a.event('SIGNED_IN');
  assert.equal(a.requests(),1);
});

test('anonymous startup shows sign in and clears the loading status',async()=>{
  const a = app(); await a.event('INITIAL_SESSION',null);
  assert.equal(a.node('#auth').hidden,false);
  assert.equal(a.node('#notice').textContent,'');
});

test('failed initial profile request allows sign in to retry',async()=>{
  const a = app();
  a.respond(async () => ({error:new Error('Network unavailable')}));
  await a.event('INITIAL_SESSION');
  assert.equal(a.node('#auth').hidden,false);
  assert.equal(a.node('#notice').textContent,'Network unavailable');
  a.respond(async () => ({data:{id:'admin',role:'admin'}}));
  await a.event('SIGNED_IN');
  assert.equal(a.node('#auth').hidden,true);
  assert.equal(a.node('#library').hidden,false);
});

test('returning to tab preserves Admin form, viewer and cached previews',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  a.node('#admin').hidden = false; a.node('#library').hidden = true;
  a.node('#upload-form').value = 'unfinished upload';
  a.node('#concept-frame').srcdoc = 'running concept';
  vm.runInContext("previewCache.set('concept','cached')",a.context);
  const resets = a.node('#upload-form').resets, requests = a.requests();
  await a.visible();
  assert.equal(a.requests(),requests+1);
  assert.equal(a.node('#auth').hidden,true);
  assert.equal(a.node('#admin').hidden,false);
  assert.equal(a.node('#library').hidden,true);
  assert.equal(a.node('#upload-form').value,'unfinished upload');
  assert.equal(a.node('#upload-form').resets,resets);
  assert.equal(a.node('#concept-frame').srcdoc,'running concept');
  assert.equal(vm.runInContext("previewCache.get('concept')",a.context),'cached');
});

test('repeated sign in and token refresh preserve UI without refetching',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  const resets = a.node('#upload-form').resets, requests = a.requests();
  await a.event('SIGNED_IN'); await a.event('TOKEN_REFRESHED');
  assert.equal(a.requests(),requests);
  assert.equal(a.node('#upload-form').resets,resets);
  assert.equal(a.node('#auth').hidden,true);
});

test('concurrent tab checks share a request and network errors retain UI',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  let reject;
  a.respond(() => new Promise((resolve,fail) => { reject = fail; }));
  const requests = a.requests(), resets = a.node('#upload-form').resets;
  await a.visible(); await a.visible();
  assert.equal(a.requests(),requests+1);
  reject(new Error('Network unavailable')); await a.visible();
  assert.equal(a.node('#auth').hidden,true);
  assert.equal(a.node('#library').hidden,false);
  assert.equal(a.node('#upload-form').resets,resets);
  assert.equal(a.node('#notice').textContent,'Network unavailable');
});

test('role revocation clears privileged UI and concept content',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  a.node('#concept-frame').srcdoc = 'private content';
  a.node('#admin').hidden = false;
  a.respond(async () => ({data:{id:'admin',role:'viewer'}}));
  await a.visible();
  assert.equal(a.node('#admin').hidden,true);
  assert.equal(a.node('#admin-toggle').hidden,true);
  assert.equal(a.node('#concept-frame').srcdoc,undefined);
  assert.equal(a.node('#auth').hidden,true);
});

test('sign out clears UI and ignores an older background response',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  let resolve;
  a.respond(() => new Promise(done => { resolve = done; }));
  await a.visible(); await a.event('SIGNED_OUT',null);
  resolve({data:{id:'admin',role:'admin'}}); await a.visible();
  assert.equal(a.node('#auth').hidden,false);
  assert.equal(a.node('#account').hidden,true);
  assert.equal(a.node('#identity').textContent,'');
});

test('account changes and password recovery still enter the appropriate view',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  a.respond(async () => ({data:{id:'other',role:'viewer'}}));
  await a.event('SIGNED_IN','other');
  assert.equal(a.node('#identity').textContent,'other@example.com · viewer');
  await a.event('PASSWORD_RECOVERY','other');
  assert.equal(a.node('#recovery').hidden,false);
  assert.equal(a.node('#library').hidden,true);
});

test('shared concept is not reloaded on returning to its tab',async()=>{
  const a = app(); await a.event('INITIAL_SESSION');
  vm.runInContext("location.href='https://example.com/?share=example'",a.context);
  a.node('#concept-frame').srcdoc = 'running shared concept';
  const requests = a.requests(); await a.visible();
  assert.equal(a.requests(),requests);
  assert.equal(a.node('#concept-frame').srcdoc,'running shared concept');
});

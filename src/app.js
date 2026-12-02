import { createClient } from '@supabase/supabase-js';
import './style.css';
import { validateHtmlFile, prepareConcept } from './security.js';
const $ = s => document.querySelector(s);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const sectors = {pharma:'Pharma & Industrial',health:'Healthcare',edu:'Education & Publishing',corp:'Corporate L&D',ngo:'NGO'};
let client, session, profile, concepts = [], users = [], grants = [], active = 'all', generation = 0, recovery = false;
function notice(text = '') { $('#notice').textContent = text; }
function check(result) { if (result.error) throw result.error; return result.data; }
function clearView() { $('#concept-frame').removeAttribute('srcdoc'); $('#viewer-title').textContent = ''; }
function hidePrivate() {
  generation++; clearView(); concepts = []; users = []; grants = []; profile = null;
  ['library','admin','viewer','account','recovery'].forEach(id => $('#'+id).hidden = true);
  ['grid','chips','grants','users','grant-concept','grant-user'].forEach(id => $('#'+id).replaceChildren());
  $('#upload-form').reset(); $('#auth').hidden = false;
}
async function run(button, fn) {
  button.disabled = true; notice();
  try { await fn(); } catch (e) { notice(e.message || 'Không thể thực hiện. Vui lòng thử lại.'); }
  finally { button.disabled = false; }
}
function renderLibrary() {
  $('#grid').replaceChildren();
  const q = $('#search').value.trim().toLowerCase();
  const list = concepts.filter(c => (active === 'all' || c.sector === active) && `${c.title} ${c.description} ${sectors[c.sector]}`.toLowerCase().includes(q));
  $('#count').textContent = `${list.length} concept`;
  if (!list.length) $('#grid').append(el('p', 'Chưa có concept phù hợp hoặc bạn chưa được cấp quyền.'));
  for (const c of list) {
    const card = el('article', undefined, 'card concept-card');
    const art = el('div', c.title.slice(0,2).toUpperCase(), 'concept-art'); art.setAttribute('aria-hidden','true');
    const meta = el('div', undefined, 'meta'); meta.append(el('span',sectors[c.sector]),el('span',c.status));
    const link = el('a','Xem concept','button'); link.href = `/?concept=${encodeURIComponent(c.id)}`;
    link.addEventListener('click', e => { e.preventDefault(); history.pushState({},'',link.href); void route(); });
    card.append(art,meta,el('h3',c.title),el('p',c.description),link); $('#grid').append(card);
  }
}
function renderChips() {
  $('#chips').replaceChildren();
  for (const key of ['all',...new Set(concepts.map(c=>c.sector))]) {
    const b = el('button',key==='all'?'Tất cả':sectors[key],'chip'); b.setAttribute('aria-pressed',String(active===key));
    b.onclick=()=>{active=key;renderChips();renderLibrary();}; $('#chips').append(b);
  }
}
async function loadLibrary() {
  const version = generation;
  const data = check(await client.from('concepts').select('*').order('created_at',{ascending:false}));
  if (version !== generation) return;
  concepts = data; renderChips(); renderLibrary();
}
async function route() {
  if (!session || !profile || recovery) return;
  const id = new URL(location.href).searchParams.get('concept');
  clearView(); $('#viewer').hidden = true; $('#library').hidden = false; $('#admin').hidden = true;
  if (!id) return;
  $('#library').hidden = true; $('#viewer').hidden = false;
  const version = generation;
  try {
    const [meta, doc] = await Promise.all([
      client.from('concepts').select('title').eq('id',id).maybeSingle(),
      client.from('concept_documents').select('html').eq('concept_id',id).maybeSingle()
    ]);
    if (version !== generation || new URL(location.href).searchParams.get('concept') !== id) return;
    const c = check(meta), d = check(doc);
    if (!c || !d) throw new Error('Concept không tồn tại hoặc bạn chưa được cấp quyền.');
    $('#viewer-title').textContent = c.title; $('#concept-frame').srcdoc = prepareConcept(d.html);
  } catch(e) { if (version === generation) notice(e.message); }
}
async function enter(next) {
  hidePrivate(); session = next;
  if (!next) return;
  const version = generation;
  try {
    const p = check(await client.from('profiles').select('id,email,role').eq('id',next.user.id).single());
    if (version !== generation) return;
    profile = p; $('#auth').hidden = true; $('#account').hidden = false; $('#identity').textContent = `${next.user.email} · ${p.role}`;
    if (recovery) { $('#recovery').hidden = false; return; }
    $('#library').hidden = false; $('#admin-toggle').hidden = p.role !== 'admin';
    $('#library-caption').textContent = p.role === 'admin' ? 'Toàn bộ concept. Quản lý nội dung và quyền chia sẻ tại mục Quản trị.' : 'Chỉ các concept được quản trị viên chia sẻ với bạn.';
    await loadLibrary(); if (version === generation) await route();
  } catch (e) { if (version === generation) notice(e.message); }
}
async function loadAdmin() {
  if (profile?.role !== 'admin') return;
  const version = generation;
  const results = await Promise.all([client.from('profiles').select('*').order('email'),client.from('concept_grants').select('*')]);
  if (version !== generation) return;
  users = check(results[0]); grants = check(results[1]);
  const selected = $('#grant-concept').value;
  $('#grant-concept').replaceChildren(...concepts.map(c=>{const o=el('option',c.title);o.value=c.id;return o;}));
  if (concepts.some(c=>c.id===selected)) $('#grant-concept').value=selected;
  $('#grant-user').replaceChildren(...users.filter(u=>u.role!=='admin').map(u=>{const o=el('option',u.email);o.value=u.id;return o;}));
  renderGrants(); $('#users').replaceChildren();
  for (const u of users) {
    const row = el('div',undefined,'row'); row.append(el('span',`${u.email} · ${u.role}`));
    if (u.id !== profile.id) {
      const b=el('button',u.role==='admin'?'Chuyển thành người xem':'Cấp quyền admin','secondary');
      b.onclick=()=>run(b,async()=>{
        if (!confirm(`Đổi vai trò của ${u.email}? Admin có quyền xem và quản lý toàn bộ thư viện.`)) return;
        check(await client.rpc('set_user_role',{p_user_id:u.id,p_role:u.role==='admin'?'viewer':'admin'})); await loadAdmin(); notice('Đã cập nhật vai trò.');
      }); row.append(b);
    } else row.append(el('span','Tài khoản của bạn'));
    $('#users').append(row);
  }
}
function renderGrants() {
  const id=$('#grant-concept').value; $('#grants').replaceChildren();
  const list=grants.filter(g=>g.concept_id===id);
  if(!list.length) $('#grants').append(el('p','Chưa cấp quyền xem riêng cho tài khoản nào. Admin luôn có quyền xem.'));
  for (const g of list) {
    const row=el('div',undefined,'row');row.append(el('span',users.find(u=>u.id===g.user_id)?.email || g.user_id));
    const b=el('button','Thu hồi','secondary');b.onclick=()=>run(b,async()=>{
      check(await client.from('concept_grants').delete().eq('concept_id',id).eq('user_id',g.user_id)); await loadAdmin(); notice('Đã thu hồi quyền truy cập cho các lần tải tiếp theo.');
    });row.append(b);$('#grants').append(row);
  }
}
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  notice('Chưa cấu hình Supabase. Làm theo README để thiết lập tài khoản và phân quyền trước khi sử dụng.');
} else {
  client=createClient(url,key);
  $('#auth-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    check(await client.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value})); $('#password').value='';
  });};
  $('#signup').onclick=e=>run(e.target,async()=>{
    if (!$('#auth-form').reportValidity()) return;
    const data=check(await client.auth.signUp({email:$('#email').value.trim(),password:$('#password').value,options:{emailRedirectTo:location.origin}}));
    $('#password').value='';notice(data.session?'Tài khoản đã tạo. Hãy liên hệ admin để được cấp quyền concept.':'Hãy kiểm tra email xác nhận tài khoản, sau đó liên hệ admin để được cấp quyền.');
  });
  $('#forgot').onclick=e=>run(e.target,async()=>{
    if(!$('#email').reportValidity())return;
    check(await client.auth.resetPasswordForEmail($('#email').value.trim(),{redirectTo:location.origin+'/?recovery=1'}));notice('Nếu tài khoản tồn tại, email đặt lại mật khẩu sẽ được gửi.');
  });
  $('#password-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    check(await client.auth.updateUser({password:$('#new-password').value})); $('#new-password').value=''; recovery=false; history.replaceState({},'','/'); await enter(session);notice('Đã đổi mật khẩu.');
  });};
  $('#logout').onclick=e=>run(e.target,async()=>{
    check(await client.auth.signOut({scope:'local'})); session=null; recovery=false; history.replaceState({},'','/'); hidePrivate();
  });
  $('#search').oninput=renderLibrary;
  $('#back').onclick=()=>{history.pushState({},'','/');notice();void route();};
  $('#fullscreen').onclick=e=>run(e.target,async()=>{await $('#concept-frame').requestFullscreen();});
  $('#admin-toggle').onclick=e=>run(e.target,async()=>{await loadAdmin();$('#admin').hidden=false;$('#library').hidden=true;});
  $('#admin-close').onclick=()=>{$('#admin').hidden=true;$('#library').hidden=false;};
  $('#grant-concept').onchange=renderGrants;
  $('#grant-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    const concept_id=$('#grant-concept').value,user_id=$('#grant-user').value;
    if(!concept_id||!user_id)throw new Error('Cần có concept và tài khoản người xem.');
    if(grants.some(g=>g.concept_id===concept_id&&g.user_id===user_id)){notice('Tài khoản đã có quyền xem.');return;}
    check(await client.from('concept_grants').insert({concept_id,user_id}));await loadAdmin();notice('Đã cấp quyền xem. Có thể chia sẻ liên kết từ nút Xem concept.');
  });};
  $('#upload-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    const form=e.target,values=new FormData(form),file=values.get('file');validateHtmlFile(file);
    const html=await file.text();if(!html.trim())throw new Error('File HTML không có nội dung.');
    check(await client.rpc('add_concept',{p_title:values.get('title'),p_description:values.get('description'),p_sector:values.get('sector'),p_status:values.get('status'),p_html:html}));
    form.reset();await loadLibrary();await loadAdmin();notice('Đã thêm concept. Cấp quyền xem bên dưới để chia sẻ.');
  });};
  window.addEventListener('popstate',()=>{notice();void route();});
  recovery=new URL(location.href).searchParams.has('recovery');
  client.auth.onAuthStateChange((event,next)=>{
    if(event==='PASSWORD_RECOVERY')recovery=true;
    // Do not make awaited auth/database calls inside Supabase's auth callback.
    if(event==='SIGNED_OUT') {session=null;hidePrivate();}
    else if(event!=='TOKEN_REFRESHED')setTimeout(()=>void enter(next),0);
    else session=next;
  });
  // Revalidate after returning to the tab (revoked roles/grants are enforced by RLS on every request).
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session&&!recovery)void enter(session);});
}

import { createClient } from '@supabase/supabase-js';
import './style.css';
import { validateHtmlFile, prepareConcept } from './security.js';
const $ = s => document.querySelector(s);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const sectors = {pharma:'Pharma & Industrial',health:'Healthcare',edu:'Education & Publishing',corp:'Corporate L&D',ngo:'NGO'};
let client, session, profile, concepts = [], users = [], shares = [], active = 'all', generation = 0, recovery = false;
const previewCache = new Map();
let previewObserver, previewResizeObserver;
function notice(text = '') { $('#notice').textContent = text; }
function check(result) { if (result.error) throw result.error; return result.data; }
function clearView() { $('#concept-frame').removeAttribute('srcdoc'); $('#viewer-title').textContent = ''; }
function hidePrivate() {
  generation++; clearView(); previewCache.clear(); previewObserver?.disconnect(); previewResizeObserver?.disconnect(); concepts = []; users = []; shares = []; profile = null; $('#share-link').value = '';
  ['library','admin','viewer','account','recovery'].forEach(id => $('#'+id).hidden = true);
  ['grid','chips','users','share-concept'].forEach(id => $('#'+id).replaceChildren());
  $('#upload-form').reset(); $('#identity').textContent = ''; $('#share-state').textContent = ''; $('#share-link-wrap').hidden = true; $('#auth').hidden = false;
}
async function run(button, fn) {
  button.disabled = true; notice();
  try { await fn(); } catch (e) { notice(e.message || 'Something went wrong. Please try again.'); }
  finally { button.disabled = false; }
}
function renderLibrary() {
  previewObserver?.disconnect(); previewResizeObserver?.disconnect();
  $('#grid').replaceChildren();
  const q = $('#search').value.trim().toLowerCase();
  const list = concepts.filter(c => (active === 'all' || c.sector === active) && `${c.title} ${c.description} ${sectors[c.sector]}`.toLowerCase().includes(q));
  $('#count').textContent = `${list.length} concept${list.length === 1 ? '' : 's'}`;
  if (!list.length) $('#grid').append(el('p', 'No concepts match your search.'));
  for (const c of list) {
    const card = el('article', undefined, 'card concept-card');
    const art = el('div', 'Loading preview…', 'concept-art'); art.setAttribute('aria-hidden','true'); art.dataset.conceptId = c.id;
    const meta = el('div', undefined, 'meta'); meta.append(el('span',sectors[c.sector]),el('span',c.status));
    const link = el('a','View concept','button'); link.href = `/?concept=${encodeURIComponent(c.id)}`;
    link.addEventListener('click', e => { e.preventDefault(); history.pushState({},'',link.href); void route(); });
    card.append(art,meta,el('h3',c.title),el('p',c.description),link); $('#grid').append(card);
  }
  observePreviews();
}
async function loadPreview(art) {
  const version = generation, id = art.dataset.conceptId;
  try {
    let html = previewCache.get(id);
    if (!html) {
      const doc = check(await client.from('concept_documents').select('html').eq('concept_id',id).maybeSingle());
      if (!doc) throw new Error('Preview unavailable');
      html = prepareConcept(doc.html);
      if (version !== generation) return;
      previewCache.set(id,html);
    }
    if (version !== generation || !art.isConnected) return;
    const frame = el('iframe');
    frame.title = 'Concept thumbnail'; frame.tabIndex = -1;
    frame.setAttribute('sandbox',''); frame.setAttribute('inert','');
    frame.setAttribute('aria-hidden','true'); frame.referrerPolicy = 'no-referrer';
    frame.loading = 'lazy'; frame.srcdoc = html;
    art.style.setProperty('--preview-scale',String(art.clientWidth / 1280));
    art.replaceChildren(frame);
    previewResizeObserver?.observe(art);
  } catch {
    if (version === generation && art.isConnected) art.textContent = 'Preview unavailable';
  }
}
function observePreviews() {
  if ('ResizeObserver' in window) previewResizeObserver = new ResizeObserver(entries => {
    for (const entry of entries) entry.target.style.setProperty('--preview-scale',String(entry.contentRect.width / 1280));
  });
  const arts = [...$('#grid').querySelectorAll('.concept-art')];
  if ('IntersectionObserver' in window) {
    previewObserver = new IntersectionObserver(entries => {
      for (const entry of entries) if(entry.isIntersecting) { previewObserver.unobserve(entry.target); void loadPreview(entry.target); }
    },{rootMargin:'200px'});
    arts.forEach(art => previewObserver.observe(art));
  } else arts.forEach(art => void loadPreview(art));
}
function renderChips() {
  $('#chips').replaceChildren();
  for (const key of ['all',...new Set(concepts.map(c=>c.sector))]) {
    const b = el('button',key==='all'?'All':sectors[key],'chip'); b.setAttribute('aria-pressed',String(active===key));
    b.onclick=()=>{active=key;renderChips();renderLibrary();}; $('#chips').append(b);
  }
}
async function loadLibrary() {
  const version = generation;
  const data = check(await client.from('concepts').select('*').order('created_at',{ascending:false}));
  if (version !== generation) return;
  concepts = data; renderChips(); renderLibrary();
}
function shareToken() { return new URL(location.href).searchParams.get('share'); }
async function showSharedConcept(token) {
  const version = generation;
  document.documentElement.classList.add('shared-page');
  notice('Loading concept…');
  clearView();
  ['auth','library','admin','recovery','account'].forEach(id => $('#'+id).hidden = true);
  $('#viewer').hidden = false;
  $('#back').textContent = session ? 'Back to library' : 'Admin sign in';
  try {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) throw new Error('This share link is invalid or has been disabled.');
    const data = check(await client.rpc('get_shared_concept',{p_token:token}));
    if (version !== generation || shareToken() !== token) return;
    if (!data?.length) throw new Error('This share link is invalid or has been disabled.');
    notice(); document.title = data[0].title + ' | F.Learning Studio';
    $('#viewer-title').textContent = data[0].title;
    $('#concept-frame').srcdoc = prepareConcept(data[0].html);
  } catch(e) { if(version === generation && shareToken() === token) notice(e.message); }
}
async function route() {
  document.documentElement.classList.toggle('shared-page',Boolean(shareToken()));
  if (shareToken()) return showSharedConcept(shareToken());
  $('#back').textContent = 'Back to library';
  $('#admin-toggle').setAttribute('aria-pressed','false');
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
    if (!c || !d) throw new Error('This concept does not exist or your account does not have admin access.');
    $('#viewer-title').textContent = c.title; $('#concept-frame').srcdoc = prepareConcept(d.html);
  } catch(e) { if (version === generation) notice(e.message); }
}
async function enter(next) {
  document.documentElement.classList.toggle('shared-page',Boolean(shareToken()));
  if (!shareToken()) document.title = 'Concept Library | F.Learning Studio';
  hidePrivate(); session = next;
  if (shareToken() && !recovery) return showSharedConcept(shareToken());
  if (!next) return;
  const version = generation;
  try {
    const p = check(await client.from('profiles').select('id,email,role').eq('id',next.user.id).single());
    if (version !== generation) return;
    profile = p; $('#auth').hidden = true; $('#account').hidden = false; $('#identity').textContent = `${next.user.email} · ${p.role}`;
    if (recovery) { $('#recovery').hidden = false; return; }
    $('#library').hidden = false; $('#admin-toggle').hidden = p.role !== 'admin';
    $('#library-caption').textContent = p.role === 'admin' ? 'Your concept library. Manage content and shared links in the dashboard.' : 'The library is for admins. Open a shared link to view a concept.';
    await loadLibrary(); if (version === generation) await route();
  } catch (e) { if (version === generation) notice(e.message); }
}
async function loadAdmin() {
  if (profile?.role !== 'admin') return;
  const version = generation;
  const results = await Promise.all([client.from('profiles').select('*').order('email'),client.from('concept_shares').select('*')]);
  if (version !== generation) return;
  users = check(results[0]); shares = check(results[1]);
  const shareSelected = $('#share-concept').value;
  $('#share-concept').replaceChildren(...concepts.map(c=>{const o=el('option',c.title);o.value=c.id;return o;}));
  if (concepts.some(c=>c.id===shareSelected)) $('#share-concept').value=shareSelected;
  renderSharing();
  $('#users').replaceChildren();
  for (const u of users) {
    const row = el('div',undefined,'row'); row.append(el('span',`${u.email} · ${u.role}`));
    if (u.id !== profile.id) {
      const b=el('button',u.role==='admin'?'Make viewer':'Make admin','secondary');
      b.onclick=()=>run(b,async()=>{
        if (!confirm(`Change the role for ${u.email}? Admins can view and manage the entire library.`)) return;
        check(await client.rpc('set_user_role',{p_user_id:u.id,p_role:u.role==='admin'?'viewer':'admin'})); await loadAdmin(); notice('Role updated.');
      }); row.append(b);
    } else row.append(el('span','Your account'));
    $('#users').append(row);
  }
}
function renderSharing() {
  const id = $('#share-concept').value;
  const share = shares.find(s => s.concept_id === id);
  $('#share-state').textContent = share ? 'Sharing is on. Anyone with the link can view without signing in.' : 'Sharing is off. Only admins can view this concept.';
  $('#share-toggle').textContent = share ? 'Disable link sharing' : 'Enable link sharing';
  $('#share-toggle').disabled = !id;
  $('#share-link').value = share ? `${location.origin}/?share=${share.token}` : '';
  $('#share-link-wrap').hidden = !share;
}
const url=import.meta.env.VITE_SUPABASE_URL, key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  notice('Supabase is not configured. Follow the README to set up the application.');
} else {
  client=createClient(url,key);
  $('#auth-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    check(await client.auth.signInWithPassword({email:$('#email').value.trim(),password:$('#password').value})); $('#password').value='';
  });};
  $('#signup').onclick=e=>run(e.target,async()=>{
    if (!$('#auth-form').reportValidity()) return;
    const data=check(await client.auth.signUp({email:$('#email').value.trim(),password:$('#password').value,options:{emailRedirectTo:location.origin}}));
    $('#password').value='';notice(data.session?'Account created. Viewers only need a shared link, not an account.':'Check your email to confirm your account. To view a concept, open its shared link.');
  });
  $('#forgot').onclick=e=>run(e.target,async()=>{
    if(!$('#email').reportValidity())return;
    check(await client.auth.resetPasswordForEmail($('#email').value.trim(),{redirectTo:location.origin+'/?recovery=1'}));notice('If the account exists, a password reset email will be sent.');
  });
  $('#password-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    check(await client.auth.updateUser({password:$('#new-password').value})); $('#new-password').value=''; recovery=false; history.replaceState({},'','/'); await enter(session);notice('Password updated.');
  });};
  $('#logout').onclick=e=>run(e.target,async()=>{
    check(await client.auth.signOut({scope:'local'})); session=null; recovery=false; history.replaceState({},'','/'); hidePrivate();
  });
  $('#search').oninput=renderLibrary;
  $('#back').onclick=()=>{history.pushState({},'','/');notice();void enter(session);};
  $('#fullscreen').onclick=e=>run(e.target,async()=>{await $('#concept-frame').requestFullscreen();});
  $('#admin-toggle').onclick=e=>run(e.target,async()=>{await loadAdmin();history.replaceState({},'','/');clearView();$('#viewer').hidden=true;$('#admin').hidden=false;$('#library').hidden=true;$('#admin-toggle').setAttribute('aria-pressed','true');});
  $('#admin-close').onclick=()=>{$('#admin').hidden=true;$('#library').hidden=false;$('#admin-toggle').setAttribute('aria-pressed','false');};
  $('#share-concept').onchange=renderSharing;
  $('#share-toggle').onclick=e=>run(e.target,async()=>{
    const id=$('#share-concept').value, enabled=!shares.some(s=>s.concept_id===id);
    check(await client.rpc('set_concept_sharing',{p_concept_id:id,p_enabled:enabled}));
    await loadAdmin(); notice(enabled?'Sharing enabled. Copy the link below to share this concept.':'Sharing disabled. The old link will no longer work when reloaded.');
  });
  $('#share-copy').onclick=e=>run(e.target,async()=>{
    await navigator.clipboard.writeText($('#share-link').value);notice('Share link copied.');
  });
  $('#upload-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    const form=e.target,values=new FormData(form),file=values.get('file');validateHtmlFile(file);
    const html=await file.text();if(!html.trim())throw new Error('The HTML file is empty.');
    check(await client.rpc('add_concept',{p_title:values.get('title'),p_description:values.get('description'),p_sector:values.get('sector'),p_status:values.get('status'),p_html:html}));
    form.reset();await loadLibrary();await loadAdmin();notice('Concept added. Enable link sharing below to send it to your audience.');
  });};
  window.addEventListener('popstate',()=>{notice();void route();});
  recovery=new URL(location.href).searchParams.has('recovery');
  client.auth.onAuthStateChange((event,next)=>{
    if(event==='PASSWORD_RECOVERY')recovery=true;
    // Do not make awaited auth/database calls inside Supabase's auth callback.
    if(event==='SIGNED_OUT') {session=null;setTimeout(()=>void enter(null),0);}
    else if(event!=='TOKEN_REFRESHED')setTimeout(()=>void enter(next),0);
    else session=next;
  });
  // Revalidate after returning to the tab (admin roles are enforced by RLS on every request).
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!recovery&&(session||shareToken()))void enter(session);});
}

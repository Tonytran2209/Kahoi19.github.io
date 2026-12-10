import { createClient } from '@supabase/supabase-js';
import './style.css';
import { validateHtmlFile, prepareConcept } from './security.js';
const $ = s => document.querySelector(s);
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
const sectors = {pharma:'Pharma & Industrial',health:'Healthcare',edu:'Education & Publishing',corp:'Corporate L&D',ngo:'NGO'};
let client, session, profile, concepts = [], shares = [], active = 'all', generation = 0, recovery = false;
const previewCache = new Map();
let previewObserver, previewResizeObserver;
let sharingConcept = null, sharingBusy = false;
let profileRefresh = null, entering = false;
const shareButtons = new Map();
function notice(text = '') { $('#notice').textContent = text; }
function check(result) { if (result.error) throw result.error; return result.data; }
function clearView() { $('#concept-frame').removeAttribute('srcdoc'); $('#viewer-title').textContent = ''; }
function hidePrivate() {
  profileRefresh = null; entering = false;
  generation++; closeShareDialog(); sharingBusy = false; shareButtons.clear(); clearView(); previewCache.clear(); previewObserver?.disconnect(); previewResizeObserver?.disconnect(); concepts = []; shares = []; profile = null;
  ['library','admin','viewer','account','recovery'].forEach(id => $('#'+id).hidden = true);
  ['grid','chips'].forEach(id => $('#'+id).replaceChildren());
  $('#upload-form').reset(); $('#identity').textContent = ''; $('#auth').hidden = false;
}
async function run(button, fn) {
  button.disabled = true; notice();
  try { await fn(); } catch (e) { notice(e.message || 'Something went wrong. Please try again.'); }
  finally { button.disabled = false; }
}
function renderLibrary() {
  previewObserver?.disconnect(); previewResizeObserver?.disconnect();
  shareButtons.clear();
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
    const actions = el('div',undefined,'concept-actions'); actions.append(link);
    if (profile?.role === 'admin') actions.append(sharingButton(c));
    card.append(art,meta,el('h3',c.title),el('p',c.description),actions);
    $('#grid').append(card);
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
  const results = await Promise.all([
    client.from('concepts').select('*').order('created_at',{ascending:false}),
    client.from('concept_shares').select('*')
  ]);
  if (version !== generation) return;
  concepts = check(results[0]); shares = check(results[1]);
  renderChips(); renderLibrary();
}
function sharingButton(concept) {
  const button = el('button',undefined,'share-icon-button'); button.type = 'button';
  button.setAttribute('aria-label',`Share ${concept.title}`);
  button.setAttribute('aria-haspopup','dialog'); button.setAttribute('aria-controls','share-dialog');
  button.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="5" r="3"/><circle cx="18" cy="19" r="3"/></svg>';
  shareButtons.set(concept.id,button); updateSharingButton(concept.id);
  button.onclick = () => {
    sharingConcept = concept; paintShareDialog();
    $('#share-dialog').showModal(); document.body.classList.add('share-modal-open');
  };
  return button;
}
function updateSharingButton(id) {
  const button = shareButtons.get(id); if (!button) return;
  const enabled = shares.some(s=>s.concept_id===id);
  button.classList.toggle('is-shared',enabled);
  button.title = enabled ? 'Share settings · Link enabled' : 'Share settings · Private';
}
function closeShareDialog() {
  const dialog = $('#share-dialog'); if (dialog.open) dialog.close();
  sharingConcept = null; document.body.classList.remove('share-modal-open');
  $('#popup-share-link').value = '';
}
function paintShareDialog(message = '') {
  if (!sharingConcept) return;
  const share = shares.find(s=>s.concept_id===sharingConcept.id);
  $('#share-concept-title').textContent = sharingConcept.title;
  $('#share-enabled').checked = Boolean(share); $('#share-enabled').disabled = sharingBusy;
  $('#share-dialog-status').textContent = message || (share ? 'Anyone with the link can view without an account.' : 'Link sharing is off. Only admins can view this concept.');
  $('#popup-link-wrap').hidden = !share;
  $('#popup-share-link').value = share ? `${location.origin}/?share=${share.token}` : '';
  $('#popup-copy-link').disabled = sharingBusy || !share;
}
async function saveSharing() {
  if (!sharingConcept || sharingBusy) return;
  const id = sharingConcept.id, version = generation, enabled = $('#share-enabled').checked;
  sharingBusy = true; $('#share-enabled').disabled = true; $('#popup-copy-link').disabled = true;
  $('#share-dialog-status').textContent = 'Saving sharing settings…';
  let message = '';
  try {
    const token = check(await client.rpc('set_concept_sharing',{p_concept_id:id,p_enabled:enabled}));
    if (version !== generation) return;
    shares = shares.filter(s=>s.concept_id!==id);
    if (enabled) shares.push({concept_id:id,token});
    updateSharingButton(id);
    message = enabled ? 'Link sharing is on. Copy the link below.' : 'Link sharing is off. The old link no longer works when reloaded.';
  } catch(e) { message = e.message || 'Unable to save. Please try again.'; }
  finally {
    if (version === generation) {
      sharingBusy = false;
      paintShareDialog(sharingConcept?.id === id ? message : '');
    }
  }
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
  closeShareDialog();
  document.documentElement.classList.toggle('shared-page',Boolean(shareToken()));
  if (shareToken()) return showSharedConcept(shareToken());
  document.title = 'Concept Library | F.Learning Studio';
  $('#back').textContent = 'Back to library';
  $('#admin-toggle').setAttribute('aria-pressed','false');
  if (recovery) return;
  if (!session || !profile) return enter(session);
  $('#auth').hidden = true; $('#account').hidden = false;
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
  hidePrivate(); session = next; notice();
  if (shareToken() && !recovery) return showSharedConcept(shareToken());
  if (!next) return;
  $('#auth').hidden = true;
  notice('Checking your session…');
  entering = true;
  const version = generation;
  try {
    const p = check(await client.from('profiles').select('id,email,role').eq('id',next.user.id).single());
    if (version !== generation) return;
    notice();
    profile = p; $('#auth').hidden = true; $('#account').hidden = false; $('#identity').textContent = `${next.user.email} · ${p.role}`;
    if (recovery) { $('#recovery').hidden = false; return; }
    $('#library').hidden = false; $('#admin-toggle').hidden = p.role !== 'admin';
    $('#library-caption').textContent = p.role === 'admin' ? 'Browse your concepts and manage shared links on each card.' : 'The library is for admins. Open a shared link to view a concept.';
    await loadLibrary(); if (version === generation) await route();
  } catch (e) {
    if (version === generation) {
      if (!profile) $('#auth').hidden = false;
      notice(e.message);
    }
  } finally { if (version === generation) entering = false; }
}
async function refreshProfile() {
  if (!session || !profile || recovery || shareToken()) return;
  if (profileRefresh) return profileRefresh;
  const version = generation, user = session.user;
  const pending = (async () => {
    try {
      const p = check(await client.from('profiles').select('id,email,role').eq('id',user.id).single());
      if (version !== generation) return;
      if (p.role !== profile.role) { await enter(session); return; }
      profile = p;
      $('#identity').textContent = `${session.user.email} · ${p.role}`;
    } catch (e) { if (version === generation) notice(e.message); }
  })();
  profileRefresh = pending;
  try { await pending; } finally { if (profileRefresh === pending) profileRefresh = null; }
}
async function handleAuthChange(event, next) {
  const sameUser = next && session?.user.id === next.user.id;
  session = next;
  if (event === 'TOKEN_REFRESHED') return;
  if (event === 'SIGNED_OUT') recovery = false;
  if (event === 'PASSWORD_RECOVERY') recovery = true;
  else if (sameUser && (profile || entering || shareToken())) {
    if (event === 'USER_UPDATED') await refreshProfile();
    return;
  }
  await enter(next);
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
  $('#share-dialog-close').onclick=closeShareDialog;
  $('#share-dialog').addEventListener('close',()=>{
    sharingConcept=null; document.body.classList.remove('share-modal-open'); $('#popup-share-link').value='';
  });
  $('#share-dialog').addEventListener('click',e=>{
    if (e.target !== $('#share-dialog')) return;
    const r=e.target.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) closeShareDialog();
  });
  $('#share-enabled').onchange=saveSharing;
  $('#popup-copy-link').onclick=async()=>{
    const button=$('#popup-copy-link'); button.disabled=true;
    try { await navigator.clipboard.writeText($('#popup-share-link').value); $('#share-dialog-status').textContent='Share link copied.'; }
    catch { $('#share-dialog-status').textContent='Unable to copy. Select and copy the link manually.'; }
    finally { button.disabled=sharingBusy||!sharingConcept||!shares.some(s=>s.concept_id===sharingConcept.id); }
  };
  $('#search').oninput=renderLibrary;
  $('#back').onclick=()=>{history.pushState({},'','/');notice();void route();};
  $('#fullscreen').onclick=e=>run(e.target,async()=>{await $('#concept-frame').requestFullscreen();});
  $('#admin-toggle').onclick=e=>run(e.target,async()=>{history.replaceState({},'','/');clearView();$('#viewer').hidden=true;$('#admin').hidden=false;$('#library').hidden=true;$('#admin-toggle').setAttribute('aria-pressed','true');});
  $('#admin-close').onclick=()=>{$('#admin').hidden=true;$('#library').hidden=false;$('#admin-toggle').setAttribute('aria-pressed','false');};
  $('#upload-form').onsubmit=e=>{e.preventDefault();run(e.submitter,async()=>{
    const form=e.target,values=new FormData(form),file=values.get('file');validateHtmlFile(file);
    const html=await file.text();if(!html.trim())throw new Error('The HTML file is empty.');
    check(await client.rpc('add_concept',{p_title:values.get('title'),p_description:values.get('description'),p_sector:values.get('sector'),p_status:values.get('status'),p_html:html}));
    form.reset();await loadLibrary();notice('Concept imported. Return to the library to manage its share link.');
  });};
  window.addEventListener('popstate',()=>{notice();void route();});
  recovery=new URL(location.href).searchParams.has('recovery');
  if (!shareToken()) notice('Checking your session…');
  client.auth.onAuthStateChange((event,next)=>{
    // Do not make awaited auth/database calls inside Supabase's auth callback.
    setTimeout(()=>void handleAuthChange(event,next),0);
  });
  // Revalidate after returning to the tab (admin roles are enforced by RLS on every request).
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refreshProfile();});
}

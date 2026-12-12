import { FOODS } from './foods.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Math.round(n || 0).toLocaleString('en-US');
const pad = n => String(n).padStart(2, '0');
const ymd = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const today = () => ymd(new Date());
const MEALS = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- storage (on this phone) ----------
const KEY = 'platecounter.v2';
const blank = () => ({ days: {}, water: {}, checkins: [], recent: [], targets: { kcal: 2000, protein: 120 }, code: '' });
let S = blank();
try { S = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { status('Could not save on this phone. Storage may be full.', true); } };

let view = today();
let mode = 'plate';
let photo = null, photoUrl = null;
let draft = null; // {title, comment, servings, share, items:[{name, grams, per:{kcal,protein,carbs,fat}, sure, portions}]}

const sum = list => list.reduce((a, e) => ({ kcal: a.kcal + e.kcal, protein: a.protein + e.protein, carbs: a.carbs + e.carbs, fat: a.fat + e.fat }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
const mealNow = () => { const h = new Date().getHours(); return h < 10 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 18 ? 'Snack' : 'Dinner'; };
function status(t, err, busy) { $('st').className = 'status' + (err ? ' err' : ''); $('st').innerHTML = (busy ? '<span class="spin"></span>' : '') + esc(t); }

// ---------- navigation ----------
function route() {
  const v = ['today', 'add', 'progress'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'today';
  document.querySelectorAll('[data-view]').forEach(s => s.hidden = s.dataset.view !== v);
  document.body.dataset.v = v;
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === v ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (v !== 'add') stopScan();
  if (v === 'progress') renderProgress();
}
addEventListener('hashchange', route);
document.addEventListener('click', e => { const g = e.target.closest('[data-goto]'); if (g) location.hash = g.dataset.goto; });

// ---------- today ----------
function render() {
  const t0 = today();
  $('dlabel').textContent = view === t0 ? 'Today' : view === shift(t0, -1) ? 'Yesterday' : parseYmd(view).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  $('next').disabled = view >= t0;
  $('logH').textContent = view === t0 ? "Today's log" : $('dlabel').textContent + "'s log";
  const list = S.days[view] || [];
  const t = sum(list), T = S.targets;
  $('kcal').textContent = fmt(t.kcal);
  $('kof').textContent = 'of ' + fmt(T.kcal) + ' kcal';
  $('kbar').style.width = Math.min(100, t.kcal / T.kcal * 100) + '%';
  const left = T.kcal - t.kcal;
  $('kleft').textContent = left >= 0 ? fmt(left) + ' kcal left' : fmt(-left) + ' kcal over';
  $('pv').textContent = fmt(t.protein) + 'g'; $('pof').textContent = 'of ' + fmt(T.protein) + 'g';
  $('pbar').style.width = Math.min(100, t.protein / T.protein * 100) + '%';
  $('cv').textContent = fmt(t.carbs) + 'g'; $('cbar').style.width = Math.min(100, t.carbs / 250 * 100) + '%';
  $('fv').textContent = fmt(t.fat) + 'g'; $('fbar').style.width = Math.min(100, t.fat / 70 * 100) + '%';
  $('log').innerHTML = !list.length ? '<p class="empty">Nothing logged yet. Tap "Add food" to snap your first meal.</p>' : MEALS.map(m => {
    const es = list.map((e, i) => ({ e, i })).filter(x => x.e.meal === m);
    if (!es.length) return '';
    const s = sum(es.map(x => x.e));
    return '<div class="meal"><h3><span>' + m + '</span><span>' + fmt(s.kcal) + ' kcal</span></h3>' + es.map(({ e, i }) =>
      '<div class="entry"><div><div>' + esc(e.title) + '</div><div class="sub">' + fmt(e.kcal) + ' kcal · ' + fmt(e.protein) + 'g protein · ' + esc((e.items || []).map(x => x.name).join(', ')) + '</div></div>' +
      '<button class="x" data-del="' + i + '" aria-label="Delete ' + esc(e.title) + '">×</button></div>').join('') + '</div>';
  }).join('');
  const w = S.water[view] || 0;
  $('wtxt').textContent = w + ' of 10 glasses (' + (w * 0.25).toFixed(2).replace(/\.?0+$/, '') + ' L)';
}
$('prev').onclick = () => { view = shift(view, -1); render(); };
$('next').onclick = () => { view = shift(view, 1); render(); };
$('log').addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  const list = (S.days[view] || []).slice(); const [gone] = list.splice(+b.dataset.del, 1);
  S.days[view] = list; persist(); render();
  status('Deleted ' + gone.title + '.');
});
$('wPlus').onclick = () => { S.water[view] = (S.water[view] || 0) + 1; persist(); render(); };
$('wMinus').onclick = () => { S.water[view] = Math.max(0, (S.water[view] || 0) - 1); persist(); render(); };

// ---------- add: tabs ----------
document.querySelectorAll('[data-src]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-src]').forEach(x => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('[data-pane]').forEach(p => p.hidden = p.dataset.pane !== b.dataset.src);
  if (b.dataset.src !== 'barcode') stopScan();
  if (b.dataset.src === 'search') $('q').focus();
  status('');
});
const setMode = m => { mode = m; $('mPlate').setAttribute('aria-pressed', m === 'plate'); $('mRaw').setAttribute('aria-pressed', m === 'raw'); $('servWrap').hidden = m !== 'raw'; };
$('mPlate').onclick = () => setMode('plate');
$('mRaw').onclick = () => setMode('raw');

// ---------- photo ----------
async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const s = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally { URL.revokeObjectURL(url); }
}
$('file').onchange = async () => {
  const f = $('file').files[0]; if (!f) return;
  try { photo = await shrink(f); } catch (e) { status('That photo could not be opened. Try another one.', true); return; }
  $('camImg').src = photo; $('camImg').hidden = false; $('cam').classList.add('has');
  $('camT').textContent = 'Photo ready. Tap to change it';
  status('Photo added. Tap "Count calories".');
};

async function analyze(body) {
  const r = await fetch('/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-access-code': S.code || '' },
    body: JSON.stringify(body),
  });
  const out = await r.json().catch(() => ({ error: 'bad_reply' }));
  if (!r.ok) throw out;
  return out;
}
function errText(e) {
  const c = e && e.error;
  if (c === 'no_key') return 'The app has no Gemini key yet. Add GEMINI_API_KEY in Vercel settings, then redeploy.';
  if (c === 'bad_code') return 'Wrong access code. Check it under Progress, then Settings.';
  if (c === 'busy') return 'The free AI is busy or at its limit for now. Wait a minute and try again, or use Search.';
  if (e instanceof TypeError) return 'No internet connection. Try again when you are online, or use Search.';
  return 'Something went wrong reading that. Try again, or describe the meal in the box.';
}
const fromAI = it => {
  const g = Math.max(1, +it.grams || 100); const n = k => Math.max(0, +it[k] || 0) / g;
  return { name: String(it.name || 'Food').slice(0, 60), grams: Math.round(g), per: { kcal: n('kcal'), protein: n('protein'), carbs: n('carbs'), fat: n('fat') }, sure: it.sure || 'medium' };
};
$('est').onclick = async () => {
  const note = $('note').value.trim();
  if (!photo && !note) { status('Add a photo, or type what you are eating.', true); return; }
  $('est').disabled = true; status(photo ? 'Looking at your photo…' : 'Working it out…', false, true);
  try {
    const r = await analyze({ mode, note, image: photo ? photo.split(',')[1] : null });
    const items = (Array.isArray(r.items) ? r.items : []).map(fromAI);
    if (!items.length) { status(r.comment || 'I could not find food in that photo.', true); return; }
    const servings = mode === 'raw' && photo ? Math.max(1, +$('serv').value || 1) : 1;
    if (draft && draft.items.length && servings === 1 && draft.servings === 1) { draft.items.push(...items); }
    else draft = { title: String(r.title || 'Meal').slice(0, 60), comment: String(r.comment || ''), servings, share: 1, items };
    draft.comment = String(r.comment || '');
    showDraft(); status('');
    $('draft').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
  } catch (e) { status(errText(e), true); }
  finally { $('est').disabled = false; }
};

// ---------- search ----------
const fromFood = f => ({ name: f.name, grams: f.portions[0].grams, per: { kcal: f.kcal / 100, protein: f.protein / 100, carbs: f.carbs / 100, fat: f.fat / 100 }, sure: 'high', portions: f.portions, _lastPor: '0' });
function renderHits() {
  const q = $('q').value.trim().toLowerCase();
  const words = q.split(/\s+/).filter(Boolean);
  const hits = !words.length ? FOODS.slice(0, 12) : FOODS.filter(f => words.every(w => (f.name + ' ' + f.words).toLowerCase().includes(w)));
  $('hits').innerHTML = hits.slice(0, 30).map(f => {
    const p = f.portions[0];
    return '<button class="hit" data-food="' + esc(f.name) + '"><span><span class="nm">' + esc(f.name) + '</span><br><span class="sub">' + fmt(f.kcal * p.grams / 100) + ' kcal · ' + fmt(f.protein * p.grams / 100) + 'g protein per ' + esc(p.label) + '</span></span><span aria-hidden="true">+</span></button>';
  }).join('') + (q ? '<p class="note">Not here? Go to Photo and type it in the box, and the AI will work it out.</p>' : '');
}
$('q').oninput = renderHits;
$('hits').addEventListener('click', e => {
  const b = e.target.closest('[data-food]'); if (!b) return;
  const f = FOODS.find(x => x.name === b.dataset.food); if (!f) return;
  addItem(fromFood(f), f.name);
});
function addItem(item, label) {
  if (!draft) draft = { title: label, comment: '', servings: 1, share: 1, items: [], single: true };
  else if (draft.single && draft.items.length) { draft.title = 'Meal'; draft.single = false; }
  draft.items.push(item);
  showDraft();
  status('Added ' + item.name + '. Change the grams below if needed.');
}

// ---------- barcode (Open Food Facts) ----------
let scanner = null;
function loadScript(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
async function startScan() {
  try {
    if (!window.Html5Qrcode) await loadScript('https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js');
    scanner = new window.Html5Qrcode('reader');
    await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 260, height: 140 } }, code => { stopScan(); $('code').value = code; lookup(code); });
    $('scan').hidden = true; $('stopScan').hidden = false; status('Point at the barcode.');
  } catch (e) { scanner = null; status('Could not open the camera. Allow camera access, or type the number below.', true); }
}
function stopScan() {
  if (scanner) { const s = scanner; scanner = null; s.stop().then(() => s.clear()).catch(() => {}); }
  $('scan').hidden = false; $('stopScan').hidden = true;
}
$('scan').onclick = startScan;
$('stopScan').onclick = stopScan;
$('lookup').onclick = () => lookup($('code').value.trim());
async function lookup(code) {
  if (!/^\d{6,14}$/.test(code)) { status('A barcode is 8 to 13 digits.', true); return; }
  status('Looking up ' + code + '…', false, true);
  try {
    const r = await fetch('https://world.openfoodfacts.org/api/v2/product/' + code + '.json?fields=product_name,brands,nutriments,serving_quantity,serving_size');
    const j = await r.json();
    const p = j.product, n = p && p.nutriments;
    if (!p || !n || n['energy-kcal_100g'] == null) { status('That product isn\'t in Open Food Facts yet. Use Search or describe it in Photo.', true); return; }
    const name = [p.product_name, p.brands && p.brands.split(',')[0]].filter(Boolean).join(', ') || 'Packaged food';
    const sq = +p.serving_quantity || 0;
    const portions = [{ label: '100 g', grams: 100 }];
    if (sq > 0) portions.unshift({ label: '1 serving' + (p.serving_size ? ' (' + p.serving_size + ')' : ''), grams: Math.round(sq) });
    addItem({ name: name.slice(0, 60), grams: portions[0].grams, sure: 'high', portions, _lastPor: '0',
      per: { kcal: (+n['energy-kcal_100g'] || 0) / 100, protein: (+n.proteins_100g || 0) / 100, carbs: (+n.carbohydrates_100g || 0) / 100, fat: (+n.fat_100g || 0) / 100 } }, name);
  } catch (e) { status('Could not reach Open Food Facts. Check your internet.', true); }
}

// ---------- the plate being built ----------
const vals = it => ({ kcal: it.per.kcal * it.grams, protein: it.per.protein * it.grams, carbs: it.per.carbs * it.grams, fat: it.per.fat * it.grams });
function draftTotal() { const t = sum(draft.items.map(vals)); const f = draft.share / draft.servings; return { kcal: t.kcal * f, protein: t.protein * f, carbs: t.carbs * f, fat: t.fat * f }; }
function showDraft() {
  if (!draft || !draft.items.length) { $('draft').hidden = true; return; }
  $('draft').hidden = false;
  $('dtitle').textContent = draft.title;
  $('dcomment').textContent = draft.comment;
  $('items').innerHTML = draft.items.map((it, i) => '<div class="item" data-i="' + i + '"><div><div class="nm">' + esc(it.name) + '</div><div class="sub" data-sub></div></div>' +
    '<button class="x" data-rm aria-label="Remove ' + esc(it.name) + '">×</button>' +
    '<div class="qty"><button data-d="-1" aria-label="Less">−</button><input type="number" inputmode="numeric" min="0" value="' + it.grams + '" aria-label="Grams of ' + esc(it.name) + '"><span>g</span><button data-d="1" aria-label="More">+</button></div>' +
    (it.portions ? '<div class="chips">' + it.portions.map((p, k) => '<button data-por="' + k + '">' + esc(p.label) + '</button>').join('') + '</div>' : '') + '</div>').join('');
  $('shareRow').hidden = draft.servings <= 1;
  $('share').value = draft.share; $('shareOf').textContent = 'of ' + draft.servings + ' plates';
  updDraft();
}
function updDraft() {
  document.querySelectorAll('#items .item').forEach(el => {
    const it = draft.items[+el.dataset.i]; const v = vals(it);
    el.querySelector('[data-sub]').textContent = fmt(v.kcal) + ' kcal · P ' + fmt(v.protein) + ' · C ' + fmt(v.carbs) + ' · F ' + fmt(v.fat) + (it.sure === 'low' ? ' · rough guess, check grams' : '');
  });
  const t = draftTotal();
  $('dtot').textContent = fmt(t.kcal) + ' kcal';
  $('dmac').innerHTML = '<span class="dot" style="background:var(--p)"></span>Protein ' + fmt(t.protein) + 'g &nbsp; <span class="dot" style="background:var(--c)"></span>Carbs ' + fmt(t.carbs) + 'g &nbsp; <span class="dot" style="background:var(--f)"></span>Fat ' + fmt(t.fat) + 'g' + (draft.servings > 1 ? ' (your share)' : '');
}
$('items').addEventListener('click', e => {
  const row = e.target.closest('.item'); if (!row) return;
  const i = +row.dataset.i, it = draft.items[i];
  if (e.target.closest('[data-rm]')) { draft.items.splice(i, 1); showDraft(); return; }
  const por = e.target.closest('[data-por]');
  const b = e.target.closest('[data-d]');
  if (por) {
    const g = it.portions[+por.dataset.por].grams;
    // tapping a portion again adds another one: 1 egg, 2 eggs, 3 eggs
    it.grams = it._lastPor === por.dataset.por ? it.grams + g : g; it._lastPor = por.dataset.por;
  } else if (b) {
    const step = it.grams >= 100 ? 25 : it.grams >= 20 ? 10 : 5;
    it.grams = Math.max(0, it.grams + step * (+b.dataset.d)); it._lastPor = null;
  } else return;
  row.querySelector('input').value = it.grams; updDraft();
});
$('items').addEventListener('input', e => {
  if (e.target.tagName !== 'INPUT') return;
  const it = draft.items[+e.target.closest('.item').dataset.i]; it.grams = Math.max(0, +e.target.value || 0); it._lastPor = null; updDraft();
});
$('share').oninput = () => { draft.share = Math.max(0, +$('share').value || 0); updDraft(); };
$('sMinus').onclick = () => { draft.share = Math.max(0.25, draft.share - 0.25); $('share').value = draft.share; updDraft(); };
$('sPlus').onclick = () => { draft.share = Math.min(draft.servings, draft.share + 0.25); $('share').value = draft.share; updDraft(); };
$('addBtn').onclick = async () => {
  const t = $('addTxt').value.trim(); if (!t) return;
  const local = FOODS.find(f => (f.name + ' ' + f.words).toLowerCase().includes(t.toLowerCase()));
  if (local && t.split(/\s+/).length === 1) { addItem(fromFood(local), local.name); $('addTxt').value = ''; return; }
  $('addBtn').disabled = true; $('addBtn').textContent = '…';
  try {
    const r = await analyze({ mode: 'text', note: t });
    (r.items || []).map(fromAI).forEach(it => draft.items.push(it));
    $('addTxt').value = ''; showDraft();
  } catch (e) { status(errText(e), true); }
  finally { $('addBtn').disabled = false; $('addBtn').textContent = 'Add'; }
};
$('addTxt').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('addBtn').click(); } });
function resetAdd() {
  draft = null; photo = null; $('file').value = ''; $('note').value = '';
  $('camImg').hidden = true; $('cam').classList.remove('has'); $('camT').textContent = 'Take or choose a photo';
  $('draft').hidden = true; setMode('plate');
}
$('discard').onclick = () => { resetAdd(); status(''); };
$('save').onclick = () => {
  if (!draft || !draft.items.length) return;
  const t = draftTotal(), f = draft.share / draft.servings;
  const items = draft.items.map(it => ({ name: it.name, grams: Math.round(it.grams * f), per: it.per, ...(it.portions ? { portions: it.portions } : {}) }));
  const entry = { id: Date.now().toString(36), at: Date.now(), meal: $('meal').value, title: draft.title,
    kcal: Math.round(t.kcal), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat), items };
  const d = today();
  (S.days[d] = S.days[d] || []).push(entry);
  S.recent = [{ title: entry.title, items }, ...S.recent.filter(r => r.title !== entry.title)].slice(0, 10);
  persist();
  view = d; resetAdd(); render(); renderRecent();
  status('Saved ' + entry.title + ': ' + fmt(entry.kcal) + ' kcal, ' + fmt(entry.protein) + 'g protein.');
  location.hash = 'today';
};
function renderRecent() {
  $('recentWrap').hidden = !S.recent.length;
  $('recent').innerHTML = S.recent.map((r, i) => {
    const k = r.items.reduce((a, it) => a + it.per.kcal * it.grams, 0);
    return '<button class="hit" data-rec="' + i + '"><span><span class="nm">' + esc(r.title) + '</span><br><span class="sub">' + fmt(k) + ' kcal · ' + esc(r.items.map(x => x.name).join(', ')) + '</span></span><span aria-hidden="true">+</span></button>';
  }).join('');
}
$('recent').addEventListener('click', e => {
  const b = e.target.closest('[data-rec]'); if (!b) return;
  const r = S.recent[+b.dataset.rec];
  draft = { title: r.title, comment: 'Same as last time. Change the grams if your portion is different.', servings: 1, share: 1, items: r.items.map(it => ({ ...it, per: { ...it.per } })) };
  showDraft(); $('draft').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
});

// ---------- progress ----------
function renderProgress() {
  const t0 = today(), T = S.targets;
  const ds = [...Array(7)].map((_, i) => shift(t0, i - 6));
  const v = ds.map(d => sum(S.days[d] || []));
  const max = Math.max(T.kcal * 1.25, ...v.map(x => x.kcal));
  const H = 190 - 44;
  $('week').innerHTML = '<div class="line" style="bottom:' + (22 + T.kcal / max * H) + 'px"><span>' + fmt(T.kcal) + ' kcal</span></div>' + ds.map((d, i) =>
    '<div class="col' + (d === t0 ? ' today' : '') + '"><span>' + (v[i].kcal ? fmt(v[i].kcal) : '') + '</span><i style="height:' + (v[i].kcal / max * H) + 'px"></i><span>' + parseYmd(d).toLocaleDateString('en-GB', { weekday: 'short' }) + '</span></div>').join('');
  const logged = v.filter(x => x.kcal);
  $('wnote').textContent = logged.length
    ? 'Average on the ' + logged.length + ' day' + (logged.length > 1 ? 's' : '') + ' you logged: ' + fmt(logged.reduce((a, x) => a + x.kcal, 0) / logged.length) + ' kcal and ' + fmt(logged.reduce((a, x) => a + x.protein, 0) / logged.length) + 'g protein. Protein target hit on ' + logged.filter(x => x.protein >= T.protein * 0.95).length + ' of them.'
    : 'Bars fill in as you log meals.';
  const cs = S.checkins.slice().sort((a, b) => b.date.localeCompare(a.date));
  $('checkins').innerHTML = cs.length ? cs.map((c, i) => {
    const prev = cs[i + 1];
    const dw = prev && c.waist && prev.waist ? c.waist - prev.waist : null;
    return '<div class="entry"><div><b>' + parseYmd(c.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</b> · ' + (c.weight ? c.weight + ' kg' : '') + (c.weight && c.waist ? ' · ' : '') + (c.waist ? c.waist + ' cm waist' : '') +
      (dw != null ? ' <span class="sub">(' + (dw > 0 ? '+' : '') + dw.toFixed(1) + ' cm)</span>' : '') + '</div><button class="x" data-ci="' + esc(c.date) + '" aria-label="Delete check-in">×</button></div>';
  }).join('') : '<p class="empty">No check-ins yet.</p>';
  $('tK').value = T.kcal; $('tP').value = T.protein; $('acc').value = S.code || '';
}
$('ciSave').onclick = () => {
  const w = +$('wt').value || null, ws = +$('ws').value || null;
  if (!w && !ws) return;
  const d = today();
  S.checkins = [...S.checkins.filter(c => c.date !== d), { date: d, weight: w, waist: ws }];
  persist(); $('wt').value = ''; $('ws').value = ''; renderProgress();
};
$('checkins').addEventListener('click', e => { const b = e.target.closest('[data-ci]'); if (!b) return; S.checkins = S.checkins.filter(c => c.date !== b.dataset.ci); persist(); renderProgress(); });
$('tSave').onclick = () => {
  const k = +$('tK').value, p = +$('tP').value;
  if (!(k > 800 && k < 6000 && p > 20 && p < 400)) { $('tSt').textContent = 'Check the numbers.'; return; }
  S.targets = { kcal: k, protein: p }; S.code = $('acc').value.trim(); persist(); render(); renderProgress();
  $('tSt').textContent = 'Saved.';
};
$('exp').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' }));
  a.download = 'plate-counter-backup-' + today() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('imp').onchange = async () => {
  const f = $('imp').files[0]; if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || typeof d.days !== 'object') throw 0;
    S = Object.assign(blank(), d); persist(); render(); renderRecent(); renderProgress();
    $('tSt').textContent = 'Backup restored.';
  } catch (e) { $('tSt').textContent = 'That file is not a Plate counter backup.'; }
  $('imp').value = '';
};

$('editT').onclick = () => { location.hash = 'progress'; setTimeout(() => { $('tK').scrollIntoView({ block: 'center' }); $('tK').focus(); }, 50); };

// ---------- start ----------
$('meal').value = mealNow();
render(); renderHits(); renderRecent(); route();
// keep "today" correct if the app stays open past midnight
let lastDay = today();
setInterval(() => { if (today() !== lastDay) { if (view === lastDay) view = today(); lastDay = today(); render(); } }, 60000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

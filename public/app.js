'use strict';
const $ = s => document.querySelector(s);
let ALL = [];
let compare = []; // slugs
const CMP_MAX = 4;

const FIELDS = [
  ['typeLabel', 'Type', 'text'],
  ['itemType', 'Class', 'text'],
  ['slot', 'Slot', 'text'],
  ['grade', 'Grade', 'num'],
  ['gradeLabel', 'Grade (letter)', 'text'],
  ['size', 'Size', 'num'],
  ['damageReduction', 'Dmg Reduction %', 'num'],
  ['dps', 'DPS', 'num'],
  ['damagePerShot', 'Damage/Shot', 'num'],
  ['fireRate', 'Fire Rate (rpm)', 'num'],
  ['projectileSpeed', 'Proj Speed (m/s)', 'num'],
  ['range', 'Range (m)', 'num'],
  ['maxAmmo', 'Max Ammo', 'num'],
  ['shieldHealth', 'Shield HP', 'num'],
  ['shieldRegen', 'Shield Regen', 'num'],
  ['coolingRate', 'Cooling Rate', 'num'],
  ['powerDraw', 'Power Draw', 'num'],
  ['durability', 'Durability', 'num'],
  ['temperatureRating', 'Temp Rating', 'text'],
  ['radiationProtection', 'Rad Protection', 'num'],
  ['radiationScrubRate', 'Rad Scrub Rate', 'num'],
  ['volume', 'Volume (m³)', 'num'],
  ['storage', 'Storage (µSCU)', 'num'],
  ['capacity', 'Inv Capacity', 'num'],
  ['scmSpeed', 'SCM Speed (m/s)', 'num'],
  ['maxSpeed', 'Max Speed (m/s)', 'num'],
  ['crew', 'Crew', 'num'],
  ['cargo', 'Cargo (SCU)', 'num'],
  ['beds', 'Beds', 'num'],
  ['length', 'Length (m)', 'num'],
  ['beam', 'Beam (m)', 'num'],
  ['height', 'Height (m)', 'num'],
  ['mass', 'Mass (kg)', 'num'],
  ['hydrogenFuel', 'H2 Fuel', 'num'],
  ['priceAuec', 'Price (auec)', 'num'],
  ['pledgePrice', 'Pledge (USD)', 'num'],
  ['productionStatus', 'Status', 'text'],
  ['itemClass', 'Class Grade', 'text'],
  ['manufacturer', 'Manufacturer', 'text'],
];

function fmt(v) {
  if (v === null || v === undefined || v === '') return '—';
  if (v === true) return '✓ Yes';
  if (v === false) return '—';
  if (typeof v === 'number') return v.toLocaleString(undefined, { maximumFractionDigits: 3 });
  return v;
}

async function load() {
  $('#status').textContent = 'loading dataset…';
  let d;
  try {
    const r = await fetch('/api/items?limit=1000&active=1&sort=name');
    if (!r.ok) throw new Error('api ' + r.status);
    d = await r.json();
  } catch (e) {
    // Static-host fallback: no API server — read the prebuilt data file directly.
    const r = await fetch('data/items.json');
    d = { total: (await r.json()).filter(i => !i.retired).length, raw: true, items: null };
    const all = await (await fetch('data/items.json')).json();
    ALL = all.filter(i => !i.retired);
    $('#status').textContent = `${ALL.length} items in dataset (static mode — showing all)`;
    buildSlotFilter(); buildClassFilter(); render();
    return;
  }
  ALL = d.items;
  $('#status').textContent = `${d.total} items in dataset (showing first 1000 — refine filters or search)`;
  buildSlotFilter();
  buildClassFilter();
  render();
}

function buildSlotFilter() {
  const slots = [...new Set(ALL.map(i => i.slot).filter(Boolean))].sort();
  const sel = $('#slotFilter');
  for (const s of slots) {
    const o = document.createElement('option');
    o.value = s; o.textContent = s;
    sel.appendChild(o);
  }
}

function buildClassFilter() {
  const sel = $('#classFilter');
  if (!sel) return;
  const classes = [...new Set(ALL.map(i => i.itemType).filter(Boolean))].sort();
  for (const c of classes) {
    const o = document.createElement('option');
    o.value = c; o.textContent = c;
    sel.appendChild(o);
  }
}

function filtered() {
  const q = $('#q').value.toLowerCase().trim();
  const t = $('#typeFilter').value;
  const slot = $('#slotFilter').value;
  const cls = $('#classFilter') ? $('#classFilter').value : '';
  const hideRetired = $('#activeOnly') && $('#activeOnly').checked;
  const availOnly = $('#availOnly') && $('#availOnly').checked;
  const sort = $('#sortSel').value;
  let items = ALL;
  if (t === 'craftable') items = items.filter(i => i.craftable);
  else if (t) items = items.filter(i => i.type === t);
  if (slot) items = items.filter(i => i.slot === slot);
  if (cls) items = items.filter(i => i.itemType === cls);
  if (hideRetired) items = items.filter(i => !i.retired);
  if (availOnly) items = items.filter(i => (i.shops || []).length > 0 || i.priceAuec != null);
  if (q) items = items.filter(i =>
    (i.name || '').toLowerCase().includes(q) ||
    (i.manufacturer || '').toLowerCase().includes(q) ||
    (i.subType || '').toLowerCase().includes(q));
  if (sort === 'dr') items = [...items].sort((a, b) => ((b.damageReduction || b.dps || 0)) - ((a.damageReduction || a.dps || 0)));
  else if (sort === 'weight') items = [...items].sort((a, b) => (a.volume || 0) - (b.volume || 0));
  else if (sort === 'price') items = [...items].sort((a, b) => {
    const pa = a.priceAuec != null ? a.priceAuec : Math.min(...((a.shops || [{ price: Infinity }]).map(s => s.price ?? Infinity)));
    const pb = b.priceAuec != null ? b.priceAuec : Math.min(...((b.shops || [{ price: Infinity }]).map(s => s.price ?? Infinity)));
    return pa - pb;
  });
  else items = [...items].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  return items;
}

function render() {
  const items = filtered().slice(0, 300);
  const g = $('#results');
  g.innerHTML = '';
  for (const i of items) {
    const c = document.createElement('div');
    c.className = 'card' + (compare.includes(i.slug) ? ' sel' : '');
    const stats = [];
    if (i.bpMaterials) stats.push(`<b>${i.bpMaterials.length}</b> BP materials`);
    if (i.bpCraftTime) stats.push(`<b>${Math.round(i.bpCraftTime/60)}</b> min craft`);
    if (i.damageReduction !== undefined) stats.push(`<b>${i.damageReduction}%</b> DR`);
    if (i.dps !== undefined) stats.push(`<b>${i.dps.toLocaleString()}</b> DPS`);
    if (i.shieldHealth !== undefined) stats.push(`<b>${i.shieldHealth.toLocaleString()}</b> shield`);
    if (i.temperatureRating) stats.push(`<b>${i.temperatureRating}</b>`);
    if (i.cargo !== undefined) stats.push(`<b>${i.cargo}</b> SCU`);
    if (i.crew !== undefined) stats.push(`crew <b>${i.crew}</b>`);
    if (i.maxSpeed !== undefined) stats.push(`<b>${i.maxSpeed}</b> m/s`);
    if (i.slot) stats.push(i.slot);
    c.innerHTML = `<h3>${esc(i.name)}</h3><div class="mfg">${esc(i.manufacturer || '—')}</div>
      <div class="tags"><span class="pill">${esc(i.itemType || '')}</span>${i.craftable ? '<span class="pill bp">BP</span>' : ''}${i.retired ? '<span class="pill hot">retired</span>' : ''}</div>
      <div class="statline">${stats.join(' · ')}</div>`;
    c.onclick = (e) => { e.stopPropagation(); openDetail(i.slug); };
    g.appendChild(c);
  }
  $('#cmpCount').textContent = compare.length;
}

function esc(s) { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; }

let dpSlug = null;
async function openDetail(slug) {
  dpSlug = slug;
  let i = ALL.find(x => x.slug === slug);
  if (!i && typeof API_ITEM !== 'undefined') { /* noop */ }
  try {
    const r = await fetch('/api/item/' + slug);
    if (r.ok) i = await r.json();
  } catch (e) { /* static mode: already have it from ALL */ }
  if (!i) return;
  $('#dpName').textContent = i.name || '';
  const F = [...FIELDS, ['craftTime', 'Craft Time', 'num'], ['slotCount', 'Refinery Slots', 'num'], ['materials', 'Materials', 'list'], ['alignments', 'Faction', 'text']];
  if (i.bpMaterials) F.push(['bpMaterials', 'BP Materials', 'list']);
  if (i.bpCraftTime) F.push(['bpCraftTime', 'BP Craft Time', 'num']);
  const stats = F.filter(([k]) => i[k] !== undefined && i[k] !== null)
    .map(([k, label]) => `<div class="dpStat"><div class="k">${label}</div><div class="v">${fmt(k === 'materials' ? (i.materials || []).join(', ') : (k === 'craftTime' ? Math.round(i[k] / 60) + ' min' : i[k]))}</div></div>`).join('');
  const shops = (i.shops || []).map(s =>
    `<div class="dpShop"><div><div class="loc">${esc(s.shop || '—')}</div><div class="sub">${esc([s.location, s.planet].filter(Boolean).join(' · ') || 'location unknown')}</div></div><div class="price">${s.price != null ? '₡ ' + s.price.toLocaleString() : ''}</div></div>`
  ).join('');
  $('#dpBody').innerHTML = `
    ${i.desc ? `<div class="dpDesc">${esc(i.desc)}</div>` : ''}
    <div class="dpSec"><h4>Stats</h4><div class="dpStats">${stats}</div></div>
    ${(i.bpSources || []).length ? `<div class="dpSec"><h4>Blueprint — Acquire via (${i.bpSources.length})</h4>${(i.bpSources || []).map(s =>
      `<div class="dpShop"><div><div class="loc">${esc(s.mission || s.org || s.kind || '—')}</div><div class="sub">${esc([s.org, s.kind, s.standing ? 'standing: ' + s.standing : null, (s.systems || []).join(', ')].filter(Boolean).join(' · '))}</div></div>${s.alignment ? `<div class="price">${esc(s.alignment)}</div>` : ''}</div>`).join('')}</div>` : ''}
    ${shops ? `<div class="dpSec"><h4>Sold at (${(i.shops||[]).length})</h4>${shops}</div>` : '<div class="dpSec"><h4>Availability</h4><p style="color:var(--dim);font-size:13px">No vendor listings recorded.</p></div>'}
    <div class="dpActions"><button id="dpCompare" class="${compare.includes(slug) ? 'on' : ''}">${compare.includes(slug) ? '✓ In Compare' : 'Add to Compare'}</button></div>`;
  document.getElementById('dpCompare').onclick = async () => { await toggleCompare(slug); openDetail(slug); };
  $('#detailPanel').classList.add('open');
  $('#dpOverlay').classList.add('show');
}
function closeDetail() {
  dpSlug = null;
  $('#detailPanel').classList.remove('open');
  $('#dpOverlay').classList.remove('show');
}
$('#dpClose').onclick = closeDetail;
$('#dpOverlay').onclick = closeDetail;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDetail(); });

async function toggleCompare(slug) {
  const idx = compare.indexOf(slug);
  if (idx >= 0) compare.splice(idx, 1);
  else {
    if (compare.length >= CMP_MAX) return flash(`Max ${CMP_MAX} items`);
    compare.push(slug);
  }
  render();
  renderCompare();
}

function flash(msg) { $('#status').textContent = msg; }

async function renderCompare() {
  if (!compare.length) { $('#cmpTable').innerHTML = '<p style="color:var(--dim)">Select up to 4 items from the Finder to compare.</p>'; return; }
  const items = compare.map(s => ALL.find(x => x.slug === s)).filter(Boolean);
  const rows = [];
  let head = '<tr><th>Item</th>' + items.map(i => `<th>${esc(i.name)}<br><button class="rm" data-slug="${i.slug}">remove</button></th>`).join('') + '</tr>';
  for (const [key, label, kind] of FIELDS.concat([['craftTime', 'Craft Time (min)', 'num'], ['slotCount', 'Refinery Slots', 'num'], ['materials', 'Materials', 'list']])) {
    const vals = items.map(i => key === 'materials' ? ((i.materials || []).join(', ') || undefined) : (key === 'craftTime' && i[key] != null ? Math.round(i[key]/60) : i[key]));
    const nums = vals.filter(v => typeof v === 'number');
    const best = nums.length ? (key === 'volume' ? Math.min(...nums) : Math.max(...nums)) : null;
    let tds = items.map(i => {
      const v = i[key];
      let cls = '';
      if (typeof v === 'number' && best !== null && nums.length > 1) {
        if (v === best) cls = 'good';
        else if (key === 'volume' ? v > best : v < best) cls = 'bad';
      }
      return `<td class="${cls}">${fmt(v)}</td>`;
    }).join('');
    rows.push(`<tr><td class="itemName">${label}</td>${tds}</tr>`);
  }
  $('#cmpTable').innerHTML = `<table>${head}${rows.join('')}</table>`;
  document.querySelectorAll('button.rm').forEach(b => b.onclick = () => toggleCompare(b.dataset.slug));
}

document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
  document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
  t.classList.add('active');
  $('#finder').hidden = t.dataset.tab !== 'finder';
  $('#compare').hidden = t.dataset.tab !== 'compare';
  if (t.dataset.tab === 'compare') renderCompare();
});
['q', 'typeFilter', 'slotFilter', 'classFilter', 'sortSel', 'activeOnly', 'availOnly'].forEach(id => $('#' + id).addEventListener('input', render));

load();
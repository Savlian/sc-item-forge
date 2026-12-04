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
  $('#commodities').hidden = t.dataset.tab !== 'commodities';
  if (t.dataset.tab === 'compare') renderCompare();
  if (t.dataset.tab === 'commodities') loadCommodities();
});
['q', 'typeFilter', 'slotFilter', 'classFilter', 'sortSel', 'activeOnly', 'availOnly'].forEach(id => $('#' + id).addEventListener('input', render));

// ---------- Commodities tab ----------
let COMMODITIES = [];
let commLoaded = false;

const COMM_TYPE_LABELS = {
  metal: 'Metal', mineral: 'Mineral', gas: 'Gas', 'consumer_goods': 'Consumer Goods',
  contraband: 'Contraband', 'natural_metal': 'Natural Metal', agricultural: 'Agricultural',
  chemicals: 'Chemicals', scrap: 'Scrap', waste: 'Waste', medical: 'Medical', illegal: 'Illegal',
};

async function loadCommodities() {
  if (commLoaded) return;
  commLoaded = true;
  $('#commResults').innerHTML = '';
  $('#status').textContent = 'loading commodities…';
  let d;
  try {
    const r = await fetch('/api/commodities?limit=2000&active=1&sort=name');
    if (!r.ok) throw new Error('api ' + r.status);
    d = await r.json();
    COMMODITIES = d.items;
  } catch (e) {
    try {
      const all = await (await fetch('data/commodities.json')).json();
      COMMODITIES = all.filter(i => !i.retired);
    } catch (e2) { COMMODITIES = []; }
  }
  const sel = $('#commType');
  const types = [...new Set(COMMODITIES.map(i => i.itemType).filter(Boolean))].sort();
  for (const t of types) {
    const o = document.createElement('option');
    o.value = t; o.textContent = COMM_TYPE_LABELS[t] || t;
    sel.appendChild(o);
  }
  $('#status').textContent = `${COMMODITIES.length} commodities in dataset`;
  renderCommodities();
}

function commFiltered() {
  const q = $('#cq').value.toLowerCase().trim();
  const t = $('#commType').value;
  const priced = $('#commPriced').checked;
  const hideRetired = $('#commActive').checked;
  const sort = $('#commSort').value;
  let items = COMMODITIES;
  if (t) items = items.filter(i => i.itemType === t);
  if (priced) items = items.filter(i => i.bestSell || i.bestBuy);
  if (hideRetired) items = items.filter(i => !i.retired);
  if (q) items = items.filter(i => (i.name || '').toLowerCase().includes(q) || (i.desc || '').toLowerCase().includes(q));
  if (sort === 'sell') items = [...items].sort((a, b) => ((b.bestSell || {}).price || 0) - ((a.bestSell || {}).price || 0));
  else if (sort === 'buy') items = [...items].sort((a, b) => (((a.bestBuy || {}).price ?? Infinity) - ((b.bestBuy || {}).price ?? Infinity)));
  else if (sort === 'margin') items = [...items].sort((a, b) => (b.margin || 0) - (a.margin || 0));
  else items = [...items].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  return items;
}

function renderCommodities() {
  const items = commFiltered().slice(0, 300);
  const g = $('#commResults');
  g.innerHTML = '';
  for (const c of items) {
    const el = document.createElement('div');
    el.className = 'card';
    const stats = [];
    if (c.bestSell) stats.push(`sell ₡ <b>${c.bestSell.price.toLocaleString()}</b> @ ${esc(c.bestSell.location.replace(/^Admin - /, '').replace(/^.* - /, ''))}`);
    if (c.bestBuy) stats.push(`buy ₡ <b>${c.bestBuy.price.toLocaleString()}</b>`);
    if (c.margin > 0) stats.push(`<b class="good">₡ ${c.margin.toLocaleString()}</b> margin`);
    el.innerHTML = `<h3>${esc(c.name)}</h3><div class="mfg">${esc(COMM_TYPE_LABELS[c.itemType] || c.itemType || '—')}</div>
      <div class="tags">${(c.buys || []).length ? `<span class="pill">${c.buys.length} buyers</span>` : ''}${(c.sells || []).length ? `<span class="pill bp">${c.sells.length} sellers</span>` : ''}${c.refinesInto ? '<span class="pill bp">refines</span>' : ''}${c.mining ? '<span class="pill hot">minable</span>' : ''}${c.retired ? '<span class="pill hot">retired</span>' : ''}</div>
      <div class="statline">${stats.join(' · ')}</div>`;
    el.onclick = (e) => { e.stopPropagation(); openCommDetail(c.slug); };
    g.appendChild(el);
  }
  if (!items.length) g.innerHTML = '<p style="color:var(--dim);padding:20px">No commodities match.</p>';
}

function openCommDetail(slug) {
  const i = COMMODITIES.find(x => x.slug === slug);
  if (!i) return;
  $('#dpName').textContent = i.name || '';
  const sizes = (i.containerSizes || []).map(s => `${s} SCU`).join(', ');
  const row = (r, cls) => `<div class="dpShop ${cls || ''}"><div><div class="loc">${esc(r.location || '—')}</div><div class="sub">${r.updated ? 'data ' + esc(String(r.updated).slice(0, 10)) : ''}${r.scu != null ? ' · ' + r.scu.toLocaleString() + ' SCU stock' : ''}</div></div><div class="price">₡ ${(r.price || 0).toLocaleString()}</div></div>`;
  const buys = (i.buys || []).map(r => row(r)).join('');
  const sells = (i.sells || []).map(r => row(r)).join('');
  $('#dpBody').innerHTML = `
    ${i.desc ? `<div class="dpDesc">${esc(i.desc)}</div>` : ''}
    ${i.mining ? `<div class="dpSec"><h4>Mining signature</h4><div class="dpStats">
      ${i.mining.instability ? `<div class="dpStat"><div class="k">Instability</div><div class="v">${esc(i.mining.instability)}</div></div>` : ''}
      ${i.mining.resistance ? `<div class="dpStat"><div class="k">Resistance</div><div class="v">${esc(i.mining.resistance)}</div></div>` : ''}
      ${i.mining.signature ? `<div class="dpStat"><div class="k">Signature</div><div class="v">${esc(i.mining.signature)}</div></div>` : ''}
      ${i.mining.acquisition ? `<div class="dpStat"><div class="k">Acquisition</div><div class="v">${esc(i.mining.acquisition)}</div></div>` : ''}
    </div></div>` : ''}
    ${i.foundAt ? `<div class="dpSec"><h4>Found at</h4><div class="dpStats">
      ${i.foundAt.systems ? `<div class="dpStat"><div class="k">Star systems</div><div class="v">${esc(i.foundAt.systems.join(', '))}</div></div>` : ''}
      ${i.foundAt.planets ? `<div class="dpStat"><div class="k">Planets</div><div class="v">${esc(i.foundAt.planets.join(', '))}</div></div>` : ''}
      ${i.foundAt.moons ? `<div class="dpStat"><div class="k">Moons</div><div class="v">${esc(i.foundAt.moons.join(', '))}</div></div>` : ''}
      ${i.foundAt.belts ? `<div class="dpStat"><div class="k">Asteroid belts</div><div class="v">${esc(i.foundAt.belts.join(', '))}</div></div>` : ''}
      ${i.foundAt.pois ? `<div class="dpStat"><div class="k">Points of interest</div><div class="v">${esc(i.foundAt.pois.join(', '))}</div></div>` : ''}
    </div></div>` : ''}
    <div class="dpSec"><h4>Details</h4><div class="dpStats">
      ${sizes ? `<div class="dpStat"><div class="k">Container sizes</div><div class="v">${esc(sizes)}</div></div>` : ''}
      ${i.refinesInto ? `<div class="dpStat"><div class="k">Refines into</div><div class="v">${esc(i.refinesInto)}</div></div>` : ''}
    </div></div>
    ${i.bestSell ? `<div class="dpSec"><h4>Best sell</h4>${row(i.bestSell, 'best')}</div>` : ''}
    ${i.bestBuy ? `<div class="dpSec"><h4>Best buy</h4>${row(i.bestBuy, 'best')}</div>` : ''}
    ${buys ? `<div class="dpSec"><h4>Buys from you — ${(i.buys || []).length} terminals</h4>${buys}</div>` : ''}
    ${sells ? `<div class="dpSec"><h4>Sells to you — ${(i.sells || []).length} terminals</h4>${sells}</div>` : ''}
    ${!buys && !sells ? '<div class="dpSec"><h4>Prices</h4><p style="color:var(--dim);font-size:13px">No terminal prices recorded.</p></div>' : ''}`;
  $('#detailPanel').classList.add('open');
  $('#dpOverlay').classList.add('show');
}

['cq', 'commType', 'commSort', 'commPriced', 'commActive'].forEach(id => $('#' + id).addEventListener('input', renderCommodities));

load();
#!/usr/bin/env node
// sc-item-forge server — zero-dependency static host + JSON API.
// Serves /public, exposes /api/items (filtered), /api/item/:slug.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8877;
const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, '..', 'data');
const ITEMS_FILE = path.join(DATA_DIR, 'items.json');

let raw = [];
let bySlug = {};
function loadData() {
  raw = JSON.parse(fs.readFileSync(ITEMS_FILE, 'utf8'));
  bySlug = Object.fromEntries(raw.map(i => [i.slug, i]));
  console.log(`${new Date().toISOString()} — loaded ${raw.length} items`);
}
loadData();

// ---- Weekly data refresh ----
// The server re-pulls the FleetYards API (equipment, components, ships) and
// hot-reloads items.json in place — no restart needed. Tune with REFRESH_HOURS
// (float, default 168 = 1 week; 0 disables). /api/refresh (POST) triggers it manually.
const REFRESH_MS = (parseFloat(process.env.REFRESH_HOURS) || 168) * 3600 * 1000;
let refreshing = false;
let lastRefreshAt = null;
let nextRefreshAt = REFRESH_MS > 0 ? new Date(Date.now() + REFRESH_MS) : null;
function refreshData(cb) {
  if (refreshing) return cb && cb(false);
  refreshing = true;
  console.log(`${new Date().toISOString()} — refresh: pulling FleetYards data…`);
  const { spawn } = require('child_process');
  const p = spawn('python3', [path.join(ROOT, '..', 'tools', 'fetch_data.py')], { cwd: path.join(ROOT, '..') });
  p.stdout.on('data', d => process.stdout.write('[refresh] ' + d));
  p.stderr.on('data', d => process.stderr.write('[refresh!] ' + d));
  p.on('error', e => { refreshing = false; console.error('refresh: spawn failed', e.message); cb && cb(false); });
  p.on('close', code => {
    refreshing = false;
    if (code === 0) {
      try { loadData(); lastRefreshAt = new Date(); nextRefreshAt = REFRESH_MS > 0 ? new Date(Date.now() + REFRESH_MS) : null; }
      catch (e) { console.error('refresh: reload failed, keeping current data', e.message); }
      console.log(`${new Date().toISOString()} — refresh: done`);
    } else {
      console.error(`refresh: fetch_data.py exited ${code} — keeping current data`);
    }
    cb && cb(code === 0);
  });
}
if (REFRESH_MS > 0) setInterval(() => refreshData(), REFRESH_MS).unref();

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json', 'Cache-Control': 'no-cache' });
  res.end(body);
}

function filterItems(q) {
  let items = raw;
  const t = q.get('type');
  if (t === 'craftable') items = items.filter(i => i.craftable);
  else if (t) items = items.filter(i => i.type === t);
  const it = q.get('itemType');
  if (it) items = items.filter(i => (i.itemType || '').toLowerCase() === it.toLowerCase());
  const slot = q.get('slot');
  if (slot) items = items.filter(i => (i.slot || '').toLowerCase() === slot.toLowerCase());
  const s = (q.get('q') || '').toLowerCase().trim();
  if (s) items = items.filter(i => (i.name || '').toLowerCase().includes(s) || (i.manufacturer || '').toLowerCase().includes(s));
  const minDR = parseFloat(q.get('minDR'));
  if (!isNaN(minDR)) items = items.filter(i => (i.damageReduction || 0) >= minDR);
  if (q.get('active') === '1') items = items.filter(i => !i.retired);
  if (q.get('available') === '1') items = items.filter(i => (i.shops || []).length > 0 || i.priceAuec != null);
  const sort = q.get('sort');
  if (sort === 'dr') items.sort((a, b) => (b.damageReduction || b.dps || 0) - (a.damageReduction || a.dps || 0));
  else if (sort === 'price') items.sort((a, b) => {
    const pa = a.priceAuec != null ? a.priceAuec : Math.min(...(a.shops || [{ price: Infinity }]).map(s => s.price ?? Infinity));
    const pb = b.priceAuec != null ? b.priceAuec : Math.min(...(b.shops || [{ price: Infinity }]).map(s => s.price ?? Infinity));
    return pa - pb;
  });
  else if (sort === 'name') items.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  else if (sort === 'weight') items.sort((a, b) => (a.volume || 0) - (b.volume || 0));
  return items;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = decodeURIComponent(u.pathname);

  if (p === '/api/items') {
    const items = filterItems(u.searchParams);
    const limit = Math.min(parseInt(u.searchParams.get('limit') || '100', 10), 1000);
    return send(res, 200, JSON.stringify({ total: items.length, items: items.slice(0, limit) }));
  }
  if (p.startsWith('/api/item/')) {
    const slug = p.slice('/api/item/'.length);
    const item = bySlug[slug];
    return item ? send(res, 200, JSON.stringify(item))
                : send(res, 404, JSON.stringify({ error: 'not found' }));
  }
  if (p === '/api/refresh' && req.method === 'POST') {
    if (refreshing) return send(res, 409, JSON.stringify({ status: 'already running' }));
    refreshData(ok => {});
    return send(res, 202, JSON.stringify({ status: 'started' }));
  }
  if (p === '/api/stats') {
    const types = {};
    for (const i of raw) types[i.typeLabel || i.type] = (types[i.typeLabel || i.type] || 0) + 1;
    let newest = null;
    for (const i of raw) if (i.updated && (!newest || i.updated > newest)) newest = i.updated;
    return send(res, 200, JSON.stringify({
      total: raw.length,
      types,
      dataUpdatedAt: newest,
      lastRefreshAt,
      nextRefreshAt,
      refreshing,
    }));
  }

  // static
  const PUB = path.join(ROOT, '..', 'public');
  let fp = path.join(PUB, p === '/' ? 'index.html' : p);
  if (!fp.startsWith(PUB)) return send(res, 403, 'forbidden', 'text/plain');
  fs.readFile(fp, (err, buf) => {
    if (err) {
      // SPA fallback
      fs.readFile(path.join(PUB, 'index.html'), (e2, b2) =>
        e2 ? send(res, 404, 'not found', 'text/plain') : send(res, 200, b2, MIME['.html']));
      return;
    }
    send(res, 200, buf, MIME[path.extname(fp)] || 'application/octet-stream');
  });
});

server.listen(PORT, () => console.log(`sc-item-forge on :${PORT} — ${raw.length} items indexed`));

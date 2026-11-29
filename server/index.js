#!/usr/bin/env node
// sc-item-forge server — zero-dependency static host + JSON API.
// Serves /public, exposes /api/items (filtered), /api/item/:slug.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8877;
const ROOT = __dirname;

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'data', 'items.json'), 'utf8'));
const bySlug = Object.fromEntries(raw.map(i => [i.slug, i]));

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
  if (t) items = items.filter(i => i.type === t);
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
  if (p === '/api/stats') {
    const types = {};
    for (const i of raw) types[i.typeLabel || i.type] = (types[i.typeLabel || i.type] || 0) + 1;
    return send(res, 200, JSON.stringify({ total: raw.length, types }));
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'acorn';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';
import { convert } from '../src/layout-tools.js';

const source = new URL('../src/', import.meta.url);

test('every InDesign script is valid ECMAScript 3 and calls only helpers that exist', () => {
  const shared = ['runtime.jsx', 'library.jsx'].map(name => readFileSync(new URL(name, source), 'utf8')).join('\n');
  parse(shared, { ecmaVersion: 3 });
  const defined = new Set([...shared.matchAll(/function (__\w+)/g)].map(match => match[1]));
  for (const file of readdirSync(new URL('scripts/', source))) {
    const code = readFileSync(new URL(`scripts/${file}`, source), 'utf8');
    parse(code, { ecmaVersion: 3, allowReturnOutsideFunction: true });
    const local = new Set([...code.matchAll(/function (__\w+)/g)].map(match => match[1]));
    for (const [, name] of `${code}\n${shared}`.matchAll(/(__\w+)\(/g)) assert.ok(defined.has(name) || local.has(name), `${file} uses ${name}`);
  }
});

test('lengths convert between units', () => {
  assert.equal(convert(10, 'mm'), 10);
  assert.equal(convert('10', 'mm'), 10);
  assert.ok(Math.abs(convert('1in', 'mm') - 25.4) < 1e-9);
  assert.ok(Math.abs(convert('10mm', 'pt') - 28.3464567) < 1e-6);
});

async function connect(t) {
  const calls = [];
  const server = createServer({ run: async (code, args, options) => { calls.push({ code, args, options }); return {}; }, recover: async () => ({ recovered: true }) });
  const client = new Client({ name: 'layout-test', version: '1' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(left), client.connect(right)]);
  t.after(async () => { await client.close(); await server.close(); });
  return { calls, call: (name, args = {}) => client.callTool({ name: `indesign_${name}`, arguments: args }) };
}

test('layout tools group and convert their arguments', async t => {
  const { calls, call } = await connect(t);
  await call('add_text', { x: '1in', y: 20, width: 100, height: 30, text: 'a\nb', size: 12, leading: '14', color: '#FF0000', inset: '10mm', opacity: 50 });
  assert.deepEqual(calls[0].args, { document: 'app.activeDocument', page: 0, text: 'a\rb', fitFrame: false, box: { x: 25.4, y: 20, width: 100, height: 30 }, frame: { inset: 10 }, format: { size: '12pt', leading: '14pt', color: '#FF0000' }, appearance: { opacity: 50 } });
  assert.equal(calls[0].options.units, 'MILLIMETERS');
  await call('update_items', { units: 'pt', items: [{ item: 7, x: '1in', rotation: 15, strokeWeight: 1 }] });
  assert.deepEqual(calls[1].args.items[0], { item: 7, page: undefined, fit: undefined, geometry: { x: 72 }, appearance: { strokeWeight: '1pt', rotation: 15 } });
  await call('pages', { action: 'resize', pages: [0], width: 210, height: 297 });
  assert.ok(Math.abs(calls[2].args.widthPoints - 595.2756) < 1e-3);
});

test('incomplete requests are refused before InDesign is contacted', async t => {
  const { calls, call } = await connect(t);
  const requests = [['add_shape', { shape: 'line' }], ['add_text', { x: 0, y: 0, width: 0, height: 5, text: 'a' }], ['add_text', { x: '3 potatoes', y: 0, width: 5, height: 5, text: 'a' }], ['place', { path: '/a.png' }], ['place', { path: 'a.png', item: 1 }], ['flow_text', {}], ['flow_text', { text: 'a', path: '/a.txt' }], ['arrange_items', { items: [1], action: 'align' }], ['add_table', { x: 0, y: 0, width: 9, height: 9, rows: [['a']] }], ['links', { action: 'relink', path: '/a.png' }], ['fonts', { action: 'replace', fromFamily: 'A' }], ['data_merge', { action: 'pdf' }], ['hyperlinks', { action: 'add', url: 'https://example.com' }], ['package', { folder: '/tmp/a', pdf: true }], ['pages', { action: 'delete' }], ['layers', { action: 'delete' }], ['batch', { steps: [{ op: 'nope' }] }]];
  for (const [name, args] of requests) assert.equal((await call(name, args)).isError, true, `${name} ${JSON.stringify(args)}`);
  assert.equal(calls.length, 0);
});

test('every layout tool accepts a minimal request', async t => {
  const { calls, call } = await connect(t);
  const box = { x: 0, y: 0, width: 50, height: 50 };
  const requests = { overview: {}, page_items: {}, read_text: {}, add_text: { ...box, text: 'a' }, set_text: { item: 1, text: 'a' }, flow_text: { text: 'a' }, add_shape: box, place: { ...box, path: '/a.png' }, update_items: { items: [{ item: 1 }] }, arrange_items: { items: [1], action: 'front' }, add_table: { ...box, rows: [['a'], ['b']] }, styles: { styles: [{ name: 'A', size: 10 }] }, colors: { colors: [{ name: 'A', value: '#000000' }] }, pages: { action: 'add' }, layers: {}, links: {}, fonts: {}, preflight: {}, package: { folder: '/tmp/a' }, data_merge: {}, fill_template: { values: { a: 'b' } }, hyperlinks: {}, create_toc: box, add_qr_code: { x: 0, y: 0, size: 20, content: 'https://example.com' }, undo: {}, batch: { steps: [{ op: 'script', code: 'return 1;' }] }, export_document: { path: '/tmp/a.pdf' } };
  for (const [name, args] of Object.entries(requests)) { const result = await call(name, args); assert.ok(!result.isError, `${name}: ${result.content[0].text}`); }
  assert.equal(calls.length, Object.keys(requests).length);
  assert.equal((await call('recover')).structuredContent.result.recovered, true);
});

// Live check of the layout tools and of call latency. Works only in documents it creates, and closes them without saving elsewhere.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const output = resolve('outputs', `smoke-layout-${new Date().toISOString().replace(/[:.]/g, '-')}`);
await mkdir(output, { recursive: true });
const results = [], opened = new Set();
let client;
async function connect(env = {}) {
  const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/cli.js', import.meta.url))], env: { ...process.env, ...env }, stderr: 'inherit' });
  client = new Client({ name: 'indesign-layout-smoke', version: '1.0.0' });
  await client.connect(transport);
}
async function call(name, args = {}) {
  const response = await client.callTool({ name: `indesign_${name}`, arguments: args }, undefined, { timeout: 180000 });
  if (response.isError) throw new Error(response.content[0].text);
  return response.structuredContent ? response.structuredContent.result : response;
}
// One failing tool must not hide the state of the others.
async function check(name, operation) {
  const started = performance.now();
  try { const value = await operation(); results.push({ name, ok: true, ms: Math.round(performance.now() - started) }); console.log(`ok    ${name}`); return value; }
  catch (error) { results.push({ name, ok: false, error: error.message }); console.log(`FAIL  ${name}: ${error.message}`); return undefined; }
}
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 0.05, `${message ?? ''} expected ${expected}, received ${actual}`);
async function latency(count) {
  await call('status');
  const started = performance.now();
  for (let i = 0; i < count; i++) await call('status');
  return Math.round((performance.now() - started) / count);
}

try {
  await connect({ INDESIGN_PERSISTENT: '0' });
  const single = await check('latency, one process per call', () => latency(5));
  await client.close();
  await connect();
  const persistent = await check('latency, persistent helper', () => latency(20));
  console.log(`Average call: ${single} ms with a process per call, ${persistent} ms with the persistent helper.`);
  await check('syntax error is an ordinary error', async () => {
    await assert.rejects(call('execute_script', { code: 'var = ;' }), /InDesign: /);
    await call('status');
  });

  const created = await call('create_document', { preferences: { pageWidth: '210mm', pageHeight: '297mm', facingPages: true, pagesPerDocument: 4 } });
  opened.add(created.id);
  const document = `app.documents.itemByID(${created.id})`;
  const d = { document };
  await check('colors', () => call('colors', { ...d, colors: [{ name: 'MCP blue', value: 'cmyk(100,70,0,0)' }, { name: 'MCP red', value: '#CC2200', spot: true }] }));
  await check('styles', () => call('styles', { ...d, styles: [{ name: 'MCP heading', size: 24, leading: 28, color: 'MCP blue', spaceAfter: '4mm' }, { name: 'MCP body', size: 10, leading: 14, align: 'justify' }, { kind: 'character', name: 'MCP strong', color: '#CC2200' }, { kind: 'object', name: 'MCP box' }] }));
  await check('layers', async () => { const layers = await call('layers', { ...d, action: 'set', name: 'MCP layer', position: 'top' }); assert.equal(layers[0].name, 'MCP layer'); });
  const text = await check('add_text', async () => { const item = await call('add_text', { ...d, x: 20, y: 20, width: 170, height: 40, text: 'MCP layout\nHello {{name}}', paragraphStyle: 'MCP heading', layer: 'MCP layer', name: 'title', inset: 2 }); near(item.x, 20, 'x'); near(item.width, 170, 'width'); assert.equal(item.overflows, false); return item; });
  await check('page coordinates on right and left pages', async () => {
    for (const page of [1, 2]) { const item = await call('add_shape', { ...d, page, x: 15, y: 25, width: 40, height: 30, fill: 'MCP blue', cornerRadius: 3, strokeWeight: 1, stroke: 'Black' }); near(item.x, 15, `page ${page} x`); near(item.y, 25, `page ${page} y`); assert.equal(item.page, String(page + 1)); }
  });
  await check('a fill alone draws no border', async () => { const item = await call('add_shape', { ...d, page: 1, x: 150, y: 25, width: 20, height: 20, fill: 'MCP blue' }); const { items } = await call('page_items', { ...d, page: 1 }); assert.equal(items.find(x => x.id === item.id).stroke, undefined); });
  await check('line and path', async () => { const item = await call('add_shape', { ...d, page: 1, shape: 'line', points: [[20, 100], [120, 100]], stroke: 'Black', strokeWeight: 2 }); near(item.width, 100, 'line width'); await call('add_shape', { ...d, page: 1, shape: 'path', closed: true, points: [[20, 120], [60, 120], [40, 150]], fill: 'MCP red' }); });
  await check('set_text', () => call('set_text', { ...d, item: text.id, text: '\nAppended', mode: 'append', characterStyle: 'MCP strong' }));
  await check('read_text', async () => { const read = await call('read_text', { ...d, item: text.id }); assert.deepEqual(read.stories[0].paragraphs.map(p => p.text), ['MCP layout', 'Hello {{name}}', 'Appended']); assert.equal(read.stories[0].paragraphs[0].style, 'MCP heading'); });
  await check('update_items', async () => { const [item] = await call('update_items', { ...d, items: [{ item: text.id, x: 30, y: 30 }] }); near(item.x, 30, 'x'); near(item.y, 30, 'y'); near(item.width, 170, 'width'); const [resized] = await call('update_items', { ...d, items: [{ item: text.id, width: 150, height: 60, opacity: 90 }] }); near(resized.width, 150, 'width'); });
  await check('undo and redo', async () => { await call('undo', d); await call('undo', { ...d, action: 'redo' }); const { items } = await call('page_items', { ...d, page: 0 }); near(items.find(x => x.id === text.id).width, 150, 'width after redo'); });
  const shapes = await check('arrange_items', async () => {
    const ids = [];
    for (let i = 0; i < 3; i++) ids.push((await call('add_shape', { ...d, x: 20 + i * 25, y: 100 + i * 7, width: 20, height: 20, fill: 'MCP blue' })).id);
    const aligned = await call('arrange_items', { ...d, items: ids, action: 'align', edge: 'top' });
    near(aligned[0].y, aligned[2].y, 'top');
    await call('arrange_items', { ...d, items: ids, action: 'distribute', edge: 'space_horizontal', spacing: 10 });
    const [copy] = await call('arrange_items', { ...d, items: [ids[0]], action: 'duplicate', offsetX: 0, offsetY: 50 });
    await call('arrange_items', { ...d, items: [copy.id], action: 'delete' });
    const [group] = await call('arrange_items', { ...d, items: ids, action: 'group' });
    assert.equal(group.type, 'Group');
    assert.equal((await call('arrange_items', { ...d, items: [group.id], action: 'ungroup' })).length, 3);
    return ids;
  });
  await check('add_table', async () => { const table = await call('add_table', { ...d, x: 20, y: 180, width: 120, height: 60, rows: [['Name', 'Price'], ['Oil', '12'], ['Wine', '9']], paragraphStyle: 'MCP body', headerFill: 'MCP blue', headerFormat: { color: 'Paper' }, columnWidths: [80, 40] }); assert.equal(table.rows, 3); assert.equal(table.overflows, false); });
  await check('flow_text adds pages', async () => { const flow = await call('flow_text', { ...d, page: 3, text: Array.from({ length: 160 }, (_, i) => `Paragraph ${i} with enough words to fill a line or two of the page when it is set in ten point type.`).join('\n'), paragraphStyle: 'MCP body' }); assert.equal(flow.overflows, false); assert.ok(flow.pagesAdded > 0, JSON.stringify(flow)); });
  await check('add_qr_code', () => call('add_qr_code', { ...d, x: 150, y: 180, size: 30, content: 'https://example.com' }));
  await check('hyperlinks', async () => { await call('hyperlinks', { ...d, action: 'add', text: 'Appended', url: 'https://example.com' }); const { hyperlinks } = await call('hyperlinks', d); assert.equal(hyperlinks[0].url, 'https://example.com'); assert.equal(hyperlinks[0].text, 'Appended'); });
  const image = join(output, 'preview.png');
  await check('preview, several pages and formats', async () => { const png = await call('preview', { ...d, page: 0 }); await writeFile(image, Buffer.from(png.content[0].data, 'base64')); const many = await call('preview', { ...d, pages: [0, 1, 2], format: 'jpeg', resolution: 100 }); assert.equal(many.content.filter(x => x.type === 'image').length, 3); for (const [i, x] of many.content.filter(x => x.type === 'image').entries()) await writeFile(join(output, `page-${i}.jpg`), Buffer.from(x.data, 'base64')); await call('preview', { ...d, page: 1, spread: true }); });
  await check('place', async () => { const placed = await call('place', { ...d, page: 2, path: image, x: 100, y: 30, width: 80, height: 60, name: 'photo' }); near(placed.width, 80, 'width'); assert.ok(placed.effectivePpi); await call('place', { ...d, item: placed.id, path: image, fit: 'fit' }); });
  await check('fill_template', async () => { const filled = await call('fill_template', { ...d, values: { name: 'A^B & Ñandú' }, images: { photo: image } }); assert.equal(filled.replacements.name, 1); assert.equal(filled.images.photo, 1); const read = await call('read_text', { ...d, item: text.id }); assert.equal(read.stories[0].paragraphs[1].text, 'Hello A^B & Ñandú'); });
  await check('links', async () => { const { links } = await call('links', d); // The QR code is an embedded link of its own, so the placed image is found by name.
    const photo = links.find(x => x.name === 'preview.png'); assert.equal(photo?.status, 'normal', JSON.stringify(links)); const relinked = await call('links', { ...d, action: 'relink', ids: [photo.id], path: image }); assert.equal(relinked.links[0]?.status, 'done', JSON.stringify(relinked)); });
  await check('fonts', async () => { assert.ok((await call('fonts', d)).total > 0); assert.ok((await call('fonts', { ...d, action: 'available', filter: 'a', limit: 5 })).fonts.length); });
  await check('list in bulk equals single reads', async () => { const target = `${document}.pages`; const bulk = await call('list', { target, fields: ['name', 'bounds', 'side'] }); for (const row of bulk.items) { const one = await call('get_properties', { target: `${target}[${row.index}]`, names: ['name', 'bounds', 'side'] }); assert.deepEqual({ name: row.name, bounds: row.bounds, side: row.side }, one); assert.equal(row.object.id, (await call('execute_script', { code: `return ${target}[${row.index}].id;`, undo: false }))); } });
  await check('batch', async () => { const value = await call('batch', { steps: [{ op: 'script', code: `return ${document}.pages[0].rectangles.add({label:"batch"});` }, { op: 'set', target: 'results[0]', properties: { name: 'from batch' } }, { op: 'get', target: 'results[0]', names: ['name', 'label'] }, { op: 'call', target: 'results[0]', method: 'remove' }] }); assert.deepEqual(value[2], { name: 'from batch', label: 'batch' }); });
  await check('find returns text and page', async () => { const found = await call('find', { target: document, find: { findWhat: 'Hello' } }); assert.equal(found.matches[0].text, 'Hello'); assert.equal(found.matches[0].page, '1'); });
  await check('pages', async () => { const added = await call('pages', { ...d, action: 'add', count: 2 }); const last = added.pages.at(-1).index; await call('pages', { ...d, action: 'duplicate', pages: [0], after: last }); await call('pages', { ...d, action: 'margins', pages: [last], margins: { top: 15, left: 15 } }); await call('pages', { ...d, action: 'move', pages: [last], after: 0 }); const total = (await call('overview', d)).pageCount; assert.equal((await call('pages', { ...d, action: 'delete', pages: [1] })).pageCount, total - 1); });
  await check('pages resize', async () => { const added = await call('pages', { ...d, action: 'add', count: 1 }); const index = added.pages[0].index; await call('pages', { ...d, action: 'resize', pages: [index], width: 100, height: 150 }); const page = (await call('overview', d)).pages[index]; near(page.width, 100, 'width'); near(page.height, 150, 'height'); });
  await check('create_toc', async () => { const added = await call('pages', { ...d, action: 'add' }); const toc = await call('create_toc', { ...d, page: added.pages[0].index, x: 20, y: 20, width: 80, height: 100, title: 'Contents', levels: [{ style: 'MCP heading', entryStyle: 'MCP body' }] }); near(toc.x, 20, 'x'); });
  await check('overview', async () => { const overview = await call('overview', d); assert.equal(overview.pageSize.width, 210); assert.ok(overview.paragraphStyles.includes('MCP body')); });
  await check('page_items', async () => { const { items } = await call('page_items', { ...d, page: 0 }); assert.ok(items.some(x => x.id === text.id && x.text.startsWith('MCP layout'))); if (shapes) assert.ok(items.some(x => x.id === shapes[0])); });
  await check('preflight', async () => { const report = await call('preflight', { ...d, minimumPpi: 2400 }); assert.ok(report.issues.some(x => x.type === 'low_resolution'), JSON.stringify(report)); });
  await check('preflight profile', async () => { const names = await call('execute_script', { code: 'return app.preflightProfiles.everyItem().name;', undo: false }); assert.equal((await call('preflight', { ...d, profile: names[0] })).profileFinished, true); });
  const saved = join(output, 'layout.indd');
  await check('save', () => call('save_document', { ...d, path: saved }));
  await check('package', async () => { const packed = await call('package', { ...d, folder: join(output, 'package'), ignorePreflightErrors: true }); assert.ok(packed.contents.length >= 2, JSON.stringify(packed)); });
  await check('export with temporary settings', async () => {
    const read = () => call('get_properties', { target: 'app.pdfExportPreferences', names: ['pageRange', 'cropMarks'] });
    const before = await read();
    await call('export_document', { ...d, path: join(output, 'pages.pdf'), pages: '1-2', settings: { cropMarks: true } });
    assert.deepEqual(await read(), before);
    const jpg = await call('export_document', { ...d, path: join(output, 'pages.jpg'), format: 'JPG', pages: '1-2', resolution: 72 });
    assert.equal(jpg.files.length, 2, JSON.stringify(jpg));
    // The second page of this export would replace a file that is not the named destination.
    await writeFile(join(output, 'kept2.jpg'), 'keep');
    await assert.rejects(call('export_document', { ...d, path: join(output, 'kept.jpg'), format: 'JPG', pages: '1-2', resolution: 72 }), /overwrite:true/);
    assert.equal(await readFile(join(output, 'kept2.jpg'), 'utf8'), 'keep');
    await call('export_document', { ...d, path: join(output, 'kept.jpg'), format: 'JPG', pages: '1', resolution: 72 });
    assert.equal(await readFile(join(output, 'kept2.jpg'), 'utf8'), 'keep');
  });
  await check('data_merge', async () => {
    const csv = join(output, 'people.csv');
    await writeFile(csv, 'Name,City\nAna,Palma\nLuis,Madrid\n');
    const template = await call('create_document', { preferences: { facingPages: false } });
    opened.add(template.id);
    const t = `app.documents.itemByID(${template.id})`;
    assert.deepEqual((await call('data_merge', { document: t, dataSource: csv })).fields, ['Name', 'City']);
    await call('execute_script', { code: `var t=${t},f=t.pages[0].textFrames.add({geometricBounds:["20mm","20mm","60mm","120mm"]});f.contents="Hello ";t.dataMergeTextPlaceholders.add(f.parentStory,f.insertionPoints[-1],t.dataMergeProperties.dataMergeFields[0]);` });
    const merged = await call('data_merge', { document: t, action: 'document' });
    opened.add(merged.document.id);
    assert.equal(merged.pages, 2);
  });
  await check('measurement unit and redraw restored', async () => { const value = await call('get_properties', { target: 'app.scriptPreferences', names: ['measurementUnit', 'enableRedraw'] }); assert.ok(value.measurementUnit); });
  const failed = results.filter(x => !x.ok);
  await writeFile(join(output, 'report.json'), JSON.stringify({ averageCallMs: { single, persistent }, results }, null, 2));
  console.log(`\n${results.length - failed.length} of ${results.length} checks passed. Report: ${output}`);
  if (failed.length) process.exitCode = 1;
} finally {
  for (const id of opened) await call('close_document', { document: `app.documents.itemByID(${id})`, discardChanges: true }).catch(error => console.error(`Could not close test document ${id}: ${error.message}`));
  await client.close();
}

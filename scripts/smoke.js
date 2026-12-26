import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

const output = resolve('outputs', `smoke-${new Date().toISOString().replace(/[:.]/g, '-')}`);
await mkdir(output, { recursive: true });
const transport = new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('../src/cli.js', import.meta.url))], stderr: 'inherit' });
const client = new Client({ name: 'indesign-live-smoke', version: '1.0.0' });
const opened = new Set();
const report = [];
async function call(name, args = {}) {
  const result = await client.callTool({ name: `indesign_${name}`, arguments: args }, undefined, { timeout: 180000 });
  if (result.isError) throw new Error(`${name}: ${result.content.map(c => c.text || '').join('\n')}`);
  report.push({ tool: name, ok: true });
  console.log(`PASS ${name}`);
  return result.structuredContent?.result ?? result;
}
try {
  await client.connect(transport);
  const status = await call('status');
  console.log(`Connected to InDesign ${status.version}`);
  const before = await call('documents');
  const reflected = await call('inspect', { target: 'app', filter: 'document' });
  assert.ok(reflected.properties.length > 0);
  const created = await call('create_document', { preferences: { pageWidth: '210mm', pageHeight: '297mm', facingPages: false, pagesPerDocument: 2 } });
  assert.ok(created.id);
  opened.add(created.id);
  console.log(`Smoke document ID: ${created.id}`);
  const d = `app.documents.itemByID(${created.id})`;
  const jsxPath = join(output, 'native-test.jsx');
  await writeFile(jsxPath, `${d}.insertLabel("mcp-native-test", "jsx-ok");`);
  await call('run_script_file', { path: jsxPath });
  assert.equal(await call('call', { target: d, method: 'extractLabel', arguments: ['mcp-native-test'] }), 'jsx-ok');
  const uxpPath = join(output, 'native-test.idjs');
  await writeFile(uxpPath, `const {app}=require("indesign");${d}.insertLabel("mcp-uxp-test", "uxp-ok");`);
  await call('run_script_file', { path: uxpPath, language: 'UXPSCRIPT' });
  assert.equal(await call('call', { target: d, method: 'extractLabel', arguments: ['mcp-uxp-test'] }), 'uxp-ok');
  const style = await call('call', { target: `${d}.paragraphStyles`, method: 'add', arguments: [{ name: 'MCP body', pointSize: 18, leading: 24 }] });
  const objects = await call('execute_script', { code: `var d=${d};var f=d.pages[0].textFrames.add();f.geometricBounds=["20mm","20mm","100mm","190mm"];f.contents="Hello MCP\\rThis is an InDesign MCP test.";f.parentStory.appliedParagraphStyle=d.paragraphStyles.itemByName("MCP body");var table=d.pages[1].textFrames.add();table.geometricBounds=["20mm","20mm","150mm","190mm"];table.contents="Table test\\r";var t=table.insertionPoints[-1].tables.add({bodyRowCount:2,columnCount:2});t.contents=["A","B","C","D"];return {frameId:f.id,style:__pack(d.paragraphStyles.itemByName("MCP body"),0),cells:t.cells.length};` });
  assert.equal(objects.cells, 4);
  const frame = `${d}.textFrames.itemByID(${objects.frameId})`;
  await call('get_properties', { target: frame, names: ['contents', 'overflows', 'geometricBounds'] });
  await call('set_properties', { target: frame, properties: { label: 'mcp-smoke-test', fillColor: { $expr: `${d}.swatches.itemByName("None")` } } });
  const found = await call('find', { target: d, find: { findWhat: 'Hello MCP' } });
  assert.equal(found.total, 1);
  const changed = await call('change', { target: d, find: { findWhat: 'Hello MCP' }, change: { changeTo: 'Hello from MCP' } });
  assert.equal(changed.changed, 1);
  await call('list', { target: `${d}.textFrames`, fields: ['overflows', 'label'] });
  await call('selection');
  const preview = await call('preview', { document: d, page: 0 });
  const png = preview.content.find(c => c.type === 'image');
  assert.equal(png.mimeType, 'image/png');
  const previewPath = join(output, 'preview.png');
  await writeFile(previewPath, Buffer.from(png.data, 'base64'));
  const rectangle = await call('execute_script', { code: `var r=${d}.pages[1].rectangles.add();r.geometricBounds=["180mm","20mm","260mm","100mm"];return r;` });
  const rectangleTarget = `resolve(${JSON.stringify(rectangle.$ref)})`;
  await call('call', { target: rectangleTarget, method: 'place', arguments: [{ $file: previewPath }] });
  await call('call', { target: rectangleTarget, method: 'fit', arguments: [{ $expr: 'FitOptions.PROPORTIONALLY' }] });
  await call('save_document', { document: d, path: join(output, 'test.indd') });
  await call('export_document', { document: d, path: join(output, 'test.pdf'), format: 'PDF_TYPE' });
  await call('export_document', { document: d, path: join(output, 'test.idml'), format: 'INDESIGN_MARKUP' });
  await call('save_document', { document: d });
  await call('close_document', { document: d });
  opened.delete(created.id);
  const reopened = await call('open_document', { path: join(output, 'test.indd') });
  opened.add(reopened.id);
  const afterOpen = await call('get_properties', { target: `app.documents.itemByID(${reopened.id})`, names: ['pages', 'saved', 'modified'] });
  assert.equal(afterOpen.saved, true);
  await call('close_document', { document: `app.documents.itemByID(${reopened.id})` });
  opened.delete(reopened.id);
  const after = await call('documents');
  assert.deepEqual(after.map(x => x.id).sort(), before.map(x => x.id).sort());
  for (const name of ['test.indd', 'test.pdf', 'test.idml', 'preview.png']) assert.ok((await stat(join(output, name))).size > 0);
  await writeFile(join(output, 'report.json'), JSON.stringify({ status, tools: report, artifacts: ['test.indd', 'test.pdf', 'test.idml', 'preview.png'], createdStyle: style.name }, null, 2));
  console.log(`Live smoke test passed. Artifacts: ${output}`);
} finally {
  for (const id of opened) {
    try { await client.callTool({ name: 'indesign_close_document', arguments: { document: `app.documents.itemByID(${id})`, discardChanges: true } }); }
    catch (error) { console.error(`Could not close smoke document ${id}: ${error.message}`); }
  }
  await client.close();
}

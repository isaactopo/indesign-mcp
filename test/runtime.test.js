import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { buildScript, commandFor, literal } from '../src/bridge.js';
import { findScript } from '../src/tools.js';
import { script } from '../src/shared.js';

function evaluate(code, args = {}, extra = {}, options = {}) {
  let output = '';
  function File(path) { this.fsName = path; this.open = () => true; this.write = value => { output = value; return true; }; this.close = () => true; }
  function Folder(path) { this.fsName = path; }
  const app = { scriptPreferences: { userInteractionLevel: 'original', enableRedraw: true, measurementUnit: 'ruler' }, doScript: fn => fn() };
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(extra));
  const context = { File, Folder, app, UserInteractionLevels: { NEVER_INTERACT: 'never' }, ScriptLanguage: { JAVASCRIPT: 1 }, UndoModes: { ENTIRE_SCRIPT: 1, FAST_ENTIRE_SCRIPT: 2 }, MeasurementUnits: { MILLIMETERS: 'mm' }, NothingEnum: { NOTHING: null }, resolve: ref => ({ resolved: ref }) };
  vm.runInNewContext(buildScript(code, args, '/tmp/result.json', options), context);
  assert.deepEqual(app.scriptPreferences, { userInteractionLevel: 'original', enableRedraw: true, measurementUnit: 'ruler' });
  return JSON.parse(output);
}

test('runtime handles Unicode, control characters, files, nested arguments and undefined', () => {
  const value = 'Line\n"quote" \\ ñ 漢字 \u2028\u2029\u0000';
  assert.equal(evaluate('return args.value;', { value }).value, value);
  assert.deepEqual(evaluate('return __decode(args);', { file: { $file: '/tmp/a b.png' }, missing: { $undefined: true }, enum: { $expr: '4 + 3' } }).value, { file: { $file: '/tmp/a b.png' }, missing: { $undefined: true }, enum: 7 });
  assert.deepEqual(evaluate('return;').value, { $undefined: true });
  assert.ok(!literal(value).includes('\u2028'));
});

test('runtime returns script errors and restores interaction preferences', () => {
  const response = evaluate('throw new Error("failed safely");');
  assert.equal(response.ok, false);
  assert.equal(response.error.message, 'failed safely');
});

test('undo wrapper captures results without relying on cross-engine object return conversion', () => {
  const response = evaluate('return {cells:4};', {}, { doScript: fn => { fn(); return {}; } });
  assert.deepEqual(response.value, { cells: 4 });
});

test('DOM references stay shallow, cyclic structures terminate and arrays are bounded', () => {
  assert.deepEqual(evaluate('return {toSpecifier:function(){return "/document[@id=1]";},reflect:{name:"Document"},id:1,name:"Test",isValid:true};').value, { $ref: '/document[@id=1]', $type: 'Document', id: 1, name: 'Test', isValid: true });
  assert.equal(evaluate('var a={};a.self=a;return a;').ok, true);
  const array = evaluate('var a=[];for(var i=0;i<1001;i++)a.push(i);return a;').value;
  assert.equal(array.length, 1001);
  assert.deepEqual(array[1000], { $truncated: true, total: 1001 });
});

test('find/change restores preferences even when the target fails', () => {
  const state = {};
  for (const key of ['findTextPreferences', 'changeTextPreferences', 'findChangeTextOptions']) {
    let current = { properties: { saved: key } };
    Object.defineProperty(state, key, { enumerable: true, get: () => current, set: value => { current = value === null ? { properties: {} } : value; } });
  }
  const response = evaluate(findScript(true), { mode: 'text', find: { findWhat: 'a' }, change: { changeTo: 'b' }, options: {}, target: 'null' }, state);
  assert.equal(response.ok, false);
  for (const key of Object.getOwnPropertyNames(state)) assert.deepEqual(state[key].properties, { saved: key });
});

test('platform commands escape application names and paths without a shell', () => {
  const mac = commandFor('darwin', 'Adobe "test"', '/tmp/with "quotes".jsx');
  assert.equal(mac.file, '/usr/bin/osascript');
  assert.ok(mac.args[1].includes('\\"test\\"'));
  const windows = commandFor('win32', "InDesign.Test'X", "C:\\a'b.jsx");
  assert.ok(Buffer.from(windows.args.at(-1), 'base64').toString('utf16le').includes("'InDesign.Test''X'"));
  assert.throws(() => commandFor('linux', '', ''), /macOS or Windows/);
});

test('a syntax error in user code is an ordinary error, not a failed dispatch', () => {
  const response = evaluate('var = ;', {}, {}, { source: true });
  assert.equal(response.ok, false);
  assert.deepEqual(evaluate('return {n: args.n + 1}; // comment', { n: 1 }, {}, { source: true }).value, { n: 2 });
});

test('unit setting applies during the script and is restored afterwards', () => {
  assert.equal(evaluate('return app.scriptPreferences.measurementUnit;', {}, {}, { units: 'MILLIMETERS' }).value, 'mm');
  assert.equal(evaluate('throw new Error("x");', {}, {}, { units: 'MILLIMETERS' }).ok, false);
});

test('list reads fields in one range request and falls back when a range is not usable', () => {
  let ranges = 0;
  const items = ['A', 'B', 'C', 'D'].map((name, id) => ({ name, id, toSpecifier: () => `/item[${id}]`, reflect: { name: 'Item' }, isValid: true }));
  const collection = { length: 4, ...items, itemByRange(from, to) { ranges++; const part = items.slice(from, to + 1); return { getElements: () => part, name: part.map(x => x.name), get label() { throw new Error('mixed'); } }; } };
  const input = { target: 'app.things', offset: 1, limit: 2, fields: ['name', 'label'] };
  const bulk = evaluate(script('list'), input, { things: collection }).value;
  assert.equal(ranges, 1);
  assert.deepEqual(bulk.items.map(row => [row.index, row.name, row.object.id]), [[1, 'B', 1], [2, 'C', 2]]);
  assert.equal(bulk.nextOffset, 3);
  assert.equal(evaluate(script('list'), { ...input, offset: 4 }, { things: collection }).value.items.length, 0);
});

test('batch runs steps in order, shares results and names the failing step', () => {
  const thing = { value: 1, add: n => ({ sum: n + 1 }) };
  const steps = [{ op: 'set', target: 'app.thing', properties: { value: 5 } }, { op: 'get', target: 'app.thing', names: ['value'] }, { op: 'call', target: 'app.thing', method: 'add', arguments: [{ $expr: 'results[1].value' }] }, { op: 'script', code: 'return results[2].sum * args.by;', args: { by: 2 } }];
  const { value } = evaluate(script('batch'), { steps }, { thing });
  assert.deepEqual(value.slice(1), [{ value: 5 }, { sum: 6 }, 12]);
  const failed = evaluate(script('batch'), { steps: [steps[1], { op: 'get', target: 'null', names: ['x'] }] }, { thing });
  assert.match(failed.error.message, /Step 1 \(get\) failed after 1 completed/);
});

test('export restores only the preferences it changed, also after a failure', () => {
  const preferences = { pageRange: 'original', cropMarks: false, untouched: 1 };
  let during;
  const exists = { value: false };
  const d = { exportFile() { during = { ...preferences }; exists.value = true; throw new Error('disk full'); } };
  const input = { document: 'app.doc', path: '/tmp/out.pdf', format: 'PDF_TYPE', pages: '1-2', resolution: null, spreads: null, settings: { cropMarks: true }, overwrite: false };
  const code = 'var ExportFormat={PDF_TYPE:1},PageRange={ALL_PAGES:"all"};' + script('export_document');
  const response = evaluate(code, input, { doc: d, pdfExportPreferences: preferences }, { undo: false, helpers: true });
  assert.match(response.error.message, /disk full/);
  assert.deepEqual(during, { pageRange: '1-2', cropMarks: true, untouched: 1 });
  assert.deepEqual(preferences, { pageRange: 'original', cropMarks: false, untouched: 1 });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { InDesignBridge } from '../src/bridge.js';

async function fixture(t, runner) {
  const directory = await mkdtemp(join(tmpdir(), 'indesign-bridge-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const bridge = new InDesignBridge({ platform: 'darwin', runner });
  bridge.lock = join(directory, 'lock');
  return bridge;
}
async function reply(args, response) {
  const path = JSON.parse(args[1].match(/POSIX file (".*")/)[1]);
  const script = await readFile(path, 'utf8');
  assert.equal(script.charCodeAt(0), 0xFEFF, 'InDesign needs a UTF-8 BOM for non-ASCII script text.');
  const output = JSON.parse(script.match(/var __output = new File\((".*")\);/)[1]);
  await writeFile(output, JSON.stringify(response));
  return { stdout: '', stderr: '' };
}

test('bridge serializes requests and removes successful operation files', async t => {
  let active = 0, maximum = 0, calls = 0;
  const bridge = await fixture(t, async (_file, args) => {
    active++; maximum = Math.max(maximum, active); calls++;
    await new Promise(resolve => setTimeout(resolve, 5));
    await reply(args, { ok: true, value: calls }); active--;
  });
  assert.deepEqual(await Promise.all([bridge.run('return 1;'), bridge.run('return 2;')]), [1, 2]);
  assert.equal(maximum, 1);
  await assert.rejects(stat(bridge.lock), { code: 'ENOENT' });
});

test('script errors release locks and preserve useful error information', async t => {
  const bridge = await fixture(t, (_file, args) => reply(args, { ok: false, error: { message: 'Bad object', number: 5, line: 7 } }));
  await assert.rejects(bridge.run('bad();'), /Bad object.*line 7/);
  await assert.rejects(stat(bridge.lock), { code: 'ENOENT' });
});

test('uncertain execution fails closed, retains lock and refuses a second operation', async t => {
  const bridge = await fixture(t, async (_file, args) => {
    await reply(args, { ok: true, value: null });
    throw new Error('timed out');
  });
  await assert.rejects(bridge.run('mutate();'), /Execution may have started/);
  assert.ok((await stat(bridge.lock)).isDirectory());
  await assert.rejects(bridge.run('mutate();'), /do not retry a mutation blindly/);
});

test('oversized scripts and invalid timeout are rejected before dispatch', async t => {
  const bridge = await fixture(t, () => assert.fail('must not run'));
  await assert.rejects(bridge.run('a'.repeat(1024 * 1024 + 1)), /exceed/);
  assert.throws(() => new InDesignBridge({ timeout: NaN }), /TIMEOUT/);
});

test('failures before dispatch release the lock, because nothing ran', async t => {
  const bridge = await fixture(t, async () => { throw new Error('execution error: Not authorized to send Apple events to Adobe InDesign. (-1743)'); });
  await assert.rejects(bridge.run('mutate();'), /Nothing was executed/);
  await assert.rejects(stat(bridge.lock), { code: 'ENOENT' });
});

test('a timeout stays uncertain even when its message looks like a dispatch failure', async t => {
  const bridge = await fixture(t, async () => { throw Object.assign(new Error('killed (-600)'), { killed: true }); });
  await assert.rejects(bridge.run('mutate();'), /Execution may have started/);
  assert.ok((await stat(bridge.lock)).isDirectory());
});

test('recover clears the lock only after InDesign answers', async t => {
  let answer = false;
  const bridge = await fixture(t, async (_file, args) => { if (!answer) throw new Error('no answer'); return reply(args, { ok: true, value: 3 }); });
  await assert.rejects(bridge.run('mutate();', {}, { label: 'Layout' }), /indesign_recover/);
  await assert.rejects(bridge.recover(), /lock was kept/);
  assert.ok((await stat(bridge.lock)).isDirectory());
  answer = true;
  const result = await bridge.recover();
  assert.equal(result.recovered, true);
  assert.equal(result.interrupted, 'Layout');
  assert.equal(await bridge.run('return 3;'), 3);
  assert.equal((await bridge.recover()).recovered, false);
});

test('a second server waits for a short operation instead of failing', async t => {
  const runner = async (_file, args) => { await new Promise(resolve => setTimeout(resolve, 60)); return reply(args, { ok: true, value: 1 }); };
  const first = await fixture(t, runner), second = new InDesignBridge({ platform: 'darwin', runner, lockWait: 5000 });
  second.lock = first.lock;
  assert.deepEqual(await Promise.all([first.run('a'), second.run('b')]), [1, 1]);
});

test('a lock left by a dead process fails at once and points to recovery', async t => {
  const bridge = await fixture(t, () => assert.fail('must not run'));
  await mkdir(bridge.lock);
  await writeFile(join(bridge.lock, 'owner.json'), JSON.stringify({ pid: 2 ** 30, token: 'x' }));
  const started = Date.now();
  await assert.rejects(bridge.run('a'), /indesign_recover/);
  assert.ok(Date.now() - started < 1000);
});

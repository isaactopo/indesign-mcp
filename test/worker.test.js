import test from 'node:test';
import assert from 'node:assert/strict';
import { ScriptWorker, workerCommand } from '../src/worker.js';

const helper = body => ({ file: process.execPath, args: ['-e', `const reply=t=>process.stdout.write(t+'\\x1e');reply('ready');process.stdin.on('data',d=>{const p=String(d).trim();${body}});process.stdin.on('end',()=>process.exit(0));`] });

test('one helper process serves many scripts', async t => {
  const worker = new ScriptWorker({ command: helper(`if(p==='bad')reply('error\\t-50\\tBroken\\tthing');else reply('ok');`) });
  t.after(() => worker.stop());
  assert.equal(await worker.start(), true);
  const pid = worker.child.pid;
  await worker.run('/tmp/a.jsx', 2000);
  await worker.run('/tmp/b.jsx', 2000);
  assert.equal(await worker.start(), true);
  assert.equal(worker.child.pid, pid);
  await assert.rejects(worker.run('bad', 2000), error => error.number === -50 && error.message === 'Broken\tthing');
  // A failed helper is replaced, so a stale connection cannot affect the next call.
  assert.equal(await worker.start(), true);
  await worker.run('/tmp/c.jsx', 2000);
});

test('timeouts and crashes are reported and stop the helper', async t => {
  const slow = new ScriptWorker({ command: helper('') });
  t.after(() => slow.stop());
  await slow.start();
  await assert.rejects(slow.run('/tmp/a.jsx', 50), error => error.timedOut === true);
  assert.equal(slow.child, null);
  const crash = new ScriptWorker({ command: helper('process.exit(3);') });
  await crash.start();
  await assert.rejects(crash.run('/tmp/a.jsx', 2000), /exited \(3\)/);
});

test('a helper that cannot start turns itself off so that single processes take over', async () => {
  const worker = new ScriptWorker({ command: { file: '/nonexistent/helper', args: [] } });
  assert.equal(await worker.start(), false);
  assert.equal(worker.available, false);
});

test('helper commands quote application names', () => {
  assert.ok(workerCommand('darwin', 'Adobe "test"', 120000).args[1].includes('tell application "Adobe \\"test\\"" to do script'));
  assert.ok(Buffer.from(workerCommand('win32', "A'B", 120000).args.at(-1), 'base64').toString('utf16le').includes("'A''B'"));
});

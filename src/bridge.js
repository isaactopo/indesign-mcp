import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, writeFile, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { ScriptWorker, workerCommand } from './worker.js';

const exec = promisify(execFile);
const runtime = await readFile(new URL('./runtime.jsx', import.meta.url), 'utf8');
const library = await readFile(new URL('./library.jsx', import.meta.url), 'utf8');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
// The request never reached InDesign: missing permission, application absent or stopped, or a dispatch script that did not compile.
const NOT_DISPATCHED = new Set([-1743, -600, -10810, -10814, -2740, -2741]);
export const literal = value => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

// `units` fixes the unit of plain numbers, whatever the document rulers show. `source` compiles untrusted-syntax code inside the
// error envelope, so a typo returns an ordinary error instead of an uncertain dispatch failure.
export function buildScript(code, args, output, { undo = true, label = 'MCP operation', units, helpers = false, source = false } = {}) {
  const body = `function (args) {\n${code}\n}`;
  const run = source ? `eval(${literal(`(${body})`)})(${literal(args)})` : `(${body})(${literal(args)})`;
  const mode = undo === 'fast' ? 'FAST_ENTIRE_SCRIPT' : 'ENTIRE_SCRIPT';
  return `(function () {
${runtime}${helpers ? library : ''}
var __output = new File(${literal(output)});
var __response, __preferences = app.scriptPreferences;
var __previous = __preferences.userInteractionLevel, __redraw = __preferences.enableRedraw${units ? ', __units = __preferences.measurementUnit' : ''};
try {
__preferences.userInteractionLevel = UserInteractionLevels.NEVER_INTERACT;
__preferences.enableRedraw = false;
${units ? `__preferences.measurementUnit = MeasurementUnits.${units};\n` : ''}var __run = function () { return ${run}; };
var __value;
${undo ? `app.doScript(function () { __value = __pack(__run(), 0); }, ScriptLanguage.JAVASCRIPT, undefined, UndoModes.${mode}, ${literal(label)});` : '__value = __pack(__run(), 0);'}
__response = {ok:true, value:__value};
} catch (e) {
__response = {ok:false, error:{message:String(e.message || e), number:e.number, line:e.line, fileName:e.fileName}};
} finally {
__preferences.userInteractionLevel = __previous;
__preferences.enableRedraw = __redraw;
${units ? '__preferences.measurementUnit = __units;\n' : ''}}
__output.encoding = 'UTF-8';
if (!__output.open('w')) throw new Error('Cannot open MCP result: ' + __output.error);
try { if (!__output.write(__json(__response))) throw new Error('Cannot write MCP result'); } finally { __output.close(); }
})();`;
}

export function commandFor(platform, app, script, timeout = 120000) {
  if (platform === 'darwin') {
    const target = app ? `application ${literal(app)}` : 'application id "com.adobe.InDesign"';
    return { file: '/usr/bin/osascript', args: ['-e', `with timeout of ${Math.ceil(timeout / 1000) + 30} seconds\ntell ${target}\ndo script (POSIX file ${literal(script)}) language javascript\nend tell\nend timeout`] };
  }
  if (platform === 'win32') {
    const quote = s => "'" + s.replace(/'/g, "''") + "'";
    const source = `$ErrorActionPreference='Stop'; $app=New-Object -ComObject ${quote(app || 'InDesign.Application')}; $source=[IO.File]::ReadAllText(${quote(script)}); $app.DoScript($source,1246973031) | Out-Null`;
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(source, 'utf16le').toString('base64')] };
  }
  throw new Error('The desktop bridge requires macOS or Windows with Adobe InDesign installed.');
}

export class InDesignBridge {
  constructor({ app = process.env.INDESIGN_APP, timeout = Number(process.env.INDESIGN_TIMEOUT_MS || 120000), platform = process.platform, runner = exec, persistent = runner === exec && process.env.INDESIGN_PERSISTENT !== '0', lockWait = Number(process.env.INDESIGN_LOCK_WAIT_MS || 10000) } = {}) {
    if (!Number.isSafeInteger(timeout) || timeout < 1000 || timeout > 3600000) throw new Error('INDESIGN_TIMEOUT_MS must be 1000–3600000.');
    if (!Number.isSafeInteger(lockWait) || lockWait < 0 || lockWait > 600000) throw new Error('INDESIGN_LOCK_WAIT_MS must be 0–600000.');
    this.app = app;
    this.timeout = timeout;
    this.platform = platform;
    this.runner = runner;
    this.lockWait = lockWait;
    this.worker = persistent && ['darwin', 'win32'].includes(platform) ? new ScriptWorker({ command: workerCommand(platform, app, timeout) }) : null;
    this.queue = Promise.resolve();
    const key = createHash('sha256').update(String(process.getuid?.() ?? process.env.USERNAME ?? 'user')).digest('hex').slice(0, 16);
    this.lock = join(platform === 'darwin' ? '/tmp' : tmpdir(), `indesign-mcp-${key}.lock`);
  }

  enqueue(operation) {
    const pending = this.queue.then(operation);
    this.queue = pending.catch(() => {});
    return pending;
  }

  run(code, args = {}, options = {}) {
    return this.enqueue(() => this.execute(code, args, options));
  }

  close() { this.worker?.stop(); }

  async owner() {
    try { return JSON.parse(await readFile(join(this.lock, 'owner.json'), 'utf8')); } catch { return null; }
  }

  async acquire() {
    const deadline = Date.now() + this.lockWait;
    const token = randomUUID();
    for (let delay = 10; ; delay = Math.min(delay * 2, 250)) {
      try { await mkdir(this.lock, { mode: 0o700 }); break; }
      catch (e) {
        if (e.code !== 'EEXIST') throw e;
        // Another live server finishes in its own time. A lock left by a failed or dead owner never clears itself.
        const owner = await this.owner();
        if (owner?.uncertain || (owner && !alive(owner.pid)) || Date.now() + delay > deadline) throw new Error(`Another bridge operation is running, or a timed-out operation needs recovery. Lock: ${this.lock}. Check InDesign, then use indesign_recover to clear this lock safely; do not retry a mutation blindly.`);
        await sleep(delay);
      }
    }
    await this.claim(token);
    return token;
  }

  claim(token, extra = {}) {
    return writeFile(join(this.lock, 'owner.json'), JSON.stringify({ pid: process.pid, token, startedAt: new Date().toISOString(), ...extra }), { mode: 0o600 });
  }

  // InDesign runs one script at a time, so a harmless script that answers proves that the earlier operation has ended.
  recover() {
    return this.enqueue(async () => {
      const owner = await this.owner();
      let locked = true;
      try { await stat(this.lock); } catch (e) { if (e.code !== 'ENOENT') throw e; locked = false; }
      if (!locked) return { recovered: false, reason: 'No lock is present; the bridge is ready.' };
      if (owner && !owner.uncertain && owner.pid !== process.pid && alive(owner.pid)) return { recovered: false, reason: `Process ${owner.pid} is still running an operation started at ${owner.startedAt}.` };
      let documents;
      try { documents = await this.dispatch('return app.documents.length;', {}, { undo: false }); }
      catch (e) { throw new Error(`InDesign did not answer, so the lock was kept: ${e.message}`, { cause: e }); }
      const current = await this.owner();
      if (current?.token !== owner?.token) return { recovered: false, reason: 'Another process took the lock meanwhile; the bridge is in use.' };
      const retired = `${this.lock}-${randomUUID()}`;
      await rename(this.lock, retired);
      await rm(retired, { recursive: true, force: true });
      if (owner?.directory?.startsWith(join(tmpdir(), 'indesign-mcp-'))) await rm(owner.directory, { recursive: true, force: true });
      return { recovered: true, documents, interrupted: owner?.label ?? null, startedAt: owner?.startedAt ?? null, note: 'The interrupted operation may have finished, in full or in part. Inspect the document before repeating it.' };
    });
  }

  async execute(code, args, options) {
    if (Buffer.byteLength(code) + Buffer.byteLength(literal(args)) > 1024 * 1024) throw new Error('Script and arguments exceed 1 MiB.');
    commandFor(this.platform, this.app, '');
    const token = await this.acquire();
    let failure;
    try { return await this.dispatch(code, args, options); }
    catch (e) { failure = e; throw e; }
    finally {
      // Uncertain executions keep their files and lock until indesign_recover shows that InDesign is idle.
      if (failure?.uncertain) await this.claim(token, { uncertain: true, label: options.label, directory: failure.directory }).catch(() => {});
      else await rm(this.lock, { recursive: true, force: true });
    }
  }

  async launch(script) {
    if (this.worker && await this.worker.start()) return this.worker.run(script, this.timeout);
    const command = commandFor(this.platform, this.app, script, this.timeout);
    await this.runner(command.file, command.args, { timeout: this.timeout, maxBuffer: 1024 * 1024, windowsHide: true });
  }

  async dispatch(code, args, options) {
    const directory = await mkdtemp(join(tmpdir(), 'indesign-mcp-'));
    let uncertain = false;
    try {
      const script = join(directory, 'operation.jsx');
      const output = join(directory, 'result.json');
      // InDesign otherwise reads UTF-8 JSX files as MacRoman.
      await writeFile(script, '\uFEFF' + buildScript(code, args, output, options), { mode: 0o600 });
      try { await this.launch(script); }
      catch (e) {
        const detail = e.stderr?.trim() || e.message;
        const number = e.number ?? Number(detail.match(/\((-\d+)\)\s*$/)?.[1]);
        if (!e.killed && !e.timedOut && (NOT_DISPATCHED.has(number) || /80040154/.test(detail))) throw new Error(`InDesign was not reached: ${detail}. Nothing was executed. Check that InDesign is installed and running, and that automation permission is granted.`, { cause: e });
        uncertain = true;
        throw Object.assign(new Error(`InDesign bridge failed: ${detail}. Check that InDesign is installed, running and automation permission is granted. Execution may have started; inspect InDesign before retrying, then use indesign_recover. Recovery lock: ${this.lock}`, { cause: e }), { uncertain, directory });
      }
      let response;
      try {
        if ((await stat(output)).size > 8 * 1024 * 1024) throw Object.assign(new Error('Result exceeds 8 MiB; request fewer objects.'), { finished: true });
        const raw = await readFile(output, 'utf8');
        response = JSON.parse(raw.replace(/^\uFEFF/, ''));
        if (typeof response.ok !== 'boolean') throw new Error('Malformed result envelope.');
      } catch (e) {
        if (e.finished) throw new Error(`${e.message} The operation itself completed; do not repeat a mutation.`);
        uncertain = true;
        throw Object.assign(new Error(`InDesign result could not be read: ${e.message}. Inspect the application before retrying, then use indesign_recover. Recovery lock: ${this.lock}`, { cause: e }), { uncertain, directory });
      }
      if (!response.ok) {
        const error = new Error(`InDesign: ${response.error.message} (line ${response.error.line ?? '?'}, number ${response.error.number ?? '?'})`);
        error.details = response.error;
        throw error;
      }
      return response.value;
    } finally {
      if (!uncertain) await rm(directory, { recursive: true, force: true });
    }
  }
}

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

import { spawn } from 'node:child_process';

const END = '\x1e';
const literal = value => JSON.stringify(value);

// One long-lived helper avoids starting osascript/PowerShell and loading the InDesign scripting dictionary on every call.
export function workerCommand(platform, app, timeout) {
  if (platform === 'darwin') {
    const target = app ? `application ${literal(app)}` : 'application id "com.adobe.InDesign"';
    // The Apple event limit outlasts the bridge timeout so that the bridge, not AppleScript, decides when an operation is uncertain.
    const seconds = Math.ceil(timeout / 1000) + 30;
    const source = `use framework "Foundation"
use scripting additions
property NSString : a reference to current application's NSString
property NSFileHandle : a reference to current application's NSFileHandle
on reply(t)
set s to NSString's stringWithString:(t & (character id 30))
NSFileHandle's fileHandleWithStandardOutput()'s writeData:(s's dataUsingEncoding:4)
end reply
reply("ready")
repeat
set d to NSFileHandle's fileHandleWithStandardInput()'s availableData()
if (d's |length|()) as integer is 0 then exit repeat
set p to ((NSString's alloc()'s initWithData:d encoding:4)'s stringByTrimmingCharactersInSet:(current application's NSCharacterSet's newlineCharacterSet())) as text
try
set f to POSIX file p
with timeout of ${seconds} seconds
tell ${target} to do script f language javascript
end timeout
reply("ok")
on error m number n
reply("error" & tab & n & tab & m)
end try
end repeat`;
    return { file: '/usr/bin/osascript', args: ['-e', source] };
  }
  if (platform === 'win32') {
    const quote = s => "'" + s.replace(/'/g, "''") + "'";
    const source = `$ErrorActionPreference='Stop'
[Console]::InputEncoding=New-Object Text.UTF8Encoding $false
[Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
$end=[string][char]30; $app=$null
function Reply($t){[Console]::Out.Write($t+$end);[Console]::Out.Flush()}
Reply 'ready'
while($null -ne ($p=[Console]::In.ReadLine())){
if($null -eq $app){try{$app=New-Object -ComObject ${quote(app || 'InDesign.Application')}}catch{Reply("error\`t-600\`t"+$_.Exception.Message);continue}}
try{$source=[IO.File]::ReadAllText($p);$app.DoScript($source,1246973031)|Out-Null;Reply 'ok'}catch{$app=$null;Reply("error\`t0\`t"+$_.Exception.Message)}
}`;
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(source, 'utf16le').toString('base64')] };
  }
  throw new Error('The desktop bridge requires macOS or Windows with Adobe InDesign installed.');
}

// Handles one request at a time; the bridge queue guarantees that. `available` turns false when the helper cannot start.
export class ScriptWorker {
  constructor({ command, spawner = spawn, startTimeout = 30000 }) {
    this.command = command;
    this.spawner = spawner;
    this.startTimeout = startTimeout;
    this.available = true;
    this.child = null;
  }

  async start() {
    if (this.child) return true;
    if (!this.available) return false;
    let child;
    try {
      child = this.spawner(this.command.file, this.command.args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      this.attach(child);
      const greeting = await this.receive(this.startTimeout);
      if (greeting !== 'ready') throw new Error(`Unexpected greeting: ${greeting}`);
      return true;
    } catch {
      // Nothing was dispatched yet, so the caller can safely use a one-shot process instead.
      this.available = false;
      this.stop();
      return false;
    }
  }

  attach(child) {
    this.child = child;
    this.buffer = '';
    this.stderr = '';
    this.failure = null;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { this.buffer += chunk; this.flush(); });
    child.stderr.on('data', chunk => { this.stderr = (this.stderr + chunk).slice(-4096); });
    child.stdin.on('error', () => {});
    const gone = message => { if (this.child !== child) return; this.child = null; this.failure = new Error(message); this.flush(); };
    child.on('error', error => gone(error.message));
    child.on('exit', code => gone(`Script helper exited (${code}). ${this.stderr.trim()}`.trim()));
    // The helper must never keep a finished server alive. It exits by itself when its input closes.
    child.unref();
    for (const stream of [child.stdin, child.stdout, child.stderr]) stream.unref?.();
  }

  flush() {
    if (!this.waiter) return;
    const end = this.buffer.indexOf(END);
    if (end >= 0) {
      const message = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      this.waiter.resolve(message);
    } else if (this.failure) this.waiter.reject(this.failure);
  }

  receive(timeout) {
    return new Promise((resolve, reject) => {
      const finish = handler => value => { clearTimeout(timer); this.waiter = null; handler(value); };
      const timer = setTimeout(() => this.waiter.reject(Object.assign(new Error(`Timed out after ${timeout} ms`), { timedOut: true })), timeout);
      this.waiter = { resolve: finish(resolve), reject: finish(reject) };
      this.flush();
    });
  }

  async run(script, timeout) {
    this.buffer = '';
    const child = this.child;
    child.stdin.write(`${script}\n`);
    let reply;
    try { reply = await this.receive(timeout); }
    catch (error) { this.stop(); throw error; }
    if (reply === 'ok') return;
    this.stop();
    const [, number, ...message] = reply.split('\t');
    throw Object.assign(new Error(message.join('\t') || reply), { number: Number(number) });
  }

  stop() {
    const child = this.child;
    this.child = null;
    if (!child) return;
    try { child.stdin.end(); child.kill(); } catch { /* already gone */ }
  }
}

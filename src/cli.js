#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { InDesignBridge } from './bridge.js';
import { createServer } from './server.js';
import { createHttpApp } from './http.js';
import { fileURLToPath } from 'node:url';

async function main() {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--help', '--http', '--doctor', '--config'].includes(arg)) || args.length > 1) throw new Error('Use one of --help, --http, --doctor, --config, or no argument for stdio.');
  if (args.includes('--help')) {
    console.log('indesign-mcp [--http | --doctor | --config]\nDefault: MCP over stdio. --http: authenticated HTTP on 127.0.0.1:3030.\n--doctor: check the live InDesign scripting connection. --config: print client configurations.\nSee README.md for environment variables and ChatGPT OAuth setup.');
    return;
  }
  if (args.includes('--config')) {
    const command = process.execPath, script = fileURLToPath(import.meta.url);
    console.log(JSON.stringify({ claudeDesktop: { mcpServers: { indesign: { command, args: [script] } } }, opencode: { $schema: 'https://opencode.ai/config.json', mcp: { servers: { indesign: { type: 'local', command: [command, script], timeout: { execution: 180000 } } } } } }, null, 2));
    return;
  }
  const bridge = new InDesignBridge();
  if (args.includes('--doctor')) {
    console.log(JSON.stringify(await bridge.run('return {name:app.name,version:app.version,documents:app.documents.length,os:$.os};', {}, { undo: false }), null, 2));
    bridge.close();
    return;
  }
  if (args.includes('--http')) {
    const port = Number(process.env.PORT || 3030);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be 1–65535.');
    const app = createHttpApp(bridge, { publicUrl: process.env.INDESIGN_MCP_PUBLIC_URL, password: process.env.INDESIGN_MCP_PASSWORD, token: process.env.INDESIGN_MCP_TOKEN });
    const listener = app.listen(port, '127.0.0.1', () => console.error(`InDesign MCP listening on http://127.0.0.1:${port}/mcp (${process.env.INDESIGN_MCP_PUBLIC_URL ? 'OAuth' : 'bearer authentication'})`));
    listener.on('error', error => { console.error(error.message); process.exitCode = 1; });
    const shutdown = () => { listener.close(); listener.closeIdleConnections(); bridge.close(); };
    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } else {
    const server = createServer(bridge);
    const transport = new StdioServerTransport();
    await server.connect(transport);
    server.server.onclose = () => bridge.close();
    process.once('SIGINT', () => { bridge.close(); server.close().catch(() => {}); });
    process.once('SIGTERM', () => { bridge.close(); server.close().catch(() => {}); });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

test('official MCP client discovers tools, resources and prompts, calls tools and validates inputs', async t => {
  const calls = [];
  const server = createServer({ run: async (...args) => { calls.push(args); return { version: 'test' }; } });
  const client = new Client({ name: 'test-client', version: '1' });
  const [left, right] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(left), client.connect(right)]);
  t.after(async () => { await client.close(); await server.close(); });
  const { tools } = await client.listTools();
  assert.equal(tools.length, 46);
  assert.equal(tools.find(tool => tool.name === 'indesign_execute_script').annotations.destructiveHint, true);
  assert.equal(tools.find(tool => tool.name === 'indesign_inspect').annotations.readOnlyHint, false);
  assert.ok((await client.readResource({ uri: 'indesign://guide' })).contents[0].text.includes('ExtendScript'));
  assert.equal((await client.listPrompts()).prompts.length, 1);
  const result = await client.callTool({ name: 'indesign_status', arguments: {} });
  assert.deepEqual(result.structuredContent, { result: { version: 'test' } });
  await client.callTool({ name: 'indesign_call', arguments: { target: 'app', method: 'undo', arguments: [] } });
  assert.equal(calls.at(-1)[1].undo, true);
  const invalid = await client.callTool({ name: 'indesign_call', arguments: { method: 'x();alert(1)' } });
  assert.equal(invalid.isError, true);
  assert.equal(calls.length, 2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { request } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpApp } from '../src/http.js';
import { OwnerOAuthProvider } from '../src/auth.js';

const password = 'this-is-a-test-password-with-32-characters';
const publicUrl = 'https://indesign.example.com';
const bridge = { run: async () => ({ version: 'test' }) };
async function listen(t, options) {
  const app = createHttpApp(bridge, options);
  const listener = await new Promise((resolve, reject) => { const server = app.listen(0, '127.0.0.1', error => error ? reject(error) : resolve(server)); });
  t.after(() => new Promise((resolve, reject) => { listener.close(error => error ? reject(error) : resolve()); listener.closeAllConnections(); }));
  return `http://127.0.0.1:${listener.address().port}`;
}
const form = values => ({ method: 'POST', body: new URLSearchParams(values), redirect: 'manual' });

test('HTTP refuses missing auth, hostile origins and host headers; official client connects with bearer token', async t => {
  const url = await listen(t, { token: password });
  assert.equal((await fetch(`${url}/mcp`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${url}/health`, { headers: { Origin: 'https://attacker.test' } })).status, 403);
  const hostileHostStatus = await new Promise((resolve, reject) => { const req = request(`${url}/health`, { headers: { Host: 'attacker.test' } }, res => { res.resume(); resolve(res.statusCode); }); req.on('error', reject); req.end(); });
  assert.equal(hostileHostStatus, 403);
  const client = new Client({ name: 'http-test', version: '1' });
  const transport = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${password}` } } });
  await client.connect(transport);
  t.after(() => client.close());
  assert.equal((await client.listTools()).tools.length, 46);
  assert.deepEqual((await client.callTool({ name: 'indesign_status', arguments: {} })).structuredContent.result, { version: 'test' });
});

test('OAuth discovery, registration, owner consent, PKCE, resource binding, refresh and revocation', async t => {
  const url = await listen(t, { publicUrl, password });
  const metadata = await (await fetch(`${url}/.well-known/oauth-authorization-server`)).json();
  assert.deepEqual(metadata.code_challenge_methods_supported, ['S256']);
  const resource = await (await fetch(`${url}/.well-known/oauth-protected-resource/mcp`)).json();
  assert.equal(resource.resource, `${publicUrl}/mcp`);
  const registration = await fetch(`${url}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: '<script>test</script>', redirect_uris: ['https://client.example/callback'], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
  assert.equal(registration.status, 201);
  const client = await registration.json();
  const verifier = 'a'.repeat(64);
  const query = new URLSearchParams({ client_id: client.client_id, redirect_uri: client.redirect_uris[0], response_type: 'code', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', scope: 'indesign', state: 'test-state', resource: `${publicUrl}/mcp` });
  const consent = await fetch(`${url}/authorize?${query}`);
  const html = await consent.text();
  assert.equal(consent.status, 200);
  assert.ok(html.includes('&lt;script&gt;test&lt;/script&gt;'));
  const request = html.match(/name="request" value="([^"]+)"/)[1];
  assert.equal((await fetch(`${url}/approve`, form({ request, password: 'wrong' }))).status, 403);
  const approved = await fetch(`${url}/approve`, form({ request, password }));
  assert.equal(approved.status, 303);
  const redirect = new URL(approved.headers.get('location'));
  assert.equal(redirect.searchParams.get('state'), 'test-state');
  const exchange = { grant_type: 'authorization_code', client_id: client.client_id, code: redirect.searchParams.get('code'), redirect_uri: client.redirect_uris[0], code_verifier: verifier, resource: `${publicUrl}/mcp` };
  const badPkce = await fetch(`${url}/token`, form({ ...exchange, code_verifier: 'b'.repeat(64) }));
  assert.equal(badPkce.status, 400);
  const badResource = await fetch(`${url}/token`, form({ ...exchange, resource: 'https://attacker.test/mcp' }));
  assert.equal(badResource.status, 400);
  const response = await fetch(`${url}/token`, form(exchange));
  assert.equal(response.status, 200);
  const tokens = await response.json();
  assert.ok(tokens.access_token && tokens.refresh_token);
  assert.equal((await fetch(`${url}/token`, form(exchange))).status, 400);
  const mcp = new Client({ name: 'oauth-test', version: '1' });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${tokens.access_token}` } } }));
  t.after(() => mcp.close());
  assert.equal((await mcp.listTools()).tools.length, 46);
  const refresh = { grant_type: 'refresh_token', client_id: client.client_id, refresh_token: tokens.refresh_token, resource: `${publicUrl}/mcp` };
  const renewed = await (await fetch(`${url}/token`, form(refresh))).json();
  assert.ok(renewed.access_token && renewed.refresh_token !== tokens.refresh_token);
  assert.equal((await fetch(`${url}/token`, form(refresh))).status, 400);
  assert.equal((await fetch(`${url}/revoke`, form({ client_id: client.client_id, token: renewed.refresh_token }))).status, 200);
  assert.equal((await fetch(`${url}/mcp`, { method: 'POST', headers: { Authorization: `Bearer ${tokens.access_token}` } })).status, 401);
});

test('OAuth credentials expire, clients cannot exchange each other grants and redirects are constrained', async () => {
  let now = 1000;
  const provider = new OwnerOAuthProvider({ password, publicUrl, now: () => now });
  assert.throws(() => provider.clientsStore.registerClient({ redirect_uris: ['http://attacker.test/callback'] }), /HTTPS/);
  const client = provider.clientsStore.registerClient({ redirect_uris: ['https://client.example/callback'] });
  const other = provider.clientsStore.registerClient({ redirect_uris: ['https://client.example/callback'] });
  const tokens = provider.issue(client.client_id, ['indesign']);
  await assert.rejects(provider.exchangeRefreshToken(other, tokens.refresh_token), /Invalid refresh/);
  await assert.rejects(provider.exchangeRefreshToken(client, tokens.refresh_token, ['admin']), /scope/);
  now += 3600001;
  await assert.rejects(provider.verifyAccessToken(tokens.access_token), /expired/);
  now += 7 * 86400000;
  await assert.rejects(provider.exchangeRefreshToken(client, tokens.refresh_token), /Invalid refresh/);
  assert.throws(() => createHttpApp(bridge, { publicUrl: 'http://example.com', password }), /HTTPS/);
  assert.throws(() => createHttpApp(bridge, {}), /HTTP requires/);
});

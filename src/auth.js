import { randomBytes, timingSafeEqual } from 'node:crypto';
import { InvalidGrantError, InvalidTokenError, InvalidScopeError, InvalidTargetError, InvalidClientMetadataError } from '@modelcontextprotocol/sdk/server/auth/errors.js';

const secret = () => randomBytes(32).toString('base64url');
const escape = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function equalSecret(a, b) {
  const left = Buffer.from(a), right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Personal, single-owner OAuth server. Restarting it invalidates clients and grants.
export class OwnerOAuthProvider {
  constructor({ password, publicUrl, now = () => Date.now() }) {
    if (!password || password.length < 32) throw new Error('INDESIGN_MCP_PASSWORD must contain at least 32 characters.');
    this.password = password;
    this.publicUrl = new URL(publicUrl);
    this.resource = new URL('/mcp', this.publicUrl).href;
    this.now = now;
    this.clients = new Map();
    this.pending = new Map();
    this.codes = new Map();
    this.tokens = new Map();
    this.clientsStore = {
      getClient: id => this.clients.get(id),
      registerClient: client => {
        if (this.clients.size >= 1000) throw new InvalidClientMetadataError('Client limit reached; restart the server.');
        for (const redirect of client.redirect_uris) {
          const url = new URL(redirect);
          if (url.hash || url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new InvalidClientMetadataError('Redirects require HTTPS or loopback HTTP, without fragments or credentials.');
        }
        const registered = { ...client, client_id: secret(), client_id_issued_at: Math.floor(this.now() / 1000) };
        this.clients.set(registered.client_id, registered);
        return registered;
      }
    };
  }

  prune() {
    for (const map of [this.pending, this.codes, this.tokens]) for (const [key, value] of map) if (value.expires <= this.now()) map.delete(key);
  }
  validate(resource, scopes) {
    if (resource && resource.href !== this.resource) throw new InvalidTargetError('This grant only authorizes the InDesign MCP resource.');
    if (scopes?.some(scope => scope !== 'indesign')) throw new InvalidScopeError('Only the indesign scope is supported.');
  }
  async authorize(client, params, res) {
    this.prune();
    this.validate(params.resource, params.scopes);
    if (this.pending.size >= 1000) throw new InvalidGrantError('Too many pending authorizations.');
    const request = secret();
    this.pending.set(request, { client, params, expires: this.now() + 300000 });
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Authorize InDesign access</title><h1>Authorize InDesign access</h1><p>Client: ${escape(client.client_name || 'Unnamed client')}</p><p>Callback: ${escape(params.redirectUri)}</p><p>This grants full scripting access to InDesign and files accessible to it. Enter your server owner password only if you started this connection.</p><form method="post" action="/approve"><input type="hidden" name="request" value="${request}"><label>Server owner password <input type="password" name="password" required autocomplete="current-password"></label><button type="submit">Authorize access</button></form></html>`);
  }
  approve(request, password) {
    this.prune();
    const pending = this.pending.get(request);
    if (!equalSecret(password, this.password) || !pending) throw new InvalidGrantError('Invalid password or expired authorization.');
    this.pending.delete(request);
    const code = secret();
    this.codes.set(code, { ...pending, expires: this.now() + 60000 });
    const url = new URL(pending.params.redirectUri);
    url.searchParams.set('code', code);
    if (pending.params.state !== undefined) url.searchParams.set('state', pending.params.state);
    return url.href;
  }
  code(client, code) {
    this.prune();
    const entry = this.codes.get(code);
    if (!entry || entry.client.client_id !== client.client_id) throw new InvalidGrantError('Invalid authorization code.');
    return entry;
  }
  async challengeForAuthorizationCode(client, code) { return this.code(client, code).params.codeChallenge; }
  issue(clientId, scopes, grant = secret()) {
    this.prune();
    if (this.tokens.size >= 10000) throw new InvalidGrantError('Token limit reached.');
    const access = secret(), refresh = secret();
    const data = { clientId, scopes, grant, resource: new URL(this.resource) };
    this.tokens.set(access, { ...data, kind: 'access', expires: this.now() + 3600000 });
    this.tokens.set(refresh, { ...data, kind: 'refresh', expires: this.now() + 7 * 86400000 });
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600, scope: scopes.join(' ') };
  }
  async exchangeAuthorizationCode(client, code, _verifier, redirectUri, resource) {
    const entry = this.code(client, code);
    this.validate(resource, entry.params.scopes);
    if (redirectUri !== entry.params.redirectUri) throw new InvalidGrantError('Redirect URI mismatch.');
    this.codes.delete(code);
    return this.issue(client.client_id, entry.params.scopes?.length ? entry.params.scopes : ['indesign']);
  }
  async exchangeRefreshToken(client, token, scopes, resource) {
    this.prune();
    const entry = this.tokens.get(token);
    if (!entry || entry.kind !== 'refresh' || entry.clientId !== client.client_id) throw new InvalidGrantError('Invalid refresh token.');
    this.validate(resource, scopes);
    if (scopes?.some(scope => !entry.scopes.includes(scope))) throw new InvalidScopeError('Scope escalation refused.');
    this.tokens.delete(token);
    return this.issue(client.client_id, scopes || entry.scopes, entry.grant);
  }
  async verifyAccessToken(token) {
    this.prune();
    const entry = this.tokens.get(token);
    if (!entry || entry.kind !== 'access') throw new InvalidTokenError('Invalid or expired access token.');
    return { token, clientId: entry.clientId, scopes: entry.scopes, expiresAt: Math.floor(entry.expires / 1000), resource: entry.resource };
  }
  async revokeToken(client, { token }) {
    const entry = this.tokens.get(token);
    if (entry?.clientId === client.client_id) for (const [key, value] of this.tokens) if (value.grant === entry.grant) this.tokens.delete(key);
  }
}

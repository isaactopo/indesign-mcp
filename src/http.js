import express from 'express';
import { hostHeaderValidation } from '@modelcontextprotocol/sdk/server/middleware/hostHeaderValidation.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { OwnerOAuthProvider, equalSecret } from './auth.js';
import { createServer } from './server.js';

export function createHttpApp(bridge, { publicUrl, password, token } = {}) {
  let url;
  if (publicUrl) {
    url = new URL(publicUrl);
    if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash || url.username || url.password) throw new Error('INDESIGN_MCP_PUBLIC_URL must be an HTTPS origin, e.g. https://indesign.example.com');
  } else if (!token || token.length < 32) throw new Error('HTTP requires INDESIGN_MCP_TOKEN (32+ characters), or PUBLIC_URL and PASSWORD for OAuth.');
  const hosts = ['127.0.0.1', 'localhost', '[::1]', ...(url ? [url.hostname] : [])];
  const app = express();
  app.use(hostHeaderValidation(hosts));
  app.use(express.json({ limit: '2mb' }));
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const origin = req.get('origin');
    if (origin && origin !== url?.origin && origin !== `http://${req.get('host')}`) return res.status(403).json({ error: 'Origin not allowed' });
    next();
  });
  if (url) {
    const provider = new OwnerOAuthProvider({ password, publicUrl });
    app.use(mcpAuthRouter({ provider, issuerUrl: url, resourceServerUrl: new URL('/mcp', url), scopesSupported: ['indesign'], resourceName: 'Adobe InDesign desktop' }));
    // A global limit also protects a loopback server reached through a reverse proxy.
    let attempts = 0, reset = 0;
    app.post('/approve', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (Date.now() > reset) { attempts = 0; reset = Date.now() + 60000; }
      if (++attempts > 5) return res.status(429).send('Too many attempts. Try again in one minute.');
      try { res.redirect(303, provider.approve(String(req.body?.request || ''), String(req.body?.password || ''))); }
      catch { res.status(403).send('Invalid password or expired authorization. Restart the connection to try again.'); }
    });
    app.use('/mcp', requireBearerAuth({ verifier: provider, resourceMetadataUrl: new URL('/.well-known/oauth-protected-resource/mcp', url).href, expectedResource: new URL('/mcp', url) }));
  } else {
    app.use('/mcp', (req, res, next) => {
      if (!equalSecret(req.get('authorization') || '', `Bearer ${token}`)) {
        res.setHeader('WWW-Authenticate', 'Bearer');
        return res.status(401).json({ error: 'Authentication required' });
      }
      next();
    });
  }
  app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'indesign-mcp' }));
  app.post('/mcp', async (req, res) => {
    const server = createServer(bridge);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    let closed = false;
    const close = async () => { if (closed) return; closed = true; await transport.close(); await server.close(); };
    res.on('close', () => { close().catch(() => {}); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP HTTP request failed:', error.message);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal server error' } });
      await close();
    }
  });
  app.all('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Use POST with stateless Streamable HTTP.' } }));
  return app;
}

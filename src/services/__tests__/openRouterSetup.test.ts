import http from 'node:http';
import { expect, it } from 'vitest';
import { createOpenRouterSetupHandler } from '../../../scripts/vertice-openrouter-setup.mjs';

it('checks the local session and the key before saving only to OpenCode', async () => {
  const testKey = 'sk-or-v1-isolated-test-key-not-a-real-credential';
  const savedKeys: string[] = [];
  let validationStatus = 401;
  const handle = createOpenRouterSetupHandler({
    fetchFn: async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/api/auth/status') {
        return Response.json({ is_authenticated: true });
      }
      return Response.json({ data: { is_management_key: false } }, {
        status: validationStatus,
      });
    },
    useOpenCode: async (action: (
      request: (path: string, options?: RequestInit) => Promise<Response>,
    ) => Promise<unknown>) =>
      action(async (path, options) => {
        if (path === '/doc') {
          return Response.json({ paths: { '/auth/{providerID}': { put: {} } } });
        }
        expect(path).toBe('/auth/openrouter');
        expect(options?.method).toBe('PUT');
        const body = JSON.parse(String(options?.body));
        expect(body.type).toBe('api');
        savedKeys.push(body.key);
        return Response.json(true);
      }),
  });
  const server = http.createServer((req, res) => {
    if (!handle(req, res, 'http://127.0.0.1:25828')) res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test address');
  const origin = `http://127.0.0.1:${address.port}`;
  const route = `${origin}/__vertice_local/setup/openrouter`;
  const submit = (headers: Record<string, string>) =>
    fetch(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ key: testKey }),
    });

  try {
    const localHeaders = { Cookie: 'session=test', Origin: origin };
    expect((await submit({ Origin: origin })).status).toBe(403);
    expect((await submit({ ...localHeaders, Origin: 'https://foreign.example' })).status)
      .toBe(403);
    expect((await submit({ Cookie: 'session=test' })).status).toBe(403);
    const capability = await fetch(route, { headers: { Cookie: 'session=test' } });
    expect(await capability.json()).toEqual({ available: true });

    expect((await submit(localHeaders)).status).toBe(422);
    expect(savedKeys).toEqual([]);
    validationStatus = 200;
    const success = await submit(localHeaders);
    expect(success.status).toBe(200);
    expect(success.headers.get('cache-control')).toBe('no-store');
    expect(await success.json()).toEqual({ ok: true });
    expect(savedKeys).toEqual([testKey]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import readline from 'node:readline';
import { isLoopbackRemoteAddress } from './vertice-folder-picker.mjs';

const ROUTE = '/__vertice_local/setup/openrouter';
const MAX_BODY_BYTES = 1024;
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;
const OPENROUTER_KEY_ENDPOINT = 'https://openrouter.ai/api/v1/key';
const OPEN_CODE_AUTH_PATH = '/auth/openrouter';

function waitForOpenCodeAddress(child) {
  return new Promise((resolve, reject) => {
    const lines = readline.createInterface({ input: child.stdout });
    const timer = setTimeout(() => finish(new Error('Startup timeout')), 12_000);

    function finish(error, address) {
      clearTimeout(timer);
      lines.close();
      child.stdout.resume();
      if (error) reject(error);
      else resolve(address);
    }

    child.once('error', finish);
    child.once('close', () => finish(new Error('OpenCode exited')));
    lines.on('line', (line) => {
      const match = /^opencode server listening on (http:\/\/127\.0\.0\.1:\d+)\s*$/.exec(line);
      if (match) finish(null, match[1]);
    });
  });
}

async function withLocalOpenCode(action, env = process.env) {
  const password = randomBytes(32).toString('hex');
  const executable = process.platform === 'win32' ? 'opencode.exe' : 'opencode';
  const child = spawn(executable, ['serve', '--hostname', '127.0.0.1', '--port', '0', '--pure'], {
    cwd: os.homedir(),
    env: {
      ...env,
      OPENCODE_SERVER_USERNAME: 'vertice',
      OPENCODE_SERVER_PASSWORD: password,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
    windowsHide: true,
  });

  const closed = new Promise((resolve) => child.once('close', resolve));
  try {
    const address = await waitForOpenCodeAddress(child);
    const publicProbe = await fetch(`${address}/global/health`, {
      redirect: 'error',
      signal: AbortSignal.timeout(4_000),
    });
    if (publicProbe.status !== 401) {
      throw new Error('OpenCode local server authentication was not enforced');
    }
    const authorization = `Basic ${Buffer.from(`vertice:${password}`).toString('base64')}`;
    return await action((pathname, options = {}) =>
      fetch(`${address}${pathname}`, {
        ...options,
        headers: { ...options.headers, authorization },
        redirect: 'error',
        signal: AbortSignal.timeout(6_000),
      }),
    );
  } finally {
    child.kill();
    await closed;
  }
}

async function supportsCredentialSetup(useOpenCode) {
  return await useOpenCode(async (request) => {
    const response = await request('/doc');
    if (!response.ok) return false;
    const definition = await response.json();
    return Boolean(definition?.paths?.['/auth/{providerID}']?.put);
  });
}

export async function saveOpenCodeOpenRouterKey(key, useOpenCode = withLocalOpenCode) {
  return await useOpenCode(async (request) => {
    const response = await request(OPEN_CODE_AUTH_PATH, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'api', key }),
    });
    return response.ok && (await response.json()) === true;
  });
}

function isSameLocalOrigin(req) {
  const { host, origin } = req.headers;
  const site = req.headers['sec-fetch-site'];
  return (
    isLoopbackRemoteAddress(req.socket.remoteAddress) &&
    LOCAL_HOST.test(host ?? '') &&
    (!site || site === 'same-origin') &&
    (!origin ? req.method === 'GET' : origin === `http://${host}` || origin === `https://${host}`)
  );
}

async function hasCoreSession(req, proxyTarget, fetchFn) {
  if (!req.headers.cookie) return false;
  try {
    const target = new URL('/api/auth/status', proxyTarget);
    if (!LOCAL_HOST.test(target.host) || !['http:', 'https:'].includes(target.protocol)) {
      return false;
    }
    const response = await fetchFn(target, {
      headers: { cookie: req.headers.cookie },
      redirect: 'error',
      signal: AbortSignal.timeout(4_000),
    });
    return response.ok && (await response.json()).is_authenticated === true;
  } catch {
    return false;
  }
}

async function readKey(req) {
  const contentType = req.headers['content-type']?.split(';')[0].trim();
  if (contentType !== 'application/json' || Number(req.headers['content-length']) > MAX_BODY_BYTES) {
    return undefined;
  }

  let bytes = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > MAX_BODY_BYTES) return undefined;
    chunks.push(chunk);
  }
  const { key } = JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
  const clean = typeof key === 'string' ? key.trim() : '';
  return /^sk-or-v1-[a-z0-9_-]{16,256}$/i.test(clean) ? clean : undefined;
}

function json(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(data));
}

export function createOpenRouterSetupHandler({
  fetchFn = fetch,
  useOpenCode = withLocalOpenCode,
} = {}) {
  let checking;
  let saving = false;

  return function handleOpenRouterSetup(req, res, proxyTarget) {
    if (req.url !== ROUTE) return false;
    void (async () => {
      if (!isSameLocalOrigin(req) || !(await hasCoreSession(req, proxyTarget, fetchFn))) {
        json(res, 403, { error: 'Autentique no AionCore local para configurar o OpenCode.' });
        return;
      }
      if (req.method === 'GET') {
        checking ??= supportsCredentialSetup(useOpenCode)
          .catch(() => false)
          .finally(() => { checking = undefined; });
        json(res, 200, { available: await checking });
        return;
      }
      if (req.method !== 'POST') {
        json(res, 405, { error: 'Método não permitido.' });
        return;
      }
      const key = await readKey(req).catch(() => undefined);
      if (!key) {
        json(res, 400, { error: 'Informe uma chave de API do OpenRouter.' });
        return;
      }
      if (saving) {
        json(res, 409, { error: 'Já existe uma configuração em andamento.' });
        return;
      }

      saving = true;
      try {
        const validation = await fetchFn(OPENROUTER_KEY_ENDPOINT, {
          headers: { Authorization: `Bearer ${key}` },
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        if (validation.status === 401 || validation.status === 403) {
          json(res, 422, { error: 'O OpenRouter recusou a chave. Confira se está ativa.' });
          return;
        }
        if (!validation.ok) {
          json(res, 502, { error: 'O OpenRouter não conseguiu validar a chave agora.' });
          return;
        }
        const { data } = await validation.json();
        if (!data || data.is_management_key || data.is_provisioning_key) {
          json(res, 422, { error: 'Use uma chave de API para modelos, criada na página de chaves do OpenRouter.' });
          return;
        }
        let saved = false;
        try {
          saved = await saveOpenCodeOpenRouterKey(key, useOpenCode);
        } catch {
          // Do not expose child process output or error bodies.
        }
        if (!saved) {
          json(res, 502, { error: 'O OpenCode não confirmou o salvamento. Confira a instalação da CLI.' });
          return;
        }
        json(res, 200, { ok: true });
      } catch {
        json(res, 502, { error: 'Não foi possível validar a chave com o OpenRouter agora.' });
      } finally {
        saving = false;
      }
    })().catch(() => {
      if (!res.headersSent) json(res, 500, { error: 'Não foi possível concluir a configuração.' });
    });
    return true;
  };
}

export const handleOpenRouterSetup = createOpenRouterSetupHandler();

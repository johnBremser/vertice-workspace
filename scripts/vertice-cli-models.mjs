import { execFile, spawn } from 'node:child_process';
import os from 'node:os';
import readline from 'node:readline';
import { promisify } from 'node:util';
import { isLoopbackRemoteAddress } from './vertice-folder-picker.mjs';

const runFile = promisify(execFile);
const ROUTE = '/__vertice_local/cli-models/';
const TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;
const MAX_MODELS = 2_000;
const inflight = new Map();

function executable(name) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

function normalizeModels(models) {
  const result = new Map();
  for (const model of models) {
    const id = typeof model.id === 'string' ? model.id.trim() : '';
    if (!/^[a-z0-9][a-z0-9_./:\[\]=+-]{0,159}$/i.test(id) || result.has(id)) {
      continue;
    }
    const label = typeof model.label === 'string'
      ? model.label.trim().slice(0, 200) || id
      : id;
    result.set(id, { id, label, reasoningEfforts: model.reasoningEfforts });
    if (result.size >= MAX_MODELS) break;
  }
  return [...result.values()];
}

async function readAntigravityModels() {
  const { stdout } = await runFile(executable('agy'), ['models'], {
    cwd: os.homedir(),
    windowsHide: true,
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  return normalizeModels(
    stdout.split(/\r?\n/).flatMap((line) => {
      const [id, label] = line.split('\t');
      return id && label ? [{ id, label }] : [];
    }),
  );
}

async function readOpenCodeModels() {
  const { stdout } = await runFile(executable('opencode'), ['models'], {
    cwd: os.homedir(),
    windowsHide: true,
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  return normalizeModels(
    stdout.split(/\r?\n/).flatMap((line) => {
      const id = line.trim();
      return id.includes('/') ? [{ id, label: id }] : [];
    }),
  );
}

function readCodexModels() {
  return new Promise((resolve, reject) => {
    const child = spawn(executable('codex'), ['app-server'], {
      cwd: os.homedir(),
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    const lines = readline.createInterface({ input: child.stdout });
    const models = [];
    let requestId = 1;
    let receivedBytes = 0;
    let settled = false;

    function finish(error) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      lines.close();
      child.stdin.destroy();
      child.kill();
      if (error) reject(error);
      else resolve(normalizeModels(models));
    }

    function send(message) {
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
    }

    function requestPage(cursor) {
      requestId += 1;
      send({
        id: requestId,
        method: 'model/list',
        params: { limit: 100, includeHidden: false, ...(cursor ? { cursor } : {}) },
      });
    }

    const timer = setTimeout(() => finish(new Error('Tempo de consulta excedido.')), TIMEOUT_MS);
    child.once('error', finish);
    child.stdin.once('error', finish);
    child.once('close', () => finish(new Error('Codex encerrou antes de listar modelos.')));
    child.stdout.on('data', (chunk) => {
      receivedBytes += chunk.length;
      if (receivedBytes > MAX_OUTPUT_BYTES) {
        finish(new Error('Catálogo excedeu o limite de leitura.'));
      }
    });
    lines.on('line', (line) => {
      if (settled) return;
      let message;
      try {
        message = JSON.parse(line);
      } catch {
        return;
      }
      if (message?.id !== requestId) return;
      if (message.error) {
        finish(new Error('Codex recusou a consulta de modelos.'));
        return;
      }
      if (requestId === 1) {
        send({ method: 'initialized' });
        requestPage();
        return;
      }
      if (!Array.isArray(message.result?.data)) {
        finish(new Error('Resposta de catálogo inválida.'));
        return;
      }
      for (const item of message.result.data) {
        if (!item || item.hidden) continue;
        models.push({
          id: item.model || item.id,
          label: item.displayName,
          reasoningEfforts: Array.isArray(item.supportedReasoningEfforts)
            ? item.supportedReasoningEfforts
                .map((effort) => effort?.reasoningEffort)
                .filter((effort) => typeof effort === 'string')
            : undefined,
        });
      }
      if (typeof message.result.nextCursor === 'string' && requestId <= 5) {
        requestPage(message.result.nextCursor);
        return;
      }
      finish();
    });
    send({
      id: requestId,
      method: 'initialize',
      params: {
        clientInfo: { name: 'vertice_workspace', title: 'Vértice Workspace', version: '0.4.0' },
      },
    });
  });
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(body));
}

function isLocalCatalogRequest(req) {
  if (!isLoopbackRemoteAddress(req.socket.remoteAddress)) return false;
  if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(req.headers.host ?? '')) {
    return false;
  }
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
    return false;
  }
  const { origin } = req.headers;
  return !origin || origin === `http://${req.headers.host}` || origin === `https://${req.headers.host}`;
}

export function handleLocalCliModelRequest(req, res) {
  if (!req.url?.startsWith(ROUTE)) return false;

  const provider = req.url.slice(ROUTE.length);
  const load =
    provider === 'codex' ? readCodexModels
      : provider === 'antigravity' ? readAntigravityModels
        : provider === 'opencode' ? readOpenCodeModels
          : undefined;
  if (!isLocalCatalogRequest(req)) {
    sendJson(res, 403, { error: 'Disponível somente na origem local do Vértice.' });
  } else if (req.method !== 'GET') {
    sendJson(res, 405, { error: 'Método não permitido.' });
  } else if (!load) {
    sendJson(res, 404, { error: 'Catálogo de CLI não disponível.' });
  } else {
    let pending = inflight.get(provider);
    if (!pending) {
      pending = load().finally(() => inflight.delete(provider));
      inflight.set(provider, pending);
    }
    void pending.then(
      (models) => sendJson(res, 200, { models }),
      () => sendJson(res, 503, { error: 'A CLI local não respondeu à consulta de modelos.' }),
    );
  }
  return true;
}

import { useState, type FormEvent } from 'react';

const SETUP_URL = '/__vertice_local/setup/openrouter';
const BUTTON_STYLE =
  'rounded-md border border-[var(--border-strong)] px-2.5 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] disabled:opacity-50';

export function OpenRouterSetup({
  onConfigured,
}: {
  onConfigured: () => Promise<void>;
}) {
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function showSetup() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(SETUP_URL, {
        cache: 'no-store',
        signal: AbortSignal.timeout(24_000),
      });
      const body = await response.json();
      if (!response.ok || body.available !== true) throw new Error();
      setShowForm(true);
    } catch {
      setMessage('Configuração direta indisponível. Use /connect no OpenCode ou inicie pelo launcher do Vértice.');
    } finally {
      setBusy(false);
    }
  }

  async function saveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const key = new FormData(form).get('openrouterApiKey');
    form.reset();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(SETUP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key }),
        signal: AbortSignal.timeout(38_000),
      });
      const body = await response.json();
      if (!response.ok || body.ok !== true) {
        setMessage(body.error || 'Não foi possível configurar o OpenCode.');
        return;
      }
      setShowForm(false);
      setMessage('Chave salva pelo OpenCode. O catálogo será sincronizado.');
      void onConfigured();
    } catch {
      setMessage('Não foi possível confirmar o salvamento da chave.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-2 border-t border-[var(--border-hairline)] pt-2">
      {showForm ? (
        <form onSubmit={(event) => void saveKey(event)} className="space-y-2">
          <label className="block font-medium text-[var(--text-primary)]">
            Chave de API do OpenRouter
            <input
              type="password"
              name="openrouterApiKey"
              autoComplete="off"
              spellCheck={false}
              maxLength={265}
              required
              className="mt-1 block w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5"
            />
          </label>
          <p className="text-[var(--text-secondary)]">
            O OpenCode salva a chave no perfil local e substitui a chave anterior
            desse provedor, se houver.{' '}
            <a
              href="https://openrouter.ai/settings/keys"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Criar chave no OpenRouter
            </a>
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={BUTTON_STYLE}>
              {busy ? 'Validando chave…' : 'Salvar no OpenCode'}
            </button>
            <button
              type="button"
              disabled={busy}
              className={BUTTON_STYLE}
              onClick={() => {
                setShowForm(false);
                setMessage('');
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void showSetup()}
          className={BUTTON_STYLE}
        >
          {busy ? 'Verificando OpenCode…' : 'Conectar OpenRouter'}
        </button>
      )}
      <p role="status" className="text-[var(--text-secondary)]">{message}</p>
    </div>
  );
}

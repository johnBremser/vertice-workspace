import providers from '../../config/agent-setup.json';
import type { ConnectionAdapterConfig } from '../../domain/types';
import { OpenRouterSetup } from './OpenRouterSetup';

function providerStatus(
  connections: ConnectionAdapterConfig[],
  providerId: string,
) {
  const matches = connections.filter(
    (connection) =>
      connection.mode === 'aion_core' &&
      connection.catalogLoaded &&
      connection.backendId === providerId,
  );
  if (matches.some((connection) => connection.executableStatus === 'verified')) {
    return 'CLI detectada pelo AionCore';
  }
  if (matches.some((connection) => connection.executableStatus === 'missing')) {
    return 'CLI não detectada pelo AionCore';
  }
  if (matches.length === 0 && connections.some((connection) => connection.catalogLoaded)) {
    return 'Não apareceu no catálogo do AionCore';
  }
  return 'Aguardando verificação no catálogo';
}

export function AgentSetupSection({
  connections,
  localSessionAuthenticated,
  refreshCatalog,
}: {
  connections: ConnectionAdapterConfig[];
  localSessionAuthenticated: boolean;
  refreshCatalog: () => Promise<void>;
}) {
  const hasOpenCode = connections.some(
    (connection) =>
      connection.backendId === 'opencode' &&
      connection.catalogLoaded &&
      connection.executableStatus === 'verified',
  );
  return (
    <section
      aria-labelledby="settings-agent-setup-title"
      className="space-y-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
    >
      <div>
        <h2
          id="settings-agent-setup-title"
          className="text-sm font-semibold text-[var(--text-primary)]"
        >
          Encontrar ou instalar um agente
        </h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Basta conectar um agente para começar. No Windows,{' '}
          <strong>Configurar Agentes.cmd</strong> procura as CLIs e abre o login
          ou o guia oficial de instalação do agente escolhido.
        </p>
      </div>

      <ul className="grid gap-2 sm:grid-cols-2">
        {providers.map((provider) => (
          <li
            key={provider.id}
            className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-[var(--text-primary)]">{provider.name}</strong>
              <a
                href={provider.installUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-[var(--border-strong)] px-2.5 py-1 text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                Instalar {provider.name}
              </a>
            </div>
            <p className="mt-1 text-[var(--text-secondary)]">
              {providerStatus(connections, provider.id)}
            </p>
            <p className="mt-1 text-[var(--text-muted)]">{provider.connectHelp}</p>
            {provider.id === 'opencode' && localSessionAuthenticated && hasOpenCode && (
              <OpenRouterSetup onConfigured={refreshCatalog} />
            )}
          </li>
        ))}
      </ul>

      <p className="text-xs text-[var(--text-secondary)]">
        Depois da instalação ou do login, reinicie o Vértice e use{' '}
        <strong>Sincronizar catálogo</strong>. Para usar a rota gratuita do
        OpenRouter, conecte sua conta pelo OpenCode. Depois de sincronizar,
        selecione <code>openrouter/openrouter/free</code> se o catálogo mostrar
        essa opção.
      </p>
    </section>
  );
}

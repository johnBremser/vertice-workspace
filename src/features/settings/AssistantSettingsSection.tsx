import { Bot, Sparkles } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useAssistantModelSelection } from '../assistant/useAssistantModelSelection';
import { useWorkspace } from '../workspace/WorkspaceContext';

export function AssistantSettingsSection() {
  const {
    assistantState,
    assistantEligibleConnections,
    configureVerticeAssistant,
    updateVerticeAssistantPreferences,
    clearVerticeAssistantHistory,
    setAssistantOpen,
    setAssistantTab,
  } = useWorkspace();

  const { connection, models, model, selectConnection, selectModel } =
    useAssistantModelSelection(assistantEligibleConnections, assistantState.config);
  const savedDiagnostics =
    assistantState.config?.includeLiveDiagnostics ?? true;
  const savedSource =
    assistantState.config?.includeSourceContext ?? true;
  const [includeDiagnostics, setIncludeDiagnostics] = useState(
    savedDiagnostics,
  );
  const [includeSource, setIncludeSource] = useState(
    savedSource,
  );

  useEffect(() => {
    setIncludeDiagnostics(savedDiagnostics);
    setIncludeSource(savedSource);
  }, [savedDiagnostics, savedSource]);

  const hasConfig = Boolean(assistantState.config?.connectionId);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!connection || !model) return;
    await configureVerticeAssistant({
      connectionId: connection.id,
      modelExternalId: model.externalId,
      modelDisplayName: model.displayName,
      includeLiveDiagnostics: includeDiagnostics,
      includeSourceContext: includeSource,
    });
  };

  return (
    <section
      aria-labelledby="settings-assistant-title"
      className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2
              id="settings-assistant-title"
              className="text-sm font-semibold text-[var(--text-primary)]"
            >
              Assistente Flutuante &amp; Base de Conhecimento
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Escolha um provedor e um modelo para o Assistente Vértice. Quando disponível,
            a opção Padrão do provedor usa o modelo definido na CLI.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setAssistantTab(
              assistantEligibleConnections.length > 0 ? 'chat' : 'kb',
            );
            setAssistantOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          <span>Abrir Assistente Flutuante</span>
        </button>
      </div>

      {assistantEligibleConnections.length === 0 ? (
        <div className="mt-4 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-secondary)]">
          Nenhuma conexão disponível para o Assistente. Autentique no AionCore
          e use <strong>Sincronizar catálogo</strong>. O guia offline está disponível
          no botão flutuante.
        </div>
      ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"
        >
          <label className="block text-xs text-[var(--text-secondary)]">
            Conexão do Assistente
            <select
              value={connection?.id ?? ''}
              onChange={(e) => selectConnection(e.target.value)}
              className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {assistantEligibleConnections.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.displayName}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs text-[var(--text-secondary)]">
            Modelo do Assistente
            <select
              value={model?.externalId ?? ''}
              onChange={(e) => selectModel(e.target.value)}
              className="mt-1 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-2 text-xs text-[var(--text-primary)]"
            >
              {models.map((m) => (
                <option key={m.externalId} value={m.externalId}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>

          <div className="sm:col-span-2 flex flex-wrap gap-4 text-xs text-[var(--text-primary)]">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeDiagnostics}
                onChange={(e) => {
                  setIncludeDiagnostics(e.target.checked);
                  if (hasConfig) {
                    updateVerticeAssistantPreferences({
                      includeLiveDiagnostics: e.target.checked,
                    });
                  }
                }}
                className="accent-[var(--accent)]"
              />
              <span>Incluir diagnóstico ao vivo (sem segredos)</span>
            </label>

            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={includeSource}
                onChange={(e) => {
                  setIncludeSource(e.target.checked);
                  if (hasConfig) {
                    updateVerticeAssistantPreferences({
                      includeSourceContext: e.target.checked,
                    });
                  }
                }}
                className="accent-[var(--accent)]"
              />
              <span>Incluir trechos do código-fonte local (somente leitura)</span>
            </label>
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-[var(--text-muted)]">
              {assistantState.config
                ? `Ativo: ${assistantState.config.modelDisplayName}${assistantState.config.externalTeamId ? ` (team=${assistantState.config.externalTeamId})` : ''}`
                : 'Nenhum modelo selecionado como Assistente ainda.'}
            </span>

            <div className="flex items-center gap-2">
              {assistantState.messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => void clearVerticeAssistantHistory()}
                  className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Limpar histórico
                </button>
              )}
              <button
                type="submit"
                disabled={
                  !connection || !model || assistantState.status === 'configuring'
                }
                className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {assistantState.status === 'configuring'
                  ? 'Configurando...'
                  : hasConfig
                    ? 'Atualizar Assistente'
                    : 'Selecionar como Assistente'}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}

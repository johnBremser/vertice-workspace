import type { ConnectionAdapterConfig } from './types';

export const ASSISTANT_DEFAULT_MODEL_ID = '__vertice_provider_default__';
export const ASSISTANT_DEFAULT_MODEL_NAME = 'Padrão do provedor';

export function getCoreDefaultAssistantModel(
  connection: ConnectionAdapterConfig,
): string | undefined {
  if (
    !connection.configured ||
    connection.coreTeamSelectable === false ||
    connection.executableStatus !== 'verified'
  ) {
    return undefined;
  }

  // AionCore v0.2.2 leaves the model flag unset for Antigravity with an empty ID.
  if (connection.backendId === 'antigravity') return '';
  if (connection.backendId === 'codex') return 'default';
  return undefined;
}

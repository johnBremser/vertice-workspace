import { extractAvailableModelOptions } from './aionCoreDtos';

export type LocalCliModelProvider = 'codex' | 'antigravity' | 'opencode';

export function isLocalCliModelProvider(
  backendId: string,
): backendId is LocalCliModelProvider {
  return backendId === 'codex' || backendId === 'antigravity' || backendId === 'opencode';
}

export async function readLocalCliModels(backendId: LocalCliModelProvider) {
  if (globalThis.window === undefined) return [];

  try {
    const response = await fetch(`/__vertice_local/cli-models/${backendId}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(17_000),
    });
    if (!response.ok) return [];
    const body = await response.json();
    return extractAvailableModelOptions(body?.models);
  } catch {
    return [];
  }
}

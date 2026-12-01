import { useEffect, useState } from 'react';
import {
  ASSISTANT_DEFAULT_MODEL_ID,
  ASSISTANT_DEFAULT_MODEL_NAME,
  getCoreDefaultAssistantModel,
} from '../../domain/assistantModels';
import type {
  ConnectionAdapterConfig,
  VerticeAssistantConfig,
} from '../../domain/types';

interface ModelSelection {
  connectionId: string;
  modelId?: string;
}

export function useAssistantModelSelection(
  connections: ConnectionAdapterConfig[],
  config: VerticeAssistantConfig | undefined,
) {
  const savedConnectionId = config?.connectionId;
  const savedModelId = config?.modelExternalId;
  const [draft, setDraft] = useState<ModelSelection | null>(null);

  useEffect(() => {
    setDraft(null);
  }, [savedConnectionId, savedModelId]);

  const connection =
    connections.find((item) => item.id === draft?.connectionId) ??
    connections.find((item) => item.id === savedConnectionId) ??
    connections[0];
  const models = (connection?.availableModels ?? [])
    .filter((item) => item.confirmed)
    .map(({ externalId, displayName }) => ({ externalId, displayName }));
  if (connection && getCoreDefaultAssistantModel(connection) !== undefined) {
    models.push({
      externalId: ASSISTANT_DEFAULT_MODEL_ID,
      displayName: ASSISTANT_DEFAULT_MODEL_NAME,
    });
  }
  const draftModelId =
    draft?.connectionId === connection?.id ? draft?.modelId : undefined;
  const model =
    models.find((item) => item.externalId === draftModelId) ??
    (connection?.id === savedConnectionId
      ? models.find((item) => item.externalId === savedModelId)
      : undefined) ??
    models[0];

  return {
    connection,
    models,
    model,
    selectConnection: (connectionId: string) => setDraft({ connectionId }),
    selectModel: (modelId: string) => {
      if (connection) {
        setDraft({ connectionId: connection.id, modelId });
      }
    },
  };
}

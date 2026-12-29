import { Client, Connection } from '@temporalio/client';
import {
  TEMPORAL_START_DEADLINE_MS,
  WORKFLOW_EXECUTION_TIMEOUT_MS,
  WORKFLOW_ID_PREFIX
} from '../shared/constants';
import type { SearchInput, WorkflowResult } from '../shared/types';
import type { searchHotelsWorkflow } from '../temporal/workflows';

export interface SearchWorkflowHandle {
  result(): Promise<WorkflowResult>;
  cancel(): Promise<unknown>;
}

export interface TemporalGateway {
  startSearch(input: SearchInput): Promise<SearchWorkflowHandle>;
  close(): Promise<void>;
}

export interface TemporalClientConfig {
  address: string;
  namespace: string;
  taskQueue: string;
}

export function createTemporalGateway(cfg: TemporalClientConfig): TemporalGateway {
  let connection: Connection | null = null;
  let client: Client | null = null;

  async function getClient(): Promise<Client> {
    if (client) return client;

    // Connect lazily and only cache on success so the API recovers when Temporal comes back.
    const newConnection = await Connection.connect({ address: cfg.address });
    connection = newConnection;
    client = new Client({ connection: newConnection, namespace: cfg.namespace });
    return client;
  }

  function resetConnection(): void {
    const oldConnection = connection;
    connection = null;
    client = null;
    if (oldConnection) {
      oldConnection.close().catch(() => {});
    }
  }

  return {
    async startSearch(input: SearchInput): Promise<SearchWorkflowHandle> {
      const temporalClient = await getClient();
      const deadline = Date.now() + TEMPORAL_START_DEADLINE_MS;

      try {
        const handle = await temporalClient.connection.withDeadline(deadline, () =>
          temporalClient.workflow.start<typeof searchHotelsWorkflow>('searchHotelsWorkflow', {
            taskQueue: cfg.taskQueue,
            workflowId: `${WORKFLOW_ID_PREFIX}${input.requestId}`,
            args: [input],
            workflowExecutionTimeout: WORKFLOW_EXECUTION_TIMEOUT_MS
          })
        );
        return handle;
      } catch (err) {
        // Clear cached client on transport errors so the next request reconnects cleanly.
        if (isConnectionLikeError(err)) {
          resetConnection();
        }
        throw err;
      }
    },

    async close(): Promise<void> {
      resetConnection();
    }
  };
}

function isConnectionLikeError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  const code = (err as { code: unknown }).code;
  // gRPC UNAVAILABLE = 14, DEADLINE_EXCEEDED = 4.
  return code === 14 || code === 4;
}

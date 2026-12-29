import {
  ApplicationFailure,
  CancellationScope,
  proxyActivities
} from '@temporalio/workflow';
import {
  ALL_SUPPLIERS_FAILED_TYPE,
  ATTEMPT_TIMEOUT_MS,
  HEARTBEAT_TIMEOUT_MS,
  NO_HOTELS_MESSAGE,
  RETRY_BACKOFF_COEFFICIENT,
  RETRY_INITIAL_INTERVAL_MS,
  RETRY_MAX_ATTEMPTS,
  SUPPLIERS,
  SUPPLIER_BUDGET_MS
} from '../shared/constants';
import type { SearchInput, SupplierId, SupplierOutcome, WorkflowResult } from '../shared/types';
// Import activities as types only so no Node.js or HTTP code enters the workflow bundle.
import type { createActivities } from './activities';
import { selectCheapest } from './selectCheapest';

type Activities = ReturnType<typeof createActivities>;

const { fetchSupplierHotels } = proxyActivities<Activities>({
  // Max time allowed for a single attempt; keeps a hung call from consuming the worker slot forever.
  startToCloseTimeout: ATTEMPT_TIMEOUT_MS,
  // Worker must send heartbeats regularly so Temporal can detect dead workers and deliver cancellation.
  heartbeatTimeout: HEARTBEAT_TIMEOUT_MS,
  retry: {
    // 500 ms -> 1000 ms backoff fits up to 3 quick attempts inside the 5 s supplier budget.
    initialInterval: RETRY_INITIAL_INTERVAL_MS,
    backoffCoefficient: RETRY_BACKOFF_COEFFICIENT,
    maximumAttempts: RETRY_MAX_ATTEMPTS
  }
});

async function callSupplier(supplier: SupplierId, input: SearchInput): Promise<SupplierOutcome> {
  try {
    // Caps the TOTAL wait per supplier (including retries and backoff) at 5 s.
    const hotels = await CancellationScope.withTimeout(SUPPLIER_BUDGET_MS, () =>
      fetchSupplierHotels(supplier, input)
    );
    return { supplier, ok: true, hotels };
  } catch (err) {
    // A user cancel must stop the workflow; it must not be counted as a supplier failure.
    if (CancellationScope.current().consideredCancelled) throw err;
    return { supplier, ok: false };
  }
}

export async function searchHotelsWorkflow(input: SearchInput): Promise<WorkflowResult> {
  // Run all suppliers in parallel; each callSupplier catches its own failure so siblings keep running.
  const outcomes = await Promise.all(
    SUPPLIERS.map((supplier) => callSupplier(supplier, input))
  );

  const failedSuppliers = outcomes.filter((o) => !o.ok).map((o) => o.supplier);
  const succeededCount = outcomes.length - failedSuppliers.length;

  if (succeededCount === 0) {
    // Non-retryable because retrying the whole workflow would repeat already-exhausted supplier retries.
    throw ApplicationFailure.nonRetryable(
      'All hotel suppliers failed to respond',
      ALL_SUPPLIERS_FAILED_TYPE
    );
  }

  const cheapest = selectCheapest(outcomes);
  if (cheapest === null) {
    return { status: 'no_hotels', message: NO_HOTELS_MESSAGE, failedSuppliers };
  }

  return { status: 'ok', hotel: cheapest, failedSuppliers };
}

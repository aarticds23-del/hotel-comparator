import path from 'path';
import { ApplicationFailure, Context } from '@temporalio/activity';
import { WorkflowFailedError } from '@temporalio/client';
import {
  ApplicationFailure as CommonApplicationFailure,
  CancelledFailure
} from '@temporalio/common';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import { ALL_SUPPLIERS_FAILED_TYPE, HEARTBEAT_INTERVAL_MS } from '../src/shared/constants';
import type { Hotel, SearchInput, SupplierId } from '../src/shared/types';
import { searchHotelsWorkflow } from '../src/temporal/workflows';

const BASE_INPUT: SearchInput = {
  requestId: '11111111-1111-4111-8111-111111111111',
  city: 'Delhi',
  checkIn: '2027-01-10',
  checkOut: '2027-01-12',
  scenario: { SupplierA: 'ok', SupplierB: 'ok' }
};

function makeSlowActivity(onCancel: () => void) {
  return async (): Promise<Hotel[]> => {
    const context = Context.current();
    context.heartbeat('waiting');
    const timer = setInterval(() => context.heartbeat('waiting'), HEARTBEAT_INTERVAL_MS);
    try {
      // context.cancelled rejects with CancelledFailure when cancellation arrives.
      await context.cancelled;
      return [];
    } catch (err) {
      onCancel();
      throw err;
    } finally {
      clearInterval(timer);
    }
  };
}

const WORKFLOW_BUNDLE_PATH = path.join(__dirname, '..', 'dist', 'workflow-bundle.js');

describe('searchHotelsWorkflow scenarios', () => {
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    testEnv = await TestWorkflowEnvironment.createTimeSkipping();
  });

  afterAll(async () => {
    await testEnv?.teardown();
  });

  async function runWithMock(
    fetchSupplierHotels: (supplier: SupplierId, input: SearchInput) => Promise<Hotel[]>,
    workflowIdSuffix: string
  ) {
    const taskQueue = `test-${workflowIdSuffix}`;
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle: { codePath: WORKFLOW_BUNDLE_PATH },
      activities: { fetchSupplierHotels }
    });

    return worker.runUntil(
      testEnv.client.workflow.execute(searchHotelsWorkflow, {
        taskQueue,
        workflowId: `wf-${workflowIdSuffix}-${Date.now()}`,
        args: [BASE_INPUT]
      })
    );
  }

  it('1. Supplier A cheaper -> returns A', async () => {
    const result = await runWithMock(async (supplier) => {
      return supplier === 'SupplierA'
        ? [{ hotelId: 'A1', name: 'Hotel A', price: 3500 }]
        : [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'a-cheaper');

    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'A1', name: 'Hotel A', price: 3500, supplier: 'SupplierA' },
      failedSuppliers: []
    });
  });

  it('2. Supplier B cheaper -> returns B', async () => {
    const result = await runWithMock(async (supplier) => {
      return supplier === 'SupplierA'
        ? [{ hotelId: 'A1', name: 'Hotel A', price: 4500 }]
        : [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'b-cheaper');

    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: []
    });
  });

  it('3. Both return same rate -> A (also when B resolves first)', async () => {
    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') {
        await new Promise((resolve) => setTimeout(resolve, 150));
        return [{ hotelId: 'A1', name: 'Hotel A', price: 4000 }];
      }
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4000 }];
    }, 'tie');

    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'A1', name: 'Hotel A', price: 4000, supplier: 'SupplierA' },
      failedSuppliers: []
    });
  });

  it('4. Supplier A fails, B succeeds -> B', async () => {
    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') {
        throw ApplicationFailure.nonRetryable('A down');
      }
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'a-fails');

    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: ['SupplierA']
    });
  });

  it('5. Both fail -> ALL_SUPPLIERS_FAILED', async () => {
    let caught: unknown;
    try {
      await runWithMock(async () => {
        throw ApplicationFailure.nonRetryable('supplier down');
      }, 'both-fail');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(WorkflowFailedError);
    const cause = (caught as WorkflowFailedError).cause;
    expect(cause).toBeInstanceOf(CommonApplicationFailure);
    expect((cause as CommonApplicationFailure).type).toBe(ALL_SUPPLIERS_FAILED_TYPE);
  });

  it('6. One returns empty -> uses the other (both directions)', async () => {
    const onlyB = await runWithMock(async (supplier) => {
      return supplier === 'SupplierA' ? [] : [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'a-empty');
    expect(onlyB).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: []
    });

    const onlyA = await runWithMock(async (supplier) => {
      return supplier === 'SupplierB' ? [] : [{ hotelId: 'A1', name: 'Hotel A', price: 4500 }];
    }, 'b-empty');
    expect(onlyA).toEqual({
      status: 'ok',
      hotel: { hotelId: 'A1', name: 'Hotel A', price: 4500, supplier: 'SupplierA' },
      failedSuppliers: []
    });
  });

  it('7. Both return empty -> "No hotels found"', async () => {
    const result = await runWithMock(async () => [], 'both-empty');
    expect(result).toEqual({
      status: 'no_hotels',
      message: 'No hotels found',
      failedSuppliers: []
    });
  });

  it('8. One supplier takes >5s -> slow activity is cancelled, other result returned', async () => {
    let slowCancelled = false;
    const slow = makeSlowActivity(() => {
      slowCancelled = true;
    });

    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') return slow();
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'one-slow');

    expect(slowCancelled).toBe(true);
    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: ['SupplierA']
    });
  });

  it('9. Supplier A fails 2x before success -> succeeds on attempt 3', async () => {
    let attemptsA = 0;

    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') {
        attemptsA += 1;
        if (attemptsA <= 2) {
          throw new Error(`Transient error ${attemptsA}`);
        }
        return [{ hotelId: 'A1', name: 'Hotel A', price: 3500 }];
      }
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'flaky-a');

    expect(attemptsA).toBe(3);
    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'A1', name: 'Hotel A', price: 3500, supplier: 'SupplierA' },
      failedSuppliers: []
    });
  });

  it('10. User cancels mid-way -> workflow ends Cancelled and both activities observe cancellation', async () => {
    const cancelledSuppliers: SupplierId[] = [];
    let bothStartedResolve!: () => void;
    const started = new Set<SupplierId>();
    const bothStarted = new Promise<void>((resolve) => {
      bothStartedResolve = resolve;
    });

    const taskQueue = 'test-user-cancel';
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle: { codePath: WORKFLOW_BUNDLE_PATH },
      activities: {
        fetchSupplierHotels: async (supplier: SupplierId) => {
          started.add(supplier);
          if (started.size === 2) bothStartedResolve();
          return makeSlowActivity(() => cancelledSuppliers.push(supplier))();
        }
      }
    });

    await worker.runUntil(async () => {
      const handle = await testEnv.client.workflow.start(searchHotelsWorkflow, {
        taskQueue,
        workflowId: `wf-cancel-${Date.now()}`,
        args: [BASE_INPUT]
      });

      await bothStarted;
      await handle.cancel();

      let caught: unknown;
      try {
        await handle.result();
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(WorkflowFailedError);
      expect((caught as WorkflowFailedError).cause).toBeInstanceOf(CancelledFailure);
      const description = await handle.describe();
      expect(description.status.name).toBe('CANCELLED');
    });

    expect(cancelledSuppliers.sort()).toEqual(['SupplierA', 'SupplierB']);
  });

  it('empty + failed returns no_hotels with failed supplier listed (both directions)', async () => {
    const aEmptyBFail = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') return [];
      throw ApplicationFailure.nonRetryable('B down');
    }, 'a-empty-b-fail');

    expect(aEmptyBFail).toEqual({
      status: 'no_hotels',
      message: 'No hotels found',
      failedSuppliers: ['SupplierB']
    });

    const aFailBEmpty = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') throw ApplicationFailure.nonRetryable('A down');
      return [];
    }, 'a-fail-b-empty');

    expect(aFailBEmpty).toEqual({
      status: 'no_hotels',
      message: 'No hotels found',
      failedSuppliers: ['SupplierA']
    });
  });

  it('both suppliers time out -> ALL_SUPPLIERS_FAILED and both observe cancellation', async () => {
    const cancelled: SupplierId[] = [];
    let caught: unknown;

    try {
      await runWithMock(async (supplier) => {
        return makeSlowActivity(() => cancelled.push(supplier))();
      }, 'both-timeout');
    } catch (err) {
      caught = err;
    }

    expect(cancelled.sort()).toEqual(['SupplierA', 'SupplierB']);
    expect(caught).toBeInstanceOf(WorkflowFailedError);
    expect(((caught as WorkflowFailedError).cause as CommonApplicationFailure).type).toBe(
      ALL_SUPPLIERS_FAILED_TYPE
    );
  });

  it('fails 3 times (retries exhausted) -> supplier marked failed', async () => {
    let attemptsA = 0;

    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') {
        attemptsA += 1;
        throw new Error(`Always fails ${attemptsA}`);
      }
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'retries-exhausted');

    expect(attemptsA).toBe(3);
    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: ['SupplierA']
    });
  });

  it('non-retryable error is attempted once only', async () => {
    let attemptsA = 0;

    const result = await runWithMock(async (supplier) => {
      if (supplier === 'SupplierA') {
        attemptsA += 1;
        throw ApplicationFailure.nonRetryable('Bad request', 'SUPPLIER_BAD_REQUEST');
      }
      return [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }];
    }, 'non-retryable-once');

    expect(attemptsA).toBe(1);
    expect(result).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Hotel B', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: ['SupplierA']
    });
  });
});

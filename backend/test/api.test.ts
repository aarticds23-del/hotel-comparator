import http from 'http';
import { status as grpcStatus } from '@grpc/grpc-js';
import {
  ServiceError,
  WorkflowExecutionAlreadyStartedError,
  WorkflowFailedError
} from '@temporalio/client';
import { ApplicationFailure, RetryState, TimeoutFailure } from '@temporalio/common';
import request from 'supertest';
import { createApp } from '../src/api/app';
import type { SearchWorkflowHandle, TemporalGateway } from '../src/api/temporalClient';
import { ALL_SUPPLIERS_FAILED_TYPE } from '../src/shared/constants';
import type { SearchInput } from '../src/shared/types';

const FRONTEND_ORIGIN = 'http://localhost:5173';
const VALID_REQUEST = {
  requestId: '11111111-1111-4111-8111-111111111111',
  city: 'Delhi',
  checkIn: '2027-01-10',
  checkOut: '2027-01-12'
};

function createFakeGateway(
  startImpl: (input: SearchInput) => Promise<SearchWorkflowHandle>
): TemporalGateway {
  return {
    startSearch: jest.fn(startImpl),
    close: jest.fn(async () => {})
  };
}

describe('POST /api/search-hotels API', () => {
  it('returns 200 with best hotel when found', async () => {
    const gateway = createFakeGateway(async () => ({
      result: async () => ({
        status: 'ok',
        hotel: { hotelId: 'B1', name: 'Capital Courtyard', price: 4200, supplier: 'SupplierB' },
        failedSuppliers: []
      }),
      cancel: async () => {}
    }));
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app)
      .post('/api/search-hotels')
      .set('Origin', FRONTEND_ORIGIN)
      .send(VALID_REQUEST);

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(FRONTEND_ORIGIN);
    expect(res.body).toEqual({
      status: 'ok',
      hotel: { hotelId: 'B1', name: 'Capital Courtyard', price: 4200, supplier: 'SupplierB' },
      failedSuppliers: []
    });
  });

  it('returns 200 with no_hotels status', async () => {
    const gateway = createFakeGateway(async () => ({
      result: async () => ({ status: 'no_hotels', message: 'No hotels found', failedSuppliers: [] }),
      cancel: async () => {}
    }));
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'no_hotels', message: 'No hotels found', failedSuppliers: [] });
  });

  it('returns 400 on invalid input with field details', async () => {
    const gateway = createFakeGateway(async () => {
      throw new Error('should not be called');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send({ ...VALID_REQUEST, city: '' });
    expect(res.status).toBe(400);
    expect(res.body.status).toBe('error');
    expect(res.body.fields.city).toBeDefined();
  });

  it('returns 400 on malformed JSON body', async () => {
    const gateway = createFakeGateway(async () => {
      throw new Error('should not be called');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app)
      .post('/api/search-hotels')
      .set('Content-Type', 'application/json')
      .send('{ invalid json');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ status: 'error', message: 'Malformed JSON body' });
  });

  it('returns 400 on oversized JSON body', async () => {
    const gateway = createFakeGateway(async () => {
      throw new Error('should not be called');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app)
      .post('/api/search-hotels')
      .send({ ...VALID_REQUEST, city: 'a'.repeat(20_000) });

    expect(res.status).toBe(400);
    expect(res.body.status).toBe('error');
  });

  it('returns JSON 404 on unknown route', async () => {
    const gateway = createFakeGateway(async () => {
      throw new Error('should not be called');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).get('/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ status: 'error', message: 'Route not found' });
  });

  it('returns 409 when workflow with same requestId is already running', async () => {
    const gateway = createFakeGateway(async () => {
      throw new WorkflowExecutionAlreadyStartedError('already started', 'wf-id', 'searchHotelsWorkflow');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(409);
    expect(res.body.status).toBe('error');
  });

  it('returns 502 on ALL_SUPPLIERS_FAILED', async () => {
    const cause = ApplicationFailure.nonRetryable('all failed', ALL_SUPPLIERS_FAILED_TYPE);
    const gateway = createFakeGateway(async () => ({
      result: async () => {
        throw new WorkflowFailedError('failed', cause, RetryState.NON_RETRYABLE_FAILURE);
      },
      cancel: async () => {}
    }));
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(502);
    expect(res.body.status).toBe('error');
  });

  it('returns 503 when Temporal server is unreachable', async () => {
    const grpcErr = Object.assign(new Error('connect ECONNREFUSED'), {
      code: grpcStatus.UNAVAILABLE,
      details: 'connect ECONNREFUSED',
      metadata: {}
    });
    const gateway = createFakeGateway(async () => {
      throw new ServiceError('Temporal unavailable', { cause: grpcErr });
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('error');
  });

  it('returns 504 on workflow timeout', async () => {
    const cause = new TimeoutFailure('Execution timed out', undefined, 'START_TO_CLOSE');
    const gateway = createFakeGateway(async () => ({
      result: async () => {
        throw new WorkflowFailedError('timed out', cause, RetryState.TIMEOUT);
      },
      cancel: async () => {}
    }));
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(504);
    expect(res.body.status).toBe('error');
  });

  it('returns 500 without leaking stack traces on unexpected error', async () => {
    const gateway = createFakeGateway(async () => {
      throw new Error('secret internal detail');
    });
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });

    const res = await request(app).post('/api/search-hotels').send(VALID_REQUEST);
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ status: 'error', message: 'Internal server error' });
    expect(JSON.stringify(res.body)).not.toContain('secret internal detail');
  });

  it('cancels workflow when client disconnects mid-request', async () => {
    let cancelCalled!: () => void;
    const cancelPromise = new Promise<void>((resolve) => {
      cancelCalled = resolve;
    });
    const cancelMock = jest.fn(async () => {
      cancelCalled();
    });

    const gateway = createFakeGateway(async () => ({
      result: () => new Promise(() => {}),
      cancel: cancelMock
    }));
    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };

    try {
      const req = http.request({
        hostname: '127.0.0.1',
        port: address.port,
        path: '/api/search-hotels',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      req.on('error', () => {});
      req.write(JSON.stringify(VALID_REQUEST));
      req.end();

      await new Promise((resolve) => setTimeout(resolve, 100));
      req.destroy();

      await Promise.race([
        cancelPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('cancel not called')), 2000))
      ]);
      expect(cancelMock).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('cancels workflow if client disconnects before startSearch resolves', async () => {
    let resolveStart!: (handle: SearchWorkflowHandle) => void;
    const cancelMock = jest.fn(async () => {});
    const gateway = createFakeGateway(
      () =>
        new Promise<SearchWorkflowHandle>((resolve) => {
          resolveStart = resolve;
        })
    );

    const app = createApp({ temporal: gateway, frontendOrigin: FRONTEND_ORIGIN, enableScenarios: true });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as { port: number };

    try {
      const req = http.request({
        hostname: '127.0.0.1',
        port: address.port,
        path: '/api/search-hotels',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      req.on('error', () => {});
      req.write(JSON.stringify(VALID_REQUEST));
      req.end();

      await new Promise((resolve) => setTimeout(resolve, 100));
      req.destroy();
      await new Promise((resolve) => setTimeout(resolve, 50));

      resolveStart({
        result: () => new Promise(() => {}),
        cancel: cancelMock
      });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(cancelMock).toHaveBeenCalledTimes(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

import http from 'http';
import type { AddressInfo } from 'net';
import { ApplicationFailure, CancelledFailure } from '@temporalio/activity';
import { MockActivityEnvironment } from '@temporalio/testing';
import type { SearchInput } from '../src/shared/types';
import { createActivities } from '../src/temporal/activities';

const SAMPLE_INPUT: SearchInput = {
  requestId: '11111111-1111-4111-8111-111111111111',
  city: 'Delhi',
  checkIn: '2027-01-10',
  checkOut: '2027-01-12',
  scenario: { SupplierA: 'ok', SupplierB: 'ok' }
};

describe('fetchSupplierHotels activity', () => {
  let server: http.Server;
  let baseUrl: string;
  let handler: (req: http.IncomingMessage, res: http.ServerResponse) => void;

  beforeAll(async () => {
    server = http.createServer((req, res) => handler(req, res));
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('returns valid hotels and emits heartbeats', async () => {
    handler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ hotelId: 'A1', name: 'Test Inn', price: 4500 }]));
    };

    const env = new MockActivityEnvironment();
    const heartbeats: unknown[] = [];
    env.on('heartbeat', (details) => heartbeats.push(details));

    const { fetchSupplierHotels } = createActivities(baseUrl);
    const hotels = await env.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT);

    expect(hotels).toEqual([{ hotelId: 'A1', name: 'Test Inn', price: 4500 }]);
    expect(heartbeats.length).toBeGreaterThanOrEqual(1);
  });

  it('throws retryable errors on HTTP 500, 408, and 429', async () => {
    const { fetchSupplierHotels } = createActivities(baseUrl);

    for (const status of [500, 408, 429]) {
      handler = (_req, res) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'temporary' }));
      };

      const env = new MockActivityEnvironment();
      let caught: unknown;
      try {
        await env.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(Error);
      expect(caught instanceof ApplicationFailure && caught.nonRetryable).toBe(false);
    }
  });

  it('throws non-retryable ApplicationFailure on HTTP 400', async () => {
    handler = (_req, res) => {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'bad request' }));
    };

    const env = new MockActivityEnvironment();
    const { fetchSupplierHotels } = createActivities(baseUrl);

    let caught: unknown;
    try {
      await env.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApplicationFailure);
    expect((caught as ApplicationFailure).nonRetryable).toBe(true);
  });

  it('throws retryable error on malformed JSON or non-array body', async () => {
    const { fetchSupplierHotels } = createActivities(baseUrl);

    for (const body of ['not-json{', JSON.stringify({ not: 'an array' })]) {
      handler = (_req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(body);
      };

      const env = new MockActivityEnvironment();
      await expect(env.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT)).rejects.toThrow();
    }
  });

  it('drops invalid items and fails if a non-empty array has zero valid items', async () => {
    const { fetchSupplierHotels } = createActivities(baseUrl);

    handler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify([
          { hotelId: '', name: 'Missing id', price: 1000 },
          { hotelId: 'BAD2', name: 'Bad price', price: -5 },
          { hotelId: 'OK1', name: 'Valid Hotel', price: 3200 }
        ])
      );
    };

    const env1 = new MockActivityEnvironment();
    const hotels = await env1.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT);
    expect(hotels).toEqual([{ hotelId: 'OK1', name: 'Valid Hotel', price: 3200 }]);

    handler = (_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ hotelId: 'BAD', name: 'Zero price', price: 0 }]));
    };

    const env2 = new MockActivityEnvironment();
    await expect(env2.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT)).rejects.toThrow(
      /no valid hotel entries/i
    );
  });

  it('aborts the HTTP fetch when the activity is cancelled', async () => {
    let requestClosedEarly = false;
    const responseRef: { current?: http.ServerResponse } = {};
    let requestStartedResolve!: () => void;
    const requestStarted = new Promise<void>((resolve) => {
      requestStartedResolve = resolve;
    });

    handler = (_req, res) => {
      responseRef.current = res;
      res.on('close', () => {
        if (!res.writableEnded) {
          requestClosedEarly = true;
        }
      });
      requestStartedResolve();
    };

    const env = new MockActivityEnvironment();
    const { fetchSupplierHotels } = createActivities(baseUrl);
    const runPromise = env.run(fetchSupplierHotels, 'SupplierA', SAMPLE_INPUT);

    await requestStarted;
    env.cancel();

    await expect(runPromise).rejects.toBeInstanceOf(CancelledFailure);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requestClosedEarly).toBe(true);
    responseRef.current?.destroy();
  });
});

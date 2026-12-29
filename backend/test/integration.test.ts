import path from 'path';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { Worker } from '@temporalio/worker';
import type { SearchInput } from '../src/shared/types';
import { createSupplierRouter } from '../src/suppliers/router';
import { createActivities } from '../src/temporal/activities';
import { searchHotelsWorkflow } from '../src/temporal/workflows';

const WORKFLOW_BUNDLE_PATH = path.join(__dirname, '..', 'dist', 'workflow-bundle.js');

describe('integration: workflow + activities + mock suppliers', () => {
  let server: http.Server;
  let baseUrl: string;
  let testEnv: TestWorkflowEnvironment;

  beforeAll(async () => {
    const app = express();
    app.use(createSupplierRouter());
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    testEnv = await TestWorkflowEnvironment.createTimeSkipping();
  });

  afterAll(async () => {
    try {
      await testEnv?.teardown();
    } finally {
      if (server) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }
  });

  it('runs default, discount, flaky, and slow scenarios end-to-end', async () => {
    const taskQueue = 'integration-queue';
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle: { codePath: WORKFLOW_BUNDLE_PATH },
      activities: createActivities(baseUrl)
    });

    await worker.runUntil(async () => {
      const okInput: SearchInput = {
        requestId: '22222222-2222-4222-8222-222222222221',
        city: 'Delhi',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'ok', SupplierB: 'ok' }
      };
      const okResult = await testEnv.client.workflow.execute(searchHotelsWorkflow, {
        taskQueue,
        workflowId: 'int-ok',
        args: [okInput]
      });
      expect(okResult).toMatchObject({
        status: 'ok',
        hotel: { supplier: 'SupplierB', price: 4200 },
        failedSuppliers: []
      });

      const flakyInput: SearchInput = {
        requestId: '22222222-2222-4222-8222-222222222222',
        city: 'Mumbai',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'flaky', SupplierB: 'error' }
      };
      const flakyResult = await testEnv.client.workflow.execute(searchHotelsWorkflow, {
        taskQueue,
        workflowId: 'int-flaky',
        args: [flakyInput]
      });
      expect(flakyResult).toMatchObject({
        status: 'ok',
        hotel: { supplier: 'SupplierA', price: 4500 },
        failedSuppliers: ['SupplierB']
      });

      const discountInput: SearchInput = {
        requestId: '22222222-2222-4222-8222-222222222223',
        city: 'Bangalore',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'discount', SupplierB: 'ok' }
      };
      const discountResult = await testEnv.client.workflow.execute(searchHotelsWorkflow, {
        taskQueue,
        workflowId: 'int-discount',
        args: [discountInput]
      });
      expect(discountResult).toMatchObject({
        status: 'ok',
        hotel: { supplier: 'SupplierA', price: 3500 },
        failedSuppliers: []
      });

      const slowInput: SearchInput = {
        requestId: '22222222-2222-4222-8222-222222222224',
        city: 'Goa',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'slow', SupplierB: 'ok' }
      };
      const slowResult = await testEnv.client.workflow.execute(searchHotelsWorkflow, {
        taskQueue,
        workflowId: 'int-slow',
        args: [slowInput]
      });
      expect(slowResult).toMatchObject({
        status: 'ok',
        hotel: { supplier: 'SupplierB', price: 4200 },
        failedSuppliers: ['SupplierA']
      });
    });
  });
});

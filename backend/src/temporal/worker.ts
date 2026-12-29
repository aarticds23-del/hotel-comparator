import 'dotenv/config';
import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from '../config';
import { createActivities } from './activities';

async function run(): Promise<void> {
  const connection = await NativeConnection.connect({
    address: config.temporalAddress
  });

  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: config.taskQueue,
    workflowsPath: require.resolve('./workflows'),
    activities: createActivities(config.supplierBaseUrl)
  });

  const shutdown = (signal: string) => {
    console.log(`[Worker] received ${signal}, shutting down...`);
    worker.shutdown();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  console.log(`[Worker] listening on task queue "${config.taskQueue}" (${config.temporalAddress})`);
  try {
    await worker.run();
  } finally {
    await connection.close();
  }
}

run().catch((err: unknown) => {
  console.error('[Worker] fatal error:', err);
  process.exit(1);
});

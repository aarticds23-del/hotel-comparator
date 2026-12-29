import 'dotenv/config';
import { config } from '../config';
import { createApp } from './app';
import { createTemporalGateway } from './temporalClient';

const temporal = createTemporalGateway({
  address: config.temporalAddress,
  namespace: config.temporalNamespace,
  taskQueue: config.taskQueue
});

const app = createApp({
  temporal,
  frontendOrigin: config.frontendOrigin,
  enableScenarios: config.enableScenarios
});

const server = app.listen(config.port, () => {
  console.log(`[API] listening on http://localhost:${config.port}`);
  console.log(`[API] allowing CORS origin ${config.frontendOrigin}`);
  console.log(`[API] Temporal target ${config.temporalAddress} (queue: ${config.taskQueue})`);
});

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[API] received ${signal}, shutting down...`);

  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
  await temporal.close();
  process.exit(0);
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

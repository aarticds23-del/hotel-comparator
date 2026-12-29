// Environment config for API, activities, and worker. Never imported by workflows.

const DEFAULT_PORT = 4000;

function readPort(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 65535 ? parsed : DEFAULT_PORT;
}

const port = readPort(process.env.PORT);

export const config = {
  port,
  temporalAddress: process.env.TEMPORAL_ADDRESS ?? '127.0.0.1:7233',
  temporalNamespace: process.env.TEMPORAL_NAMESPACE ?? 'default',
  taskQueue: process.env.TASK_QUEUE ?? 'hotel-search-queue',
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  supplierBaseUrl: process.env.SUPPLIER_BASE_URL ?? `http://127.0.0.1:${port}`,
  enableScenarios: process.env.ENABLE_SCENARIOS !== 'false'
};

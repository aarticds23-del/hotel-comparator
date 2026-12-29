import cors from 'cors';
import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import { JSON_BODY_LIMIT } from '../shared/constants';
import { createSupplierRouter } from '../suppliers/router';
import { createSearchHandler } from './searchRoute';
import type { TemporalGateway } from './temporalClient';

export interface AppDeps {
  temporal: TemporalGateway;
  frontendOrigin: string;
  enableScenarios: boolean;
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.use(cors({ origin: deps.frontendOrigin }));
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok' });
  });

  app.post(
    '/api/search-hotels',
    createSearchHandler({
      temporal: deps.temporal,
      enableScenarios: deps.enableScenarios
    })
  );

  // Mount mock supplier endpoints on the same server (port 4000).
  app.use(createSupplierRouter());

  // Catch malformed JSON bodies and payload-too-large errors without leaking stack traces.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ status: 'error', message: 'Malformed JSON body' });
      return;
    }
    if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
      res.status(400).json({ status: 'error', message: 'Request body is too large' });
      return;
    }
    res.status(500).json({ status: 'error', message: 'Internal server error' });
  });

  // Express 5 catch-all JSON 404 for unknown routes.
  app.use((_req: Request, res: Response) => {
    res.status(404).json({ status: 'error', message: 'Route not found' });
  });

  return app;
}

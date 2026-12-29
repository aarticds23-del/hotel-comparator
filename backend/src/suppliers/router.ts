import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  DEFAULT_SUPPLIER_MODE,
  DELAY_MODE_MS,
  DISCOUNT_CHEAPEST_PRICE,
  FLAKY_FAIL_COUNT,
  SLOW_MODE_MS,
  SUPPLIERS,
  SUPPLIER_CONFIG,
  SUPPLIER_MODES,
  TIE_CHEAPEST_PRICE,
  TIMEOUT_MODE_CLOSE_MS
} from '../shared/constants';
import type { SupplierId, SupplierMode } from '../shared/types';
import { getSupplierHotels, overrideCheapestPrice } from './data';

function parseMode(raw: unknown): SupplierMode {
  if (typeof raw === 'string' && SUPPLIER_MODES.includes(raw as SupplierMode)) {
    return raw as SupplierMode;
  }
  return DEFAULT_SUPPLIER_MODE;
}

function sendAfterDelay(
  res: Response,
  supplier: SupplierId,
  delayMs: number,
  onTimer: () => void
): void {
  const timer = setTimeout(() => {
    if (!res.writableEnded) {
      onTimer();
    }
  }, delayMs);

  // When the caller aborts the HTTP request, stop the timer immediately so nothing leaks.
  res.on('close', () => {
    if (!res.writableEnded) {
      clearTimeout(timer);
      console.log(`[${supplier}] request aborted by caller`);
    }
  });
}

export function createSupplierRouter(): Router {
  const router = Router();
  // In-memory counter per requestId+supplier so "flaky" fails its first 2 attempts then succeeds.
  const flakyAttempts = new Map<string, number>();

  for (const supplier of SUPPLIERS) {
    router.get(SUPPLIER_CONFIG[supplier].route, (req: Request, res: Response) => {
      const city = typeof req.query.city === 'string' ? req.query.city : '';
      const requestId = typeof req.query.requestId === 'string' ? req.query.requestId : 'unknown';
      const mode = parseMode(req.query.mode);
      const baseHotels = getSupplierHotels(supplier, city);

      if (mode === 'error') {
        res.status(500).json({ error: `${supplier} simulated server error` });
        return;
      }

      if (mode === 'badrequest') {
        res.status(400).json({ error: `${supplier} simulated bad request` });
        return;
      }

      if (mode === 'malformed') {
        res.status(200).json({ unexpected: 'not-a-hotel-array' });
        return;
      }

      if (mode === 'empty') {
        res.status(200).json([]);
        return;
      }

      if (mode === 'flaky') {
        const key = `${requestId}:${supplier}`;
        const attempt = (flakyAttempts.get(key) ?? 0) + 1;
        flakyAttempts.set(key, attempt);
        if (attempt <= FLAKY_FAIL_COUNT) {
          res.status(500).json({ error: `${supplier} flaky failure ${attempt}/${FLAKY_FAIL_COUNT}` });
          return;
        }
        res.status(200).json(baseHotels);
        return;
      }

      if (mode === 'discount') {
        res.status(200).json(overrideCheapestPrice(baseHotels, DISCOUNT_CHEAPEST_PRICE));
        return;
      }

      if (mode === 'tie') {
        res.status(200).json(overrideCheapestPrice(baseHotels, TIE_CHEAPEST_PRICE));
        return;
      }

      if (mode === 'delay') {
        sendAfterDelay(res, supplier, DELAY_MODE_MS, () => {
          res.status(200).json(baseHotels);
        });
        return;
      }

      if (mode === 'slow') {
        sendAfterDelay(res, supplier, SLOW_MODE_MS, () => {
          res.status(200).json(baseHotels);
        });
        return;
      }

      if (mode === 'timeout') {
        // Close after 30 s so hung sockets never leak if a caller fails to abort.
        sendAfterDelay(res, supplier, TIMEOUT_MODE_CLOSE_MS, () => {
          res.destroy();
        });
        return;
      }

      res.status(200).json(baseHotels);
    });
  }

  return router;
}

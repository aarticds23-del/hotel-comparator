import type { SupplierId, SupplierMode } from './types';

// Pure constants only: NO process.env here because Temporal workflows import this file.

export const SUPPLIERS: readonly SupplierId[] = ['SupplierA', 'SupplierB'];

// Maps each supplier to its API route and request scenario key so adding a supplier stays local.
export const SUPPLIER_CONFIG: Record<SupplierId, { route: string; scenarioKey: 'supplierA' | 'supplierB' }> = {
  SupplierA: { route: '/supplierA/hotels', scenarioKey: 'supplierA' },
  SupplierB: { route: '/supplierB/hotels', scenarioKey: 'supplierB' }
};

export const SUPPLIER_MODES: readonly SupplierMode[] = [
  'ok',
  'discount',
  'tie',
  'delay',
  'slow',
  'timeout',
  'empty',
  'error',
  'flaky',
  'malformed',
  'badrequest'
];

export const DEFAULT_SUPPLIER_MODE: SupplierMode = 'ok';

// Temporal timeouts and retry policy.
export const SUPPLIER_BUDGET_MS = 5_000; // Total wait per supplier, INCLUDING retries.
export const ATTEMPT_TIMEOUT_MS = 5_000; // startToCloseTimeout for a single activity attempt.
export const HEARTBEAT_TIMEOUT_MS = 2_000; // Activity must heartbeat within 2 s or be treated as lost.
export const HEARTBEAT_INTERVAL_MS = 500; // Well below HEARTBEAT_TIMEOUT_MS so cancellation arrives fast.
export const RETRY_INITIAL_INTERVAL_MS = 500;
export const RETRY_BACKOFF_COEFFICIENT = 2;
export const RETRY_MAX_ATTEMPTS = 3;
export const WORKFLOW_EXECUTION_TIMEOUT_MS = 15_000; // Hard cap across retries and worker outages.

// API and Temporal client settings.
export const WORKFLOW_ID_PREFIX = 'hotel-search-';
export const TEMPORAL_START_DEADLINE_MS = 3_000;
export const JSON_BODY_LIMIT = '16kb';
export const ALL_SUPPLIERS_FAILED_TYPE = 'ALL_SUPPLIERS_FAILED';
export const NO_HOTELS_MESSAGE = 'No hotels found';

// Input validation rules.
export const CITY_MIN_LENGTH = 1;
export const CITY_MAX_LENGTH = 50;
export const MAX_STAY_NIGHTS = 30;
export const MS_PER_DAY = 86_400_000;

// Mock supplier simulation timings and deterministic override prices (INR per night).
export const DELAY_MODE_MS = 2_000;
export const SLOW_MODE_MS = 8_000;
export const TIMEOUT_MODE_CLOSE_MS = 30_000;
export const FLAKY_FAIL_COUNT = 2;
export const DISCOUNT_CHEAPEST_PRICE = 3500;
export const TIE_CHEAPEST_PRICE = 4000;

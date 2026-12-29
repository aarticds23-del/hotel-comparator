import { z } from 'zod';
import {
  CITY_MAX_LENGTH,
  CITY_MIN_LENGTH,
  DEFAULT_SUPPLIER_MODE,
  MAX_STAY_NIGHTS,
  MS_PER_DAY,
  SUPPLIERS,
  SUPPLIER_CONFIG,
  SUPPLIER_MODES
} from '../shared/constants';
import type { SearchInput, SupplierId, SupplierMode } from '../shared/types';

const CITY_PATTERN = /^[\p{L}\s\-'.]+$/u;
const HAS_LETTER_PATTERN = /\p{L}/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const modeSchema = z.enum(SUPPLIER_MODES as readonly [SupplierMode, ...SupplierMode[]]);

// Parse YYYY-MM-DD strictly: JS Date silently turns 2027-02-30 into 2027-03-02, so round-trip check it.
export function parseCalendarDateUtcMs(value: string): number | null {
  if (!DATE_PATTERN.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date.getTime();
}

function getMinCheckInUtcMs(now: Date): number {
  // Allow UTC today minus 1 day so users ahead/behind UTC are never wrongly rejected.
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - MS_PER_DAY;
}

const requestSchema = z.object({
  requestId: z.string().regex(UUID_PATTERN, 'Must be a valid UUID'),
  city: z
    .string()
    .transform((value) => value.trim())
    .refine(
      (value) => value.length >= CITY_MIN_LENGTH && value.length <= CITY_MAX_LENGTH,
      `City must be between ${CITY_MIN_LENGTH} and ${CITY_MAX_LENGTH} characters`
    )
    .refine(
      (value) => CITY_PATTERN.test(value) && HAS_LETTER_PATTERN.test(value),
      'City may only contain letters, spaces, hyphens, apostrophes, and periods'
    ),
  checkIn: z.string().refine((value) => parseCalendarDateUtcMs(value) !== null, {
    message: 'Check-in must be a valid YYYY-MM-DD date'
  }),
  checkOut: z.string().refine((value) => parseCalendarDateUtcMs(value) !== null, {
    message: 'Check-out must be a valid YYYY-MM-DD date'
  }),
  scenario: z
    .object({
      supplierA: modeSchema.optional(),
      supplierB: modeSchema.optional()
    })
    .optional()
});

export type ValidationResult =
  | { ok: true; value: SearchInput }
  | { ok: false; message: string; fields: Record<string, string> };

export function validateSearchRequest(
  body: unknown,
  options: { enableScenarios: boolean; now?: Date }
): ValidationResult {
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path.length > 0 ? issue.path.join('.') : 'body';
      if (!fields[field]) {
        fields[field] = issue.message;
      }
    }
    return { ok: false, message: 'Invalid search request', fields };
  }

  const now = options.now ?? new Date();
  const checkInMs = parseCalendarDateUtcMs(parsed.data.checkIn);
  const checkOutMs = parseCalendarDateUtcMs(parsed.data.checkOut);
  const fields: Record<string, string> = {};

  if (checkInMs !== null && checkInMs < getMinCheckInUtcMs(now)) {
    fields.checkIn = 'Check-in date cannot be in the past';
  }

  if (checkInMs !== null && checkOutMs !== null) {
    if (checkOutMs <= checkInMs) {
      fields.checkOut = 'Check-out must be after check-in';
    } else if ((checkOutMs - checkInMs) / MS_PER_DAY > MAX_STAY_NIGHTS) {
      fields.checkOut = `Stay cannot exceed ${MAX_STAY_NIGHTS} nights`;
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, message: 'Invalid search request', fields };
  }

  const scenario = {} as Record<SupplierId, SupplierMode>;
  for (const supplier of SUPPLIERS) {
    const key = SUPPLIER_CONFIG[supplier].scenarioKey;
    scenario[supplier] = options.enableScenarios
      ? (parsed.data.scenario?.[key] ?? DEFAULT_SUPPLIER_MODE)
      : DEFAULT_SUPPLIER_MODE;
  }

  return {
    ok: true,
    value: {
      requestId: parsed.data.requestId,
      city: parsed.data.city,
      checkIn: parsed.data.checkIn,
      checkOut: parsed.data.checkOut,
      scenario
    }
  };
}

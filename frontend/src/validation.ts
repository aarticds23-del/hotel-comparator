import type { FieldErrors, FormFields } from './types';

export const CITY_MIN_LENGTH = 1;
export const CITY_MAX_LENGTH = 50;
export const MAX_STAY_NIGHTS = 30;
const MS_PER_DAY = 86_400_000;

const CITY_PATTERN = /^[\p{L}\s\-'.]+$/u;
const HAS_LETTER_PATTERN = /\p{L}/u;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Build YYYY-MM-DD from LOCAL date parts; toISOString() returns UTC and is wrong before 05:30 IST.
export function formatLocalDate(date: Date): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getLocalToday(): string {
  return formatLocalDate(new Date());
}

export function addDaysToLocalDate(dateStr: string, days: number): string {
  const [year, month, day] = dateStr.split('-').map(Number);
  const date = new Date(year, month - 1, day + days);
  return formatLocalDate(date);
}

// Round-trip check rejects impossible calendar dates like 2027-02-30.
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

export function validateSearchForm(fields: FormFields, todayStr: string = getLocalToday()): FieldErrors {
  const errors: FieldErrors = {};
  const city = fields.city.trim();

  if (city.length < CITY_MIN_LENGTH || city.length > CITY_MAX_LENGTH) {
    errors.city = `City must be between ${CITY_MIN_LENGTH} and ${CITY_MAX_LENGTH} characters.`;
  } else if (!CITY_PATTERN.test(city) || !HAS_LETTER_PATTERN.test(city)) {
    errors.city = 'City may only contain letters, spaces, hyphens, apostrophes, and periods.';
  }

  const checkInMs = parseCalendarDateUtcMs(fields.checkIn);
  const checkOutMs = parseCalendarDateUtcMs(fields.checkOut);
  const todayMs = parseCalendarDateUtcMs(todayStr);

  if (checkInMs === null) {
    errors.checkIn = 'Enter a valid check-in date.';
  } else if (todayMs !== null && checkInMs < todayMs) {
    errors.checkIn = 'Check-in date cannot be in the past.';
  }

  if (checkOutMs === null) {
    errors.checkOut = 'Enter a valid check-out date.';
  } else if (checkInMs !== null) {
    if (checkOutMs <= checkInMs) {
      errors.checkOut = 'Check-out must be after check-in.';
    } else if ((checkOutMs - checkInMs) / MS_PER_DAY > MAX_STAY_NIGHTS) {
      errors.checkOut = `Stay cannot exceed ${MAX_STAY_NIGHTS} nights.`;
    }
  }

  return errors;
}

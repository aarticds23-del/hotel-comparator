import { ApplicationFailure, CancelledFailure, Context } from '@temporalio/activity';
import { HEARTBEAT_INTERVAL_MS, SUPPLIER_CONFIG } from '../shared/constants';
import type { Hotel, SearchInput, SupplierId } from '../shared/types';

function isValidHotel(item: unknown): item is Hotel {
  if (typeof item !== 'object' || item === null) return false;
  const candidate = item as Record<string, unknown>;

  const hasId = typeof candidate.hotelId === 'string' && candidate.hotelId.trim().length > 0;
  const hasName = typeof candidate.name === 'string' && candidate.name.trim().length > 0;
  const hasPrice =
    typeof candidate.price === 'number' &&
    Number.isFinite(candidate.price) &&
    candidate.price > 0;

  return hasId && hasName && hasPrice;
}

function parseHotels(rawBody: string, supplier: SupplierId): Hotel[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    throw new Error(`${supplier} returned invalid JSON`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`${supplier} returned a non-array response`);
  }

  const validHotels = parsed.filter(isValidHotel).map((hotel) => ({
    hotelId: hotel.hotelId,
    name: hotel.name,
    price: hotel.price
  }));

  if (parsed.length > 0 && validHotels.length === 0) {
    throw new Error(`${supplier} returned no valid hotel entries`);
  }

  return validHotels;
}

function isRetryableStatus(status: number): boolean {
  return status >= 500 || status === 408 || status === 429;
}

function buildSupplierUrl(baseUrl: string, supplier: SupplierId, input: SearchInput): URL {
  const url = new URL(SUPPLIER_CONFIG[supplier].route, baseUrl);
  url.searchParams.set('city', input.city);
  url.searchParams.set('checkIn', input.checkIn);
  url.searchParams.set('checkOut', input.checkOut);
  url.searchParams.set('requestId', input.requestId);
  url.searchParams.set('mode', input.scenario[supplier]);
  return url;
}

export function createActivities(supplierBaseUrl: string) {
  return {
    async fetchSupplierHotels(supplier: SupplierId, input: SearchInput): Promise<Hotel[]> {
      const context = Context.current();
      const url = buildSupplierUrl(supplierBaseUrl, supplier, input);

      // Without heartbeats an activity never learns that Temporal cancelled it.
      context.heartbeat(`fetching ${supplier}`);
      const timer = setInterval(() => {
        context.heartbeat(`waiting ${supplier}`);
      }, HEARTBEAT_INTERVAL_MS);

      try {
        const response = await fetch(url, { signal: context.cancellationSignal });

        if (!response.ok) {
          if (isRetryableStatus(response.status)) {
            throw new Error(`${supplier} failed with HTTP ${response.status}`);
          }
          // Non-retryable 4xx (except 408/429): repeating the same request cannot succeed.
          throw ApplicationFailure.nonRetryable(
            `${supplier} rejected request with HTTP ${response.status}`,
            'SUPPLIER_BAD_REQUEST'
          );
        }

        const rawBody = await response.text();
        return parseHotels(rawBody, supplier);
      } catch (err) {
        if (context.cancellationSignal.aborted) {
          throw new CancelledFailure(`${supplier} request cancelled`);
        }
        throw err;
      } finally {
        clearInterval(timer);
      }
    }
  };
}

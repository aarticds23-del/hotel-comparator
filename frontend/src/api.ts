import type { SearchApiResponse, SearchRequest } from './types';

export const DEFAULT_API_URL = 'http://localhost:4000';
export const CLIENT_TIMEOUT_MS = 20_000;

export type SearchHotelsOutcome =
  | { kind: 'ok'; data: Extract<SearchApiResponse, { status: 'ok' | 'no_hotels' }> }
  | { kind: 'cancelled' }
  | { kind: 'error'; message: string; fields?: Record<string, string> };

function getApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL as string | undefined;
  return (raw && raw.trim().length > 0 ? raw : DEFAULT_API_URL).replace(/\/+$/, '');
}

export async function searchHotels(
  payload: SearchRequest,
  userSignal: AbortSignal
): Promise<SearchHotelsOutcome> {
  const timeoutController = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, CLIENT_TIMEOUT_MS);

  const forwardUserAbort = () => timeoutController.abort();
  if (userSignal.aborted) {
    window.clearTimeout(timer);
    return { kind: 'cancelled' };
  }
  userSignal.addEventListener('abort', forwardUserAbort, { once: true });

  try {
    const response = await fetch(`${getApiBaseUrl()}/api/search-hotels`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: timeoutController.signal
    });

    let json: unknown;
    try {
      json = await response.json();
    } catch {
      return {
        kind: 'error',
        message: 'Server returned an unexpected non-JSON response.'
      };
    }

    if (!response.ok) {
      const errorBody = json as { message?: unknown; fields?: Record<string, string> };
      const message =
        typeof errorBody.message === 'string'
          ? errorBody.message
          : `Search failed (HTTP ${response.status}).`;
      return { kind: 'error', message, fields: errorBody.fields };
    }

    const body = json as SearchApiResponse;
    if (body.status === 'ok' || body.status === 'no_hotels') {
      return { kind: 'ok', data: body };
    }

    return { kind: 'error', message: 'Server returned an invalid search result.' };
  } catch {
    if (userSignal.aborted) {
      return { kind: 'cancelled' };
    }
    if (timedOut) {
      return {
        kind: 'error',
        message: 'The search took too long and timed out. Please try again.'
      };
    }
    return {
      kind: 'error',
      message: 'Could not reach the server. Please check that the API is running.'
    };
  } finally {
    window.clearTimeout(timer);
    userSignal.removeEventListener('abort', forwardUserAbort);
  }
}

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { addDaysToLocalDate, getLocalToday } from '../src/validation';

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('Hotel Rate Comparator App', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows per-field validation messages for invalid city and dates', async () => {
    const user = userEvent.setup();
    render(<App />);

    const cityInput = screen.getByLabelText('City');
    const checkInInput = screen.getByLabelText('Check-in');
    const checkOutInput = screen.getByLabelText('Check-out');

    await user.clear(cityInput);
    await user.clear(checkInInput);
    await user.type(checkInInput, addDaysToLocalDate(getLocalToday(), -2));
    await user.clear(checkOutInput);
    await user.type(checkOutInput, addDaysToLocalDate(getLocalToday(), -3));
    await user.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(screen.getByText(/City must be between 1 and 50/i)).toBeInTheDocument();
    expect(screen.getByText(/Check-in date cannot be in the past/i)).toBeInTheDocument();
    expect(screen.getByText(/Check-out must be after check-in/i)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows loading state, disables controls, and prevents double submit', async () => {
    let resolveFetch!: (response: Response) => void;
    fetchMock.mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );

    const user = userEvent.setup();
    render(<App />);

    const submitButton = screen.getByRole('button', { name: 'Search hotels' });
    await user.click(submitButton);

    expect(screen.getByText(/Searching suppliers for the best hotel rate/i)).toBeInTheDocument();
    expect(screen.getByLabelText('City')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Searching...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel search' })).toBeInTheDocument();

    // Clicking disabled button again must not fire a second request.
    await user.click(screen.getByRole('button', { name: 'Searching...' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(
      mockJsonResponse({
        status: 'ok',
        hotel: { hotelId: 'B-DEL-1', name: 'Capital Courtyard Hotel', price: 4200, supplier: 'SupplierB' },
        failedSuppliers: []
      })
    );

    await screen.findByText('Capital Courtyard Hotel');
  });

  it('renders success result with INR price, supplier, and partial-failure note', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({
        status: 'ok',
        hotel: { hotelId: 'B-DEL-1', name: 'Capital Courtyard Hotel', price: 4200, supplier: 'SupplierB' },
        failedSuppliers: ['SupplierA']
      })
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(await screen.findByText('Capital Courtyard Hotel')).toBeInTheDocument();
    expect(screen.getByText(/4,200/)).toBeInTheDocument();
    expect(screen.getByText('SupplierB')).toBeInTheDocument();
    expect(screen.getByText('One supplier did not respond')).toBeInTheDocument();
  });

  it('renders no hotels message', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({
        status: 'no_hotels',
        message: 'No hotels found',
        failedSuppliers: []
      })
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(await screen.findByText('No hotels found')).toBeInTheDocument();
  });

  it('renders error message from failed API response', async () => {
    fetchMock.mockResolvedValueOnce(
      mockJsonResponse({ status: 'error', message: 'Both hotel suppliers failed. Please try again.' }, 502)
    );

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Search hotels' }));

    expect(await screen.findByText('Search failed')).toBeInTheDocument();
    expect(screen.getByText('Both hotel suppliers failed. Please try again.')).toBeInTheDocument();
  });

  it('aborts the in-flight request when Cancel search is clicked', async () => {
    let capturedSignal: AbortSignal | undefined;
    fetchMock.mockImplementation((_url, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return new Promise<Response>((_resolve, reject) => {
        capturedSignal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });

    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Search hotels' }));
    await user.click(screen.getByRole('button', { name: 'Cancel search' }));

    await waitFor(() => {
      expect(screen.getByText('Search cancelled.')).toBeInTheDocument();
    });
    expect(capturedSignal?.aborted).toBe(true);
  });
});

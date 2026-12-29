import { validateSearchRequest } from '../src/api/validation';

const NOW = new Date('2027-01-10T12:00:00Z');
const VALID_UUID = '11111111-1111-4111-8111-111111111111';

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    requestId: VALID_UUID,
    city: '  New Delhi  ',
    checkIn: '2027-01-10',
    checkOut: '2027-01-12',
    ...overrides
  };
}

describe('validateSearchRequest', () => {
  it('accepts valid input and trims city', () => {
    const result = validateSearchRequest(validBody(), { enableScenarios: true, now: NOW });
    expect(result).toEqual({
      ok: true,
      value: {
        requestId: VALID_UUID,
        city: 'New Delhi',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'ok', SupplierB: 'ok' }
      }
    });
  });

  it('accepts unicode letters, spaces, hyphen, apostrophe, and period in city', () => {
    for (const city of ['São Paulo', "St. John's", 'Baden-Baden', 'A']) {
      const result = validateSearchRequest(validBody({ city }), { enableScenarios: true, now: NOW });
      expect(result.ok).toBe(true);
    }
  });

  it('rejects empty, overly long, or invalid city names', () => {
    for (const city of ['', '   ', 'a'.repeat(51), 'Delhi123', '---', 'Delhi@City']) {
      const result = validateSearchRequest(validBody({ city }), { enableScenarios: true, now: NOW });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.fields.city).toBeDefined();
      }
    }
    const maxCity = validateSearchRequest(validBody({ city: 'a'.repeat(50) }), {
      enableScenarios: true,
      now: NOW
    });
    expect(maxCity.ok).toBe(true);
  });

  it('rejects invalid requestId UUID', () => {
    const result = validateSearchRequest(validBody({ requestId: 'not-a-uuid' }), {
      enableScenarios: true,
      now: NOW
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fields.requestId).toBeDefined();
    }
  });

  it('rejects impossible calendar dates like 2027-02-30 and non-leap 2027-02-29', () => {
    for (const checkIn of ['2027-02-30', '2027-02-29', '2027/01/10', '10-01-2027']) {
      const result = validateSearchRequest(validBody({ checkIn, checkOut: '2027-03-05' }), {
        enableScenarios: true,
        now: NOW
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.fields.checkIn).toBeDefined();
      }
    }
  });

  it('accepts leap day 2028-02-29', () => {
    const result = validateSearchRequest(
      validBody({ checkIn: '2028-02-29', checkOut: '2028-03-02' }),
      { enableScenarios: true, now: new Date('2028-02-20T00:00:00Z') }
    );
    expect(result.ok).toBe(true);
  });

  it('allows UTC today minus 1 day for check-in and rejects older dates', () => {
    const yesterday = validateSearchRequest(
      validBody({ checkIn: '2027-01-09', checkOut: '2027-01-11' }),
      { enableScenarios: true, now: NOW }
    );
    expect(yesterday.ok).toBe(true);

    const twoDaysAgo = validateSearchRequest(
      validBody({ checkIn: '2027-01-08', checkOut: '2027-01-11' }),
      { enableScenarios: true, now: NOW }
    );
    expect(twoDaysAgo.ok).toBe(false);
  });

  it('rejects same-day checkout and stays longer than 30 nights', () => {
    const sameDay = validateSearchRequest(
      validBody({ checkIn: '2027-01-10', checkOut: '2027-01-10' }),
      { enableScenarios: true, now: NOW }
    );
    expect(sameDay.ok).toBe(false);

    const thirtyNights = validateSearchRequest(
      validBody({ checkIn: '2027-01-10', checkOut: '2027-02-09' }),
      { enableScenarios: true, now: NOW }
    );
    expect(thirtyNights.ok).toBe(true);

    const thirtyOneNights = validateSearchRequest(
      validBody({ checkIn: '2027-01-10', checkOut: '2027-02-10' }),
      { enableScenarios: true, now: NOW }
    );
    expect(thirtyOneNights.ok).toBe(false);
  });

  it('validates scenario modes and ignores scenarios when enableScenarios is false', () => {
    const invalidMode = validateSearchRequest(
      validBody({ scenario: { supplierA: 'bogus' } }),
      { enableScenarios: true, now: NOW }
    );
    expect(invalidMode.ok).toBe(false);

    const disabled = validateSearchRequest(
      validBody({ scenario: { supplierA: 'error', supplierB: 'slow' } }),
      { enableScenarios: false, now: NOW }
    );
    expect(disabled).toEqual({
      ok: true,
      value: {
        requestId: VALID_UUID,
        city: 'New Delhi',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
        scenario: { SupplierA: 'ok', SupplierB: 'ok' }
      }
    });
  });
});

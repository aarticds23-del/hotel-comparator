import { selectCheapest } from '../src/temporal/selectCheapest';
import type { SupplierOutcome } from '../src/shared/types';

describe('selectCheapest', () => {
  it('picks Supplier A when A is cheaper', () => {
    const outcomes: SupplierOutcome[] = [
      { supplier: 'SupplierA', ok: true, hotels: [{ hotelId: 'A1', name: 'Hotel A', price: 3500 }] },
      { supplier: 'SupplierB', ok: true, hotels: [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }] }
    ];

    expect(selectCheapest(outcomes)).toEqual({
      hotelId: 'A1',
      name: 'Hotel A',
      price: 3500,
      supplier: 'SupplierA'
    });
  });

  it('picks Supplier B when B is cheaper', () => {
    const outcomes: SupplierOutcome[] = [
      { supplier: 'SupplierA', ok: true, hotels: [{ hotelId: 'A1', name: 'Hotel A', price: 4500 }] },
      { supplier: 'SupplierB', ok: true, hotels: [{ hotelId: 'B1', name: 'Hotel B', price: 4200 }] }
    ];

    expect(selectCheapest(outcomes)).toEqual({
      hotelId: 'B1',
      name: 'Hotel B',
      price: 4200,
      supplier: 'SupplierB'
    });
  });

  it('breaks cross-supplier ties in favor of Supplier A regardless of array order', () => {
    const outcomes: SupplierOutcome[] = [
      { supplier: 'SupplierB', ok: true, hotels: [{ hotelId: 'B1', name: 'Hotel B', price: 4000 }] },
      { supplier: 'SupplierA', ok: true, hotels: [{ hotelId: 'A1', name: 'Hotel A', price: 4000 }] }
    ];

    expect(selectCheapest(outcomes)).toEqual({
      hotelId: 'A1',
      name: 'Hotel A',
      price: 4000,
      supplier: 'SupplierA'
    });
  });

  it('breaks ties within the same supplier by lowest hotelId', () => {
    const outcomes: SupplierOutcome[] = [
      {
        supplier: 'SupplierA',
        ok: true,
        hotels: [
          { hotelId: 'A-2', name: 'Second', price: 4000 },
          { hotelId: 'A-1', name: 'First', price: 4000 }
        ]
      }
    ];

    expect(selectCheapest(outcomes)).toEqual({
      hotelId: 'A-1',
      name: 'First',
      price: 4000,
      supplier: 'SupplierA'
    });
  });

  it('ignores failed and empty suppliers and returns null when none remain', () => {
    const outcomes: SupplierOutcome[] = [
      { supplier: 'SupplierA', ok: false },
      { supplier: 'SupplierB', ok: true, hotels: [] }
    ];

    expect(selectCheapest(outcomes)).toBeNull();
  });

  it('does not mutate input arrays or hotel objects', () => {
    const hotelA = { hotelId: 'A1', name: 'Hotel A', price: 4500 };
    const hotelB = { hotelId: 'B1', name: 'Hotel B', price: 4200 };
    const outcomes: SupplierOutcome[] = [
      { supplier: 'SupplierA', ok: true, hotels: [hotelA] },
      { supplier: 'SupplierB', ok: true, hotels: [hotelB] }
    ];
    const snapshot = JSON.stringify(outcomes);

    const winner = selectCheapest(outcomes);
    if (winner) {
      winner.price = 9999;
    }

    expect(JSON.stringify(outcomes)).toBe(snapshot);
  });
});

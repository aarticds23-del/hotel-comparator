import { SUPPLIERS } from '../shared/constants';
import type { HotelResult, SupplierOutcome } from '../shared/types';

// Pure selection rule: cheapest price overall; ties break by supplier order (A before B),
// then by lowest hotelId within the same supplier. Never mutates input arrays.
export function selectCheapest(outcomes: readonly SupplierOutcome[]): HotelResult | null {
  let best: HotelResult | null = null;

  for (const outcome of outcomes) {
    if (!outcome.ok) continue;

    for (const hotel of outcome.hotels) {
      const candidate: HotelResult = { ...hotel, supplier: outcome.supplier };
      if (best === null || isBetter(candidate, best)) {
        best = candidate;
      }
    }
  }

  return best;
}

function isBetter(candidate: HotelResult, current: HotelResult): boolean {
  if (candidate.price !== current.price) {
    return candidate.price < current.price;
  }

  const candidateRank = SUPPLIERS.indexOf(candidate.supplier);
  const currentRank = SUPPLIERS.indexOf(current.supplier);
  if (candidateRank !== currentRank) {
    return candidateRank < currentRank;
  }

  return candidate.hotelId < current.hotelId;
}

import type { Hotel, SupplierId } from '../shared/types';

// Static, deterministic hotel data (INR per night). No Math.random.
// In "ok" mode, Supplier B's cheapest (4200) beats Supplier A's cheapest (4500) for every known city.
const HOTEL_CATALOG: Record<string, Record<SupplierId, Hotel[]>> = {
  delhi: {
    SupplierA: [
      { hotelId: 'A-DEL-1', name: 'Connaught Heritage Inn', price: 4500 },
      { hotelId: 'A-DEL-2', name: 'Aerocity Grand Stay', price: 5400 }
    ],
    SupplierB: [
      { hotelId: 'B-DEL-1', name: 'Capital Courtyard Hotel', price: 4200 },
      { hotelId: 'B-DEL-2', name: 'Lutyens Suites', price: 5100 }
    ]
  },
  mumbai: {
    SupplierA: [
      { hotelId: 'A-BOM-1', name: 'Marine View Residency', price: 4500 },
      { hotelId: 'A-BOM-2', name: 'Bandra Bay Hotel', price: 5800 }
    ],
    SupplierB: [
      { hotelId: 'B-BOM-1', name: 'Colaba Harbor Inn', price: 4200 },
      { hotelId: 'B-BOM-2', name: 'Juhu Palm Suites', price: 5600 }
    ]
  },
  bangalore: {
    SupplierA: [
      { hotelId: 'A-BLR-1', name: 'Indiranagar Loft Hotel', price: 4500 },
      { hotelId: 'A-BLR-2', name: 'Whitefield Tech Stay', price: 5200 }
    ],
    SupplierB: [
      { hotelId: 'B-BLR-1', name: 'Koramangala Garden Inn', price: 4200 },
      { hotelId: 'B-BLR-2', name: 'MG Road Central', price: 4950 }
    ]
  },
  goa: {
    SupplierA: [
      { hotelId: 'A-GOA-1', name: 'Calangute Breeze Villa', price: 4500 },
      { hotelId: 'A-GOA-2', name: 'Baga Sunset Resort', price: 6100 }
    ],
    SupplierB: [
      { hotelId: 'B-GOA-1', name: 'Candolim Dune Stay', price: 4200 },
      { hotelId: 'B-GOA-2', name: 'Anjuna Cliff Retreat', price: 5900 }
    ]
  }
};

export function getSupplierHotels(supplier: SupplierId, city: string): Hotel[] {
  const key = city.trim().toLowerCase();
  const cityEntry = HOTEL_CATALOG[key];
  if (!cityEntry) return [];
  // Return fresh copies so callers can safely override prices for demo modes.
  return cityEntry[supplier].map((hotel) => ({ ...hotel }));
}

export function overrideCheapestPrice(hotels: Hotel[], newPrice: number): Hotel[] {
  if (hotels.length === 0) return [];
  let cheapestIndex = 0;
  for (let i = 1; i < hotels.length; i++) {
    if (hotels[i].price < hotels[cheapestIndex].price) {
      cheapestIndex = i;
    }
  }
  return hotels.map((hotel, index) =>
    index === cheapestIndex ? { ...hotel, price: newPrice } : { ...hotel }
  );
}

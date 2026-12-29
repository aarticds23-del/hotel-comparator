export type SupplierId = 'SupplierA' | 'SupplierB';

export type SupplierMode =
  | 'ok'
  | 'discount'
  | 'tie'
  | 'delay'
  | 'slow'
  | 'timeout'
  | 'empty'
  | 'error'
  | 'flaky'
  | 'malformed'
  | 'badrequest';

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

export interface ScenarioSelection {
  supplierA: SupplierMode;
  supplierB: SupplierMode;
}

export interface SearchRequest {
  requestId: string;
  city: string;
  checkIn: string;
  checkOut: string;
  scenario: ScenarioSelection;
}

export interface HotelResult {
  hotelId: string;
  name: string;
  price: number;
  supplier: SupplierId;
}

export type SearchApiResponse =
  | { status: 'ok'; hotel: HotelResult; failedSuppliers: SupplierId[] }
  | { status: 'no_hotels'; message: string; failedSuppliers: SupplierId[] }
  | { status: 'error'; message: string; fields?: Record<string, string> };

export type FormFields = {
  city: string;
  checkIn: string;
  checkOut: string;
};

export type FieldErrors = Partial<Record<'city' | 'checkIn' | 'checkOut', string>>;

export type SearchViewState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; hotel: HotelResult; failedSuppliers: SupplierId[] }
  | { status: 'no_hotels'; message: string; failedSuppliers: SupplierId[] }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

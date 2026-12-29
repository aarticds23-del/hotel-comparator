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

export interface Hotel {
  hotelId: string;
  name: string;
  price: number;
}

export interface HotelResult extends Hotel {
  supplier: SupplierId;
}

export interface ScenarioInput {
  supplierA?: SupplierMode;
  supplierB?: SupplierMode;
}

export interface SearchInput {
  requestId: string;
  city: string;
  checkIn: string;
  checkOut: string;
  scenario: Record<SupplierId, SupplierMode>;
}

export type SupplierOutcome =
  | { supplier: SupplierId; ok: true; hotels: Hotel[] }
  | { supplier: SupplierId; ok: false };

export type WorkflowResult =
  | { status: 'ok'; hotel: HotelResult; failedSuppliers: SupplierId[] }
  | { status: 'no_hotels'; message: string; failedSuppliers: SupplierId[] };

export interface ApiErrorBody {
  status: 'error';
  message: string;
  fields?: Record<string, string>;
}

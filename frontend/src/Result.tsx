import type { SearchViewState } from './types';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

interface ResultProps {
  state: SearchViewState;
}

export function Result({ state }: ResultProps) {
  return (
    <section className="result-area" aria-live="polite" aria-atomic="true">
      {state.status === 'loading' && (
        <div className="card card-loading">
          <span className="spinner" aria-hidden="true" />
          <p>Searching suppliers for the best hotel rate...</p>
        </div>
      )}

      {state.status === 'success' && (
        <div className="card card-success">
          <p className="eyebrow">Best rate found</p>
          <h2>{state.hotel.name}</h2>
          <p className="price">
            {inrFormatter.format(state.hotel.price)}
            <span className="per-night"> / night</span>
          </p>
          <p className="supplier">
            Supplier: <strong>{state.hotel.supplier}</strong>
          </p>
          {state.failedSuppliers.length > 0 && (
            <p className="partial-note">One supplier did not respond</p>
          )}
        </div>
      )}

      {state.status === 'no_hotels' && (
        <div className="card card-neutral">
          <h2>{state.message}</h2>
          <p>Try another city such as Delhi, Mumbai, Bangalore, or Goa.</p>
          {state.failedSuppliers.length > 0 && (
            <p className="partial-note">One supplier did not respond</p>
          )}
        </div>
      )}

      {state.status === 'cancelled' && (
        <div className="card card-neutral">
          <p>Search cancelled.</p>
        </div>
      )}

      {state.status === 'error' && (
        <div className="card card-error" role="alert">
          <h2>Search failed</h2>
          <p>{state.message}</p>
        </div>
      )}
    </section>
  );
}

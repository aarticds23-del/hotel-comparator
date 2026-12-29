import type { FormEvent } from 'react';
import {
  SUPPLIER_MODES,
  type FieldErrors,
  type FormFields,
  type ScenarioSelection,
  type SupplierMode
} from './types';
import { addDaysToLocalDate, getLocalToday } from './validation';

interface SearchFormProps {
  fields: FormFields;
  scenario: ScenarioSelection;
  errors: FieldErrors;
  isLoading: boolean;
  onFieldChange: (field: keyof FormFields, value: string) => void;
  onScenarioChange: (supplier: keyof ScenarioSelection, mode: SupplierMode) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function SearchForm({
  fields,
  scenario,
  errors,
  isLoading,
  onFieldChange,
  onScenarioChange,
  onSubmit,
  onCancel
}: SearchFormProps) {
  const minCheckIn = getLocalToday();
  const minCheckOut = fields.checkIn ? addDaysToLocalDate(fields.checkIn, 1) : addDaysToLocalDate(minCheckIn, 1);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading) return;
    onSubmit();
  };

  return (
    <form className="search-form" onSubmit={handleSubmit} noValidate>
      <div className="field">
        <label htmlFor="city">City</label>
        <input
          id="city"
          name="city"
          type="text"
          value={fields.city}
          onChange={(e) => onFieldChange('city', e.target.value)}
          placeholder="Delhi, Mumbai, Bangalore, Goa"
          disabled={isLoading}
          aria-invalid={Boolean(errors.city)}
          aria-describedby={errors.city ? 'city-error' : undefined}
        />
        {errors.city && (
          <p id="city-error" className="field-error" role="alert">
            {errors.city}
          </p>
        )}
      </div>

      <div className="date-row">
        <div className="field">
          <label htmlFor="checkIn">Check-in</label>
          <input
            id="checkIn"
            name="checkIn"
            type="date"
            value={fields.checkIn}
            min={minCheckIn}
            onChange={(e) => onFieldChange('checkIn', e.target.value)}
            disabled={isLoading}
            aria-invalid={Boolean(errors.checkIn)}
            aria-describedby={errors.checkIn ? 'checkIn-error' : undefined}
          />
          {errors.checkIn && (
            <p id="checkIn-error" className="field-error" role="alert">
              {errors.checkIn}
            </p>
          )}
        </div>

        <div className="field">
          <label htmlFor="checkOut">Check-out</label>
          <input
            id="checkOut"
            name="checkOut"
            type="date"
            value={fields.checkOut}
            min={minCheckOut}
            onChange={(e) => onFieldChange('checkOut', e.target.value)}
            disabled={isLoading}
            aria-invalid={Boolean(errors.checkOut)}
            aria-describedby={errors.checkOut ? 'checkOut-error' : undefined}
          />
          {errors.checkOut && (
            <p id="checkOut-error" className="field-error" role="alert">
              {errors.checkOut}
            </p>
          )}
        </div>
      </div>

      <details className="demo-controls">
        <summary>Demo controls</summary>
        <div className="demo-grid">
          <div className="field">
            <label htmlFor="scenario-supplierA">Supplier A mode</label>
            <select
              id="scenario-supplierA"
              value={scenario.supplierA}
              onChange={(e) => onScenarioChange('supplierA', e.target.value as SupplierMode)}
              disabled={isLoading}
            >
              {SUPPLIER_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="scenario-supplierB">Supplier B mode</label>
            <select
              id="scenario-supplierB"
              value={scenario.supplierB}
              onChange={(e) => onScenarioChange('supplierB', e.target.value as SupplierMode)}
              disabled={isLoading}
            >
              {SUPPLIER_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </div>
        </div>
      </details>

      <div className="actions">
        <button type="submit" className="btn btn-primary" disabled={isLoading}>
          {isLoading ? 'Searching...' : 'Search hotels'}
        </button>

        {isLoading && (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Cancel search
          </button>
        )}
      </div>
    </form>
  );
}

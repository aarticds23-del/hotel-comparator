import { useEffect, useRef, useState } from 'react';
import { searchHotels } from './api';
import { Result } from './Result';
import { SearchForm } from './SearchForm';
import type {
  FieldErrors,
  FormFields,
  ScenarioSelection,
  SearchViewState,
  SupplierMode
} from './types';
import { addDaysToLocalDate, getLocalToday, validateSearchForm } from './validation';

function createInitialFields(): FormFields {
  const today = getLocalToday();
  return {
    city: 'Delhi',
    checkIn: addDaysToLocalDate(today, 1),
    checkOut: addDaysToLocalDate(today, 3)
  };
}

export function App() {
  const [fields, setFields] = useState<FormFields>(createInitialFields);
  const [scenario, setScenario] = useState<ScenarioSelection>({
    supplierA: 'ok',
    supplierB: 'ok'
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [view, setView] = useState<SearchViewState>({ status: 'idle' });

  const abortRef = useRef<AbortController | null>(null);
  const activeRequestRef = useRef(0);

  useEffect(() => {
    return () => {
      // Cancel any in-flight search if the component unmounts.
      abortRef.current?.abort();
    };
  }, []);

  const handleFieldChange = (field: keyof FormFields, value: string) => {
    setFields((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleScenarioChange = (supplier: keyof ScenarioSelection, mode: SupplierMode) => {
    setScenario((prev) => ({ ...prev, [supplier]: mode }));
  };

  const handleCancel = () => {
    activeRequestRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    setView({ status: 'cancelled' });
  };

  const handleSubmit = async () => {
    const validationErrors = validateSearchForm(fields);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestNumber = activeRequestRef.current + 1;
    activeRequestRef.current = requestNumber;

    setErrors({});
    setView({ status: 'loading' });

    const outcome = await searchHotels(
      {
        requestId: crypto.randomUUID(),
        city: fields.city.trim(),
        checkIn: fields.checkIn,
        checkOut: fields.checkOut,
        scenario
      },
      controller.signal
    );

    // Ignore stale responses if the user started or cancelled a newer search.
    if (activeRequestRef.current !== requestNumber) return;
    abortRef.current = null;

    if (outcome.kind === 'cancelled') {
      setView({ status: 'cancelled' });
      return;
    }

    if (outcome.kind === 'error') {
      if (outcome.fields) {
        setErrors({
          city: outcome.fields.city,
          checkIn: outcome.fields.checkIn,
          checkOut: outcome.fields.checkOut
        });
      }
      setView({ status: 'error', message: outcome.message });
      return;
    }

    if (outcome.data.status === 'no_hotels') {
      setView({
        status: 'no_hotels',
        message: outcome.data.message,
        failedSuppliers: outcome.data.failedSuppliers
      });
      return;
    }

    setView({
      status: 'success',
      hotel: outcome.data.hotel,
      failedSuppliers: outcome.data.failedSuppliers
    });
  };

  return (
    <main className="page">
      <header className="header">
        <h1>Hotel Rate Comparator</h1>
        <p className="subtitle">
          Compares live quotes from Supplier A and Supplier B in parallel using Temporal workflows.
        </p>
      </header>

      <section className="panel">
        <SearchForm
          fields={fields}
          scenario={scenario}
          errors={errors}
          isLoading={view.status === 'loading'}
          onFieldChange={handleFieldChange}
          onScenarioChange={handleScenarioChange}
          onSubmit={() => {
            void handleSubmit();
          }}
          onCancel={handleCancel}
        />
      </section>

      <Result state={view} />
    </main>
  );
}

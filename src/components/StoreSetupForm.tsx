import { useState, type FormEvent } from 'react';
import { useDatabase } from '../hooks/DatabaseProvider';
import { setupBusiness, validateBusinessSetup, type BusinessSetupInput } from '../services/businessSetup';
import { describeDatabaseError } from '../db/db';
import { ValidationError, type FieldErrors } from '../lib/validation';
import { PIN_RULES } from '../auth/password';

type Field = keyof BusinessSetupInput;

const FIELDS: { name: Field; label: string; hint?: string; type: string; inputMode?: 'numeric'; autoComplete: string }[] = [
  { name: 'storeName', label: 'Store name', type: 'text', autoComplete: 'organization' },
  { name: 'ownerName', label: 'Owner’s name', type: 'text', autoComplete: 'name' },
  { name: 'ownerUsername', label: 'Owner username', hint: 'Used to sign in', type: 'text', autoComplete: 'username' },
  { name: 'ownerPin', label: 'Owner PIN', hint: PIN_RULES, type: 'password', inputMode: 'numeric', autoComplete: 'new-password' },
];

export function StoreSetupForm() {
  const { db } = useDatabase();
  const [values, setValues] = useState<BusinessSetupInput>({ storeName: '', ownerName: '', ownerUsername: '', ownerPin: '' });
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    const { errors: found } = validateBusinessSetup(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      await setupBusiness(db, values);
      // The live query in the parent swaps this form for the store profile.
    } catch (error) {
      if (error instanceof ValidationError) setErrors(error.fieldErrors as FieldErrors<Field>);
      else setFormError(describeDatabaseError(error));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {FIELDS.map((field) => {
        const error = errors[field.name];
        const describedBy = `${field.name}-desc`;
        return (
          <div key={field.name}>
            <label htmlFor={field.name} className="block text-sm font-semibold text-slate-700">
              {field.label}
            </label>
            <input
              id={field.name}
              name={field.name}
              type={field.type}
              inputMode={field.inputMode}
              autoComplete={field.autoComplete}
              value={values[field.name]}
              onChange={(e) => setValues((v) => ({ ...v, [field.name]: e.target.value }))}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy}
              className={`mt-1 min-h-12 w-full rounded-xl border bg-white px-4 text-base outline-none focus:ring-2 focus:ring-brand-500 ${
                error ? 'border-red-500' : 'border-slate-300'
              }`}
            />
            <p id={describedBy} className={`mt-1 text-xs ${error ? 'text-red-600' : 'text-slate-500'}`}>
              {error ?? field.hint ?? ''}
            </p>
          </div>
        );
      })}
      {formError && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-12 rounded-xl bg-brand-700 font-semibold text-white active:bg-brand-800 disabled:opacity-60"
      >
        {submitting ? 'Saving…' : 'Create store'}
      </button>
    </form>
  );
}

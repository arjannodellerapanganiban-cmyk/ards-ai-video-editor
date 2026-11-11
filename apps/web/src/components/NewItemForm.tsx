"use client";

import { useState, type FormEvent } from "react";

/** Small inline "create" form used for clients and projects. */
export function NewItemForm({
  label,
  placeholder,
  onCreate,
}: {
  label: string;
  placeholder: string;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onCreate(name.trim());
      setName("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="inline-form" onSubmit={submit}>
      <input
        aria-label={label}
        placeholder={placeholder}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={100}
      />
      <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
        {label}
      </button>
      {error && <p className="error-text small">{error}</p>}
    </form>
  );
}

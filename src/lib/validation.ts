export type FieldErrors<T extends string = string> = Partial<Record<T, string>>;

export class ValidationError<T extends string = string> extends Error {
  constructor(public readonly fieldErrors: FieldErrors<T>) {
    super(Object.values(fieldErrors).filter(Boolean).join('. ') || 'Invalid input');
    this.name = 'ValidationError';
  }
}

/** Trims and collapses inner whitespace. */
export function cleanText(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

export function requireLength(value: string, label: string, min: number, max: number): string | null {
  if (value.length < min) return min === 1 ? `${label} is required` : `${label} must be at least ${min} characters`;
  if (value.length > max) return `${label} must be at most ${max} characters`;
  return null;
}

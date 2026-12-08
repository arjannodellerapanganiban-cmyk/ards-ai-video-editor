/**
 * Money helpers. All amounts are stored and computed as integer centavos
 * (₱1.00 === 100). Floating-point arithmetic is never used on money values.
 */

/** An integer amount of Philippine centavos. */
export type Centavos = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export function isCentavos(value: unknown): value is Centavos {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertCentavos(value: unknown, label = 'amount'): asserts value is Centavos {
  if (!isCentavos(value)) {
    throw new MoneyError(`${label} must be a whole number of centavos`);
  }
}

const PESO_PATTERN = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses user input such as "12", "12.5", "₱1,234.56" into centavos using
 * string arithmetic only. Rejects more than two decimal places.
 */
export function parsePeso(input: string, options: { allowNegative?: boolean } = {}): Centavos {
  const cleaned = input.trim().replace(/^₱|^PHP\s*/i, '').replace(/,/g, '').trim();
  const match = PESO_PATTERN.exec(cleaned);
  if (!match) {
    throw new MoneyError('Enter a valid peso amount (up to 2 decimal places)');
  }
  const [, sign, pesos = '0', fraction = ''] = match;
  if (sign && !options.allowNegative) {
    throw new MoneyError('Amount cannot be negative');
  }
  const centavos = BigInt(pesos) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (centavos > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MoneyError('Amount is too large');
  }
  const value = Number(centavos);
  return sign && value !== 0 ? -value : value;
}

const groupFormatter = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });

/** Formats centavos as Philippine pesos, e.g. 123456 -> "₱1,234.56". Exact. */
export function formatPeso(amount: Centavos): string {
  assertCentavos(amount);
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const pesos = Math.trunc(abs / 100); // integer division of a safe integer is exact
  const cents = abs % 100;
  return `${negative ? '-' : ''}₱${groupFormatter.format(pesos)}.${String(cents).padStart(2, '0')}`;
}

export function addCentavos(...amounts: Centavos[]): Centavos {
  let total = 0;
  for (const amount of amounts) {
    assertCentavos(amount);
    total += amount;
  }
  assertCentavos(total, 'total');
  return total;
}

/** Unit price × whole quantity. Quantity must be an integer. */
export function multiplyCentavos(unitPrice: Centavos, quantity: number): Centavos {
  assertCentavos(unitPrice, 'unit price');
  if (!Number.isSafeInteger(quantity)) {
    throw new MoneyError('Quantity must be a whole number');
  }
  const result = unitPrice * quantity;
  assertCentavos(result, 'line total');
  return result;
}

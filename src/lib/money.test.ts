import { describe, expect, it } from 'vitest';
import { addCentavos, formatPeso, MoneyError, multiplyCentavos, parsePeso } from './money';

describe('parsePeso', () => {
  it.each([
    ['0', 0],
    ['12', 1200],
    ['12.5', 1250],
    ['12.05', 1205],
    ['0.10', 10],
    ['₱1,234.56', 123456],
    ['  PHP 99.99 ', 9999],
  ])('parses %s as %i centavos', (input, expected) => {
    expect(parsePeso(input)).toBe(expected);
  });

  it('avoids floating point drift', () => {
    // 0.1 + 0.2 !== 0.3 in floating point; in centavos it is exact.
    expect(addCentavos(parsePeso('0.1'), parsePeso('0.2'))).toBe(parsePeso('0.3'));
    expect(parsePeso('1.15')).toBe(115); // Math.round(1.15 * 100) would also work, 1.005 would not
    expect(parsePeso('8.29')).toBe(829); // 8.29 * 100 === 828.9999999999999
  });

  it.each(['', 'abc', '1.234', '1.2.3', '--1', '1e3'])('rejects %j', (input) => {
    expect(() => parsePeso(input)).toThrow(MoneyError);
  });

  it('rejects negatives unless allowed', () => {
    expect(() => parsePeso('-5')).toThrow(MoneyError);
    expect(parsePeso('-5.25', { allowNegative: true })).toBe(-525);
  });

  it('rejects amounts beyond the safe integer range', () => {
    expect(() => parsePeso('999999999999999999')).toThrow(MoneyError);
  });
});

describe('formatPeso', () => {
  it.each([
    [0, '₱0.00'],
    [5, '₱0.05'],
    [1250, '₱12.50'],
    [123456789, '₱1,234,567.89'],
    [-525, '-₱5.25'],
  ])('formats %i as %s', (input, expected) => {
    expect(formatPeso(input)).toBe(expected);
  });

  it('rejects non-integer amounts', () => {
    expect(() => formatPeso(12.5)).toThrow(MoneyError);
  });
});

describe('arithmetic', () => {
  it('multiplies by whole quantities only', () => {
    expect(multiplyCentavos(1250, 3)).toBe(3750);
    expect(() => multiplyCentavos(1250, 1.5)).toThrow(MoneyError);
  });

  it('rejects non-integer operands', () => {
    expect(() => addCentavos(100, 0.5)).toThrow(MoneyError);
  });
});

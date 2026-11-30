import {parseDecimal} from './decimal';

describe('parseDecimal', () => {
  it('reads a decimal comma or a dot', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal(' 12.50 ')).toBe(12.5);
    expect(parseDecimal('-3,2')).toBe(-3.2);
    expect(parseDecimal('70')).toBe(70);
  });

  it('gives undefined for nothing or for text that is not a number', () => {
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('  ')).toBeUndefined();
    expect(parseDecimal('abc')).toBeUndefined();
    expect(parseDecimal('1,2,3')).toBeUndefined();
  });
});

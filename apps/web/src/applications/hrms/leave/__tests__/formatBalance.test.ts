import { describe, expect, it } from 'vitest';
import { formatBalance } from '../components/leaveDisplay';

describe('formatBalance', () => {
  it('follows the balance precision setting and never rounds up', () => {
    expect(formatBalance(12.5, 'two_decimals')).toBe('12.50');
    expect(formatBalance(12.75, 'half')).toBe('12.5');
    expect(formatBalance(12, 'half')).toBe('12.0');
    expect(formatBalance(12.5, 'whole_numbers')).toBe('12');
    expect(formatBalance(-0.5, 'whole_numbers')).toBe('-1');
    expect(formatBalance(12.5)).toBe('12.5');
  });
});

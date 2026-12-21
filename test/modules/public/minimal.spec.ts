import { describe, it, expect } from 'vitest';
import { parsePhoneNumber } from 'libphonenumber-js';

describe('minimal', () => {
  it('should load libphonenumber-js default', () => {
    const p = parsePhoneNumber('+85512345678', 'KH');
    expect(p?.isValid()).toBe(true);
  });
});

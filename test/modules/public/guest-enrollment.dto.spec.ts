import 'libphonenumber-js/max';

import { describe, it, expect } from 'vitest';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';

import { GuestEnrollmentDto } from '../../../src/modules/public/dto/guest-enrollment.dto.js';

const baseValidInput = {
  batchId: '7c61a54e-93e5-4a12-85a3-4d5c20c3d902',
  firstName: 'Sok',
  lastName: 'Lim',
  email: 'SokLim@Example.COM',
  phoneNumber: '+85512345678',
  acceptedTerms: true,
};

const validateDto = async (input: Record<string, unknown>) => {
  const dto = plainToInstance(GuestEnrollmentDto, input) as GuestEnrollmentDto;
  return validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
};

const propertyHasError = (errors: unknown[], property: string) =>
  errors.some(
    (error) =>
      (error as { property: string }).property === property,
  );

describe('GuestEnrollmentDto', () => {
  it('should pass for a valid guest registration', async () => {
    const errors = await validateDto(baseValidInput);
    expect(errors).toHaveLength(0);
  });

  it('should normalize email to lowercase', async () => {
    const dto = plainToInstance(GuestEnrollmentDto, baseValidInput) as GuestEnrollmentDto;
    expect(dto.email).toBe('soklim@example.com');
  });

  it('should fail when batchId is missing', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      batchId: undefined,
    });
    expect(errors.length).toBeGreaterThan(0);
    expect(propertyHasError(errors, 'batchId')).toBe(true);
  });

  it('should fail for an invalid UUID', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      batchId: 'not-a-uuid',
    });
    expect(propertyHasError(errors, 'batchId')).toBe(true);
  });

  it('should fail when firstName is missing', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      firstName: undefined,
    });
    expect(propertyHasError(errors, 'firstName')).toBe(true);
  });

  it('should accept a Khmer name', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      firstName: 'សុខ',
      lastName: 'លឹម',
    });
    expect(errors).toHaveLength(0);
  });

  it('should fail for an invalid email', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      email: 'not-an-email',
    });
    expect(propertyHasError(errors, 'email')).toBe(true);
  });

  it('should fail for an invalid Cambodian phone number', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      phoneNumber: '123',
    });
    expect(propertyHasError(errors, 'phoneNumber')).toBe(true);
  });

  it('should fail for an invalid promotion code format', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      promoCode: 'lower case!',
    });
    expect(propertyHasError(errors, 'promoCode')).toBe(true);
  });

  it('should accept a valid uppercase promotion code', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      promoCode: 'EARLYBIRD2026',
    });
    expect(errors).toHaveLength(0);
  });

  it('should normalize promotion code to uppercase', async () => {
    const dto = plainToInstance(GuestEnrollmentDto, {
      ...baseValidInput,
      promoCode: 'earlybird2026',
    }) as GuestEnrollmentDto;
    expect(dto.promoCode).toBe('EARLYBIRD2026');
  });

  it('should fail when terms are not accepted', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      acceptedTerms: false,
    });
    expect(propertyHasError(errors, 'acceptedTerms')).toBe(true);
  });

  it('should fail when terms are missing', async () => {
    const { acceptedTerms: _acceptedTerms, ...input } = baseValidInput;
    const errors = await validateDto(input);
    expect(propertyHasError(errors, 'acceptedTerms')).toBe(true);
  });

  it('should reject the unexpected finalAmount property', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      finalAmount: 5,
    });
    expect(errors.length).toBeGreaterThan(0);
    expect(propertyHasError(errors, 'finalAmount')).toBe(true);
  });

  it('should reject the unexpected price property', async () => {
    const errors = await validateDto({
      ...baseValidInput,
      price: 100,
    });
    expect(errors.length).toBeGreaterThan(0);
    expect(propertyHasError(errors, 'price')).toBe(true);
  });

  it('should trim whitespace from names', async () => {
    const dto = plainToInstance(GuestEnrollmentDto, {
      ...baseValidInput,
      firstName: '  Sok  ',
      lastName: '  Lim  ',
    }) as GuestEnrollmentDto;
    expect(dto.firstName).toBe('Sok');
    expect(dto.lastName).toBe('Lim');
  });

  it('should trim whitespace from phone number', async () => {
    const dto = plainToInstance(GuestEnrollmentDto, {
      ...baseValidInput,
      phoneNumber: '  +85512345678  ',
    }) as GuestEnrollmentDto;
    expect(dto.phoneNumber).toBe('+85512345678');
  });
});

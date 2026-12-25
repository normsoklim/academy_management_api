import { describeOAuthError } from './oauth-error.js';

describe('describeOAuthError', () => {
  it('reports a cancelled sign-in when the user denies consent', () => {
    expect(describeOAuthError({ message: 'access_denied' })).toBe(
      'Google sign-in was cancelled.',
    );
    expect(describeOAuthError({ code: 'access_denied' })).toBe(
      'Google sign-in was cancelled.',
    );
  });

  it('reports an expired link for an invalid grant', () => {
    expect(describeOAuthError({ code: 'invalid_grant' })).toBe(
      'The Google sign-in link expired. Please try again.',
    );
    expect(describeOAuthError({ code: 'invalid_request' })).toBe(
      'The Google sign-in link expired. Please try again.',
    );
  });

  it('falls back to a generic message for unknown failures', () => {
    expect(describeOAuthError(undefined)).toBe(
      'Google sign-in failed. Please try again.',
    );
    expect(describeOAuthError({ code: 'server_error' })).toBe(
      'Google sign-in failed. Please try again.',
    );
    expect(describeOAuthError('boom')).toBe(
      'Google sign-in failed. Please try again.',
    );
  });

  it('uses the provider name in Microsoft messages', () => {
    expect(describeOAuthError({ code: 'access_denied' }, 'Microsoft')).toBe(
      'Microsoft sign-in was cancelled.',
    );
    expect(describeOAuthError({ code: 'invalid_grant' }, 'Microsoft')).toBe(
      'The Microsoft sign-in link expired. Please try again.',
    );
    expect(describeOAuthError(undefined, 'Microsoft')).toBe(
      'Microsoft sign-in failed. Please try again.',
    );
  });
});

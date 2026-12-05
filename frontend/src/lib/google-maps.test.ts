import { describe, expect, it } from 'vitest';
import { googleMapsHref } from './google-maps';

describe('google Maps links', () => {
  it('accepts a secure Google Maps URL and rejects other hosts or protocols', () => {
    expect(googleMapsHref('https://maps.google.com/?q=office')).toBe(
      'https://maps.google.com/?q=office',
    );
    expect(googleMapsHref('javascript:alert(1)')).toBe('');
    expect(googleMapsHref('https://example.com/maps')).toBe('');
  });
});

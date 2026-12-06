import { describe, expect, it } from 'vitest';
import { fingerprintOf, placeOf, scrub, withoutIds } from './scrub.js';

describe('scrub', () => {
  it('takes out emails, card numbers, tokens and passwords', () => {
    const text = scrub(
      'amy@talasey.co.uk paid 4242 4242 4242 4242 with Bearer abc.def.ghi and password=hunter2',
    );
    expect(text).not.toContain('amy@talasey.co.uk');
    expect(text).not.toContain('4242 4242');
    expect(text).not.toContain('abc.def.ghi');
    expect(text).not.toContain('hunter2');
  });

  it('keeps page ids whole, even ones full of digits', () => {
    const page = '/content/edit/12345678-1234-4123-8123-123456789012/';
    expect(scrub(page)).toBe(page);
    expect(placeOf(scrub(page))).toBe('/content/edit/:id/');
  });

  it('keeps a message with an id readable', () => {
    expect(scrub(withoutIds('Saving content-c3c0277c-786b-49e3-b711-dd95ea3593c3 failed'))).toBe(
      'Saving content-:id failed',
    );
  });
});

describe('placeOf and fingerprintOf', () => {
  it('treats the same page with different ids as one place', () => {
    expect(placeOf('/content/edit/c3c0277c-786b-49e3-b711-dd95ea3593c3/?x=1')).toBe(
      '/content/edit/:id/',
    );
    expect(fingerprintOf('admin', 'Sending 1 failed', '/admin/products/12/')).toBe(
      fingerprintOf('admin', 'Sending 2 failed', '/admin/products/99/'),
    );
  });
});

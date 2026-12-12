import { normalizePhone, smsUrl, whatsappUrl } from '../src/domain/reminders';

describe('normalizePhone', () => {
  it.each([
    ['+57 300 123 4567', '57', '573001234567'],
    ['300 123 4567', '57', '573001234567'],
    ['0034 612 345 678', '57', '34612345678'],
    ['612345678', '34', '34612345678'],
    ['(55) 1234-5678', '52', '525512345678'],
    ['5212345678', '52', '525212345678'],
    ['525512345678', '52', '525512345678'],
    ['11 1234-5678', '54', '5491112345678'],
    ['011 15 1234-5678', '54', '5491112345678'],
    ['0351 15 123-4567', '54', '5493511234567'],
    ['+54 9 11 1234 5678', '54', '5491112345678'],
    ['+54 11 1234 5678', '57', '5491112345678'],
  ])('%s with +%s -> %s', (raw, cc, out) => {
    expect(normalizePhone(raw, cc)).toBe(out);
  });
  it('rejects junk', () => {
    expect(normalizePhone('', '57')).toBeNull();
    expect(normalizePhone('123', '57')).toBeNull();
    expect(normalizePhone(null, '57')).toBeNull();
  });
});

describe('links', () => {
  it('builds wa.me links with encoded text', () => {
    expect(whatsappUrl('573001234567', 'Hola & ¿qué tal?')).toBe('https://wa.me/573001234567?text=Hola%20%26%20%C2%BFqu%C3%A9%20tal%3F');
    expect(whatsappUrl(null, 'x')).toBe('https://wa.me/?text=x');
    expect(smsUrl('+34', 'a b')).toBe('sms:+34?body=a%20b');
  });
});

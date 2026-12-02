import { redactPii, scrubLogText } from './redact';

describe('redactPii', () => {
  it('replaces each value with a typed, numbered placeholder and reuses it for repeats', () => {
    const result = redactPii(
      'I am anna@example.com (again ANNA@example.com), phone +49 30 1234567, IBAN DE89370400440532013000, card 4111111111111111, ip 203.0.113.9. My name is Anna Weber.',
    );
    expect(result.text).toBe(
      'I am [EMAIL_1] (again [EMAIL_1]), phone [PHONE_1], IBAN [IBAN_1], card [CARD_1], ip [IP_1]. My name is [NAME_1].',
    );
    expect(result.redacted).toBe(true);
    expect(result.counts).toEqual({ EMAIL: 1, PHONE: 1, IBAN: 1, CARD: 1, IP: 1, NAME: 1 });
    expect(result.total).toBe(6);
  });

  it('numbers different values of one type in order', () => {
    expect(redactPii('a@example.com then b@example.com').text).toBe('[EMAIL_1] then [EMAIL_2]');
  });

  it('leaves clean text untouched', () => {
    const text = 'How do I export the VAT report for order 0012345678?';
    expect(redactPii(text)).toEqual({ text, redacted: false, counts: {}, total: 0 });
  });

  it('lets the IBAN win over a phone-shaped digit run inside it', () => {
    expect(redactPii('IBAN NL91 ABNA 0417 1643 00').text).toBe('IBAN [IBAN_1]');
  });

  it('can be limited to some types', () => {
    expect(redactPii('a@example.com +49 30 1234567', { types: ['EMAIL'] }).text).toBe(
      '[EMAIL_1] +49 30 1234567',
    );
  });
});

describe('scrubLogText', () => {
  it('keeps ids and timestamps intact while removing emails and cards', () => {
    const line =
      '{"time":"2026-12-03T10:15:30.123Z","requestId":"41111111-1111-1111-1111-111111111111","msg":"x anna@example.com 4111111111111111"}';
    expect(scrubLogText(line)).toBe(
      '{"time":"2026-12-03T10:15:30.123Z","requestId":"41111111-1111-1111-1111-111111111111","msg":"x [EMAIL_1] [CARD_1]"}',
    );
  });
});

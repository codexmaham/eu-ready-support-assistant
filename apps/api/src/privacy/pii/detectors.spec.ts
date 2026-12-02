import {
  detectCards,
  detectEmails,
  detectIbans,
  detectIps,
  detectNames,
  detectPhones,
  ibanChecksumValid,
  luhnValid,
} from './index';

const values = (matches: Array<{ value: string }>) => matches.map((match) => match.value);

describe('email detector', () => {
  it('finds addresses with subdomains, plus tags, and trailing punctuation', () => {
    expect(
      values(detectEmails('Mail anna.schmidt+billing@mail.example.de, or ops@example.com.')),
    ).toEqual(['anna.schmidt+billing@mail.example.de', 'ops@example.com']);
  });

  it('ignores handles, local hosts, and double dots', () => {
    expect(detectEmails('Ping @harborleaf or root@localhost or a..b@example.com')).toEqual([]);
  });
});

describe('phone detector', () => {
  it('finds E.164 and international numbers', () => {
    expect(
      values(detectPhones('Call +49 30 1234567 or +33612345678 or 0044 20 7946 0958.')),
    ).toEqual(['+49 30 1234567', '+33612345678', '0044 20 7946 0958']);
  });

  it('finds common EU national formats', () => {
    expect(values(detectPhones('Berlin 030 12345678, Paris 06 12 34 56 78'))).toEqual([
      '030 12345678',
      '06 12 34 56 78',
    ]);
  });

  it('does not flag order numbers, invoice ids, dates, or short codes', () => {
    const text = [
      'Order 0012345678 shipped.',
      'Invoice #0451234567 is unpaid.',
      'Ref: 0098765432',
      'Due 03.12.2026 at 10',
      'Reset code 123456',
      'Order number 4815162342',
      'Invoice INV-2026-000123',
    ].join('\n');
    expect(detectPhones(text)).toEqual([]);
  });
});

describe('IBAN detector', () => {
  it('validates the mod-97 checksum', () => {
    expect(ibanChecksumValid('DE89370400440532013000')).toBe(true);
    expect(ibanChecksumValid('DE89370400440532013001')).toBe(false);
  });

  it('finds compact and grouped IBANs without swallowing the next word', () => {
    expect(
      values(
        detectIbans('Pay DE89 3704 0044 0532 0130 00 AND then GB82WEST12345698765432 today'),
      ),
    ).toEqual(['DE89 3704 0044 0532 0130 00', 'GB82WEST12345698765432']);
  });

  it('ignores checksum failures, unknown countries, and SKUs', () => {
    expect(
      detectIbans('DE89 3704 0044 0532 0130 01, XX12345678901234567890, SKU AB12-3456'),
    ).toEqual([]);
  });
});

describe('card detector', () => {
  it('checks Luhn', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
    expect(luhnValid('4111111111111112')).toBe(false);
  });

  it('finds Visa, Mastercard, and Amex layouts', () => {
    expect(
      values(
        detectCards('Card 4111 1111 1111 1111, 5555-5555-5555-4444 and amex 3782 822463 10005'),
      ),
    ).toEqual(['4111 1111 1111 1111', '5555-5555-5555-4444', '3782 822463 10005']);
  });

  it('does not flag order numbers, Luhn failures, mixed separators, or uuids', () => {
    const text = [
      'Order 1234567890123456',
      'Tracking 9400111202555842332642',
      'Bad 4111 1111 1111 1112',
      'Mixed 4111 1111-1111 1111',
      'Id 41111111-1111-1111-1111-111111111111',
      'Order number 7992739871300',
    ].join('\n');
    expect(detectCards(text)).toEqual([]);
  });
});

describe('IP detector', () => {
  it('finds IPv4 and IPv6 addresses', () => {
    expect(
      values(detectIps('From 192.168.10.24 and 2001:db8:85a3::8a2e:370:7334, then 10.0.0.1.')),
    ).toEqual(['192.168.10.24', '10.0.0.1', '2001:db8:85a3::8a2e:370:7334']);
  });

  it('ignores versions, out-of-range octets, and clock times', () => {
    expect(detectIps('v1.2.3.4, 1.2.3.4.5, 999.1.1.1, at 12:30:45, ratio 3:2')).toEqual([]);
  });
});

describe('name detector', () => {
  it('finds names only after an explicit cue', () => {
    expect(
      values(detectNames('Hi, my name is Anna van Dijk and I need help.\nRegards,\nLukas Meier')),
    ).toEqual(['Anna van Dijk', 'Lukas Meier']);
  });

  it('does not guess at capitalised words without a cue', () => {
    expect(
      detectNames('Harborleaf Invoices lets Owners Export VAT Reports. Name: Harborleaf'),
    ).toEqual([]);
  });
});

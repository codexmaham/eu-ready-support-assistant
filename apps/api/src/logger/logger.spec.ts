import { captureLogLines, logger } from './logger';

describe('logger PII backstop', () => {
  afterEach(() => {
    logger.level = 'silent';
  });

  it('scrubs emails, IBANs, and card numbers from every line and censors known keys', () => {
    const lines: string[] = [];
    const restore = captureLogLines((line) => lines.push(line));
    logger.level = 'info';
    try {
      logger.info(
        { email: 'anna@example.com', question: 'raw question text', note: 'card 4111 1111 1111 1111' },
        'mistake: DE89370400440532013000 and lukas@example.org',
      );
    } finally {
      restore();
    }
    const text = lines.join('');
    expect(text).toContain('[REDACTED]');
    expect(text).toContain('[CARD_1]');
    expect(text).not.toContain('anna@example.com');
    expect(text).not.toContain('lukas@example.org');
    expect(text).not.toContain('raw question text');
    expect(text).not.toContain('4111 1111 1111 1111');
    expect(text).not.toContain('DE89370400440532013000');
    expect(JSON.parse(lines[0] ?? '{}')).toEqual(
      expect.objectContaining({ level: 'info', slice: 4 }),
    );
  });
});

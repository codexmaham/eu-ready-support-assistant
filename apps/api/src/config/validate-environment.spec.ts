import { validateEnvironment } from './validate-environment';

const valid = {
  DATABASE_URL: 'postgresql://esa:esa_local_dev@127.0.0.1:54329/esa',
  WEB_ORIGINS: 'http://127.0.0.1:43123,http://localhost:43123',
};

describe('validateEnvironment', () => {
  it('applies slice 1 defaults', () => {
    const env = validateEnvironment(valid);
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(43110);
    expect(env.LOG_LEVEL).toBe('info');
    expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  });

  it('coerces PORT from a string', () => {
    const env = validateEnvironment({ ...valid, PORT: '43110' });
    expect(env.PORT).toBe(43110);
  });

  it('rejects a missing database url', () => {
    expect(() =>
      validateEnvironment({ WEB_ORIGINS: valid.WEB_ORIGINS }),
    ).toThrow(/DATABASE_URL/);
  });

  it('rejects an origin that is not an origin', () => {
    expect(() =>
      validateEnvironment({
        ...valid,
        WEB_ORIGINS: 'http://127.0.0.1:43123/chat',
      }),
    ).toThrow(/WEB_ORIGINS/);
  });

  it('rejects an unknown log level', () => {
    expect(() =>
      validateEnvironment({ ...valid, LOG_LEVEL: 'loud' }),
    ).toThrow(/LOG_LEVEL/);
  });
});

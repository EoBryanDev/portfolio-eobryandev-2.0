import {
  describeDatabaseTarget,
  redactSecrets,
  summarizeDatabaseError,
} from './redact';

const URL =
  'postgresql://eobryandev_portifolio_ro:S3cretPw@pg-main-rw:5432/db?sslmode=require';

describe('redactSecrets', () => {
  it('strips connection URLs and password / connectionString pairs', () => {
    const out = redactSecrets(
      `connect failed for ${URL}; password=S3cretPw connectionString: "${URL}"`,
    );

    expect(out).not.toContain('S3cretPw');
    expect(out).not.toContain('pg-main-rw');
    expect(out).toContain('[redacted]');
  });

  it('keeps harmless text', () => {
    expect(redactSecrets('connection terminated')).toBe(
      'connection terminated',
    );
  });
});

describe('summarizeDatabaseError', () => {
  it('drops connectionString and password carried by a pg-style error', () => {
    const error = Object.assign(new Error(`getaddrinfo ENOTFOUND for ${URL}`), {
      code: 'ENOTFOUND',
      connectionString: URL,
      password: 'S3cretPw',
      options: { password: 'S3cretPw' },
    });

    const summary = summarizeDatabaseError(error);
    const serialized = JSON.stringify(summary);

    expect(summary.code).toBe('ENOTFOUND');
    expect(serialized).not.toContain('S3cretPw');
    expect(serialized).not.toContain('connectionString');
    expect(Object.keys(summary).sort()).toEqual(['code', 'message', 'name']);
  });

  it('handles non-Error values', () => {
    expect(summarizeDatabaseError('boom').message).toBe(
      'Unknown database error',
    );
  });
});

describe('describeDatabaseTarget', () => {
  it('prints host and database only', () => {
    const target = describeDatabaseTarget(URL);

    expect(target).toBe('pg-main-rw:5432/db');
    expect(target).not.toContain('S3cretPw');
    expect(target).not.toContain('eobryandev_portifolio_ro');
  });

  it('does not echo an unparseable value', () => {
    expect(describeDatabaseTarget('not a url secret')).toBe('unparseable');
  });
});

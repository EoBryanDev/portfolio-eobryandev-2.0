import { Client } from 'pg';

interface IConnectionParameters {
  ssl?: unknown;
}

function sslFor(query: string): unknown {
  const client = new Client({
    connectionString: `postgresql://u:p@pg-main-rw.databases.svc.cluster.local:5432/db?${query}`,
  });
  return (client as unknown as { connectionParameters: IConnectionParameters })
    .connectionParameters.ssl;
}

// D-221-2: the CNPG CA is self-signed. With uselibpqcompat=true, sslmode=require must
// mean "encrypt, do not verify" as in libpq, or every connection fails in production.
describe('pg 8.23.1 uselibpqcompat (D-221-2)', () => {
  it('sslmode=require + uselibpqcompat=true encrypts without verifying the CA', () => {
    expect(sslFor('sslmode=require&uselibpqcompat=true')).toEqual({
      rejectUnauthorized: false,
    });
  });

  it('control: sslmode=require without it verifies (would fail on the CNPG CA)', () => {
    expect(sslFor('sslmode=require')).not.toEqual({
      rejectUnauthorized: false,
    });
  });

  it('sslmode=disable leaves TLS off (CI and the ephemeral compose)', () => {
    expect(sslFor('sslmode=disable')).toBe(false);
  });
});

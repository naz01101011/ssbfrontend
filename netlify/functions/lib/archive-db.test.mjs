import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sslOptions, searchWords, titleSearch } from './archive-db.mjs';

const PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIU\nAbCd==\n-----END CERTIFICATE-----';

describe('sslOptions', () => {
  it('is off unless ARCHIVE_DB_SSL is "true"', () => {
    assert.equal(sslOptions({}), undefined);
    assert.equal(sslOptions({ ARCHIVE_DB_SSL: 'false', ARCHIVE_DB_SSL_CA: PEM }), undefined);
  });

  it('checks against the public CAs without ARCHIVE_DB_SSL_CA', () => {
    assert.deepEqual(sslOptions({ ARCHIVE_DB_SSL: 'true' }), { rejectUnauthorized: true });
    assert.deepEqual(sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: '  ' }), { rejectUnauthorized: true });
  });

  it('accepts the CA as PEM text', () => {
    assert.deepEqual(sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: PEM }), { rejectUnauthorized: true, ca: PEM });
  });

  it('accepts PEM with literal \\n (single-line environment variable)', () => {
    const oneLine = PEM.replace(/\n/g, '\\n');
    assert.equal(sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: oneLine }).ca, PEM);
  });

  it('accepts the PEM base64-encoded', () => {
    const b64 = Buffer.from(PEM).toString('base64');
    assert.equal(sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: b64 }).ca, PEM);
  });

  it('never turns the certificate check off', () => {
    assert.equal(sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: PEM }).rejectUnauthorized, true);
  });

  it('rejects a value that is not a certificate', () => {
    assert.throws(() => sslOptions({ ARCHIVE_DB_SSL: 'true', ARCHIVE_DB_SSL_CA: 'bm90IGEgY2VydA==' }), /not a PEM/);
  });
});

describe('title search', () => {
  it('splits the term into words, lower case, no repeats, at most 8', () => {
    assert.deepEqual(searchWords('  Telecabina   Bâlea telecabina '), ['telecabina', 'bâlea']);
    assert.deepEqual(searchWords('a b c d e f g h i j'), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
    assert.deepEqual(searchWords('cod - galben !'), ['cod', 'galben']);
    assert.deepEqual(searchWords(''), []);
  });

  it('needs every word, anywhere in the title', () => {
    assert.deepEqual(titleSearch('telecabina balea'), {
      where: 'a.title LIKE ? AND a.title LIKE ?',
      params: ['%telecabina%', '%balea%'],
    });
  });

  it('escapes LIKE wildcards inside a word', () => {
    assert.deepEqual(titleSearch('100% a_b').params, ['%100\\%%', '%a\\_b%']);
  });
});

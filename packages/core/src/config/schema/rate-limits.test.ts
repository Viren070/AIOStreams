import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { rateLimitsSchema } from './rate-limits.js';

describe('rateLimitsSchema.exemptIps', () => {
  it('defaults to an empty opt-in list and hot-reloads without restart', () => {
    assert.deepEqual(rateLimitsSchema.exemptIps.default, []);
    assert.equal(rateLimitsSchema.exemptIps.env, 'RATE_LIMIT_EXEMPT_IPS');
    assert.equal(rateLimitsSchema.exemptIps.requiresRestart, false);
    assert.equal(rateLimitsSchema.exemptIps.secret, false);
  });

  it('parses comma-separated env strings and arrays', () => {
    assert.deepEqual(
      rateLimitsSchema.exemptIps.schema.parse(
        ' loopback, 172.18.0.1 , 10.0.0.0/8 , '
      ),
      ['loopback', '172.18.0.1', '10.0.0.0/8']
    );
    assert.deepEqual(rateLimitsSchema.exemptIps.schema.parse(''), []);
    assert.deepEqual(
      rateLimitsSchema.exemptIps.schema.parse(['loopback', 'uniquelocal']),
      ['loopback', 'uniquelocal']
    );
  });
});

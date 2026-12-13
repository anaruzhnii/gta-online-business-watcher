// Minimal expect() over node:test, covering only the matchers the tests use. No dependencies.
const assert = require('node:assert/strict')
const { describe, it } = require('node:test')

const plain = (x) => JSON.parse(JSON.stringify(x))

function expect(actual) {
  return {
    toBe: (e) => assert.strictEqual(actual, e),
    toEqual: (e) => assert.deepStrictEqual(plain(actual), plain(e)),
    toBeCloseTo: (e, digits = 2) =>
      assert.ok(Math.abs(actual - e) < 10 ** -digits / 2, `${actual} is not close to ${e} (${digits} digits)`),
    toBeLessThan: (e) => assert.ok(actual < e, `${actual} is not less than ${e}`),
    toBeNull: () => assert.strictEqual(actual, null),
    toBeUndefined: () => assert.strictEqual(actual, undefined),
    toHaveLength: (n) => assert.strictEqual(actual.length, n),
  }
}

module.exports = { describe, it, expect }

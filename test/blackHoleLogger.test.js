import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { blackHoleLogger } from '../dist/blackHoleLogger.js'

describe('blackHoleLogger', () => {
  it('is frozen', () => {
    assert.ok(Object.isFrozen(blackHoleLogger))
  })

  it('has all LoggerInterface methods', () => {
    for (const method of ['debug', 'info', 'warn', 'error', 'verbose']) {
      assert.equal(typeof blackHoleLogger[method], 'function', `missing method: ${method}`)
    }
  })

  it('methods do not throw', () => {
    assert.doesNotThrow(() => blackHoleLogger.debug('msg'))
    assert.doesNotThrow(() => blackHoleLogger.info('msg'))
    assert.doesNotThrow(() => blackHoleLogger.warn('msg'))
    assert.doesNotThrow(() => blackHoleLogger.error('msg'))
    assert.doesNotThrow(() => blackHoleLogger.verbose('msg'))
  })

  it('methods return undefined', () => {
    assert.equal(blackHoleLogger.debug('x'), undefined)
    assert.equal(blackHoleLogger.info('x'), undefined)
  })
})

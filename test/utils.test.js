import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { basename, sep } from 'node:path'
import { resolveDaemonFile } from '../dist/utils.js'

describe('resolveDaemonFile', () => {
  it('returns .ts extension when importMeta.url ends in .ts', () => {
    const result = resolveDaemonFile({ url: 'file:///project/src/DaemonClient.ts' }, '../daemon-main')
    assert.equal(basename(result), 'daemon-main.ts')
  })

  it('returns .js extension when importMeta.url ends in .js', () => {
    const result = resolveDaemonFile({ url: 'file:///project/dist/DaemonClient.js' }, '../daemon-main')
    assert.equal(basename(result), 'daemon-main.js')
  })

  it('resolves relative path one level up', () => {
    const result = resolveDaemonFile({ url: 'file:///project/src/sub/DaemonClient.ts' }, '../daemon-main')
    // dirname of sub/DaemonClient.ts is sub/, one level up lands in src/
    const parts = result.split(sep)
    assert.equal(parts.at(-1), 'daemon-main.ts')
    assert.equal(parts.at(-2), 'src')
  })

  it('resolves relative path in the same directory', () => {
    const result = resolveDaemonFile({ url: 'file:///project/src/DaemonClient.ts' }, './sibling')
    assert.equal(basename(result), 'sibling.ts')
  })
})

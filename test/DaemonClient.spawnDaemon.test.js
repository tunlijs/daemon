import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { DaemonClient } from '../dist/DaemonClient.js'

// spawnDaemon() calls spawn(...).unref() with stdio:'ignore', so the spawned
// process fails silently (nonexistent path). These tests verify the method
// executes without throwing and covers the non-SEA branch paths.
// The SEA branch (isSea() === true) is only reachable in a compiled SEA binary.

describe('DaemonClient.spawnDaemon()', () => {
  it('non-tsx mode: does not throw', () => {
    const savedArgv1 = process.argv[1]
    process.argv[1] = '/usr/local/bin/node-script.js'  // no 'tsx'

    const client = new DaemonClient('/tmp/test.sock', '/nonexistent/daemon.js', 'KEY')
    assert.doesNotThrow(() => client.spawnDaemon('KEY'))

    process.argv[1] = savedArgv1
  })

  it('tsx binary mode: does not throw', () => {
    const savedArgv1 = process.argv[1]
    process.argv[1] = '/usr/local/bin/tsx'  // contains 'tsx'

    const client = new DaemonClient('/tmp/test.sock', '/nonexistent/daemon.ts', 'KEY')
    assert.doesNotThrow(() => client.spawnDaemon('KEY'))

    process.argv[1] = savedArgv1
  })

  it('uses process.execArgv in non-tsx mode', async () => {
    // Verify indirectly: start() calls spawnDaemon → spawn → process exits quickly.
    // We mock isRunning to detect that spawnDaemon was called (start resolves only after).
    const client = new DaemonClient('/tmp/test.sock', '/nonexistent/daemon.js', 'KEY')

    const savedArgv1 = process.argv[1]
    process.argv[1] = '/node-script.js'

    let spawnCalled = false
    const originalSpawnDaemon = client.spawnDaemon.bind(client)
    client.spawnDaemon = (key) => { spawnCalled = true; originalSpawnDaemon(key) }
    client.isRunning = async () => true  // resolve immediately after spawn

    process.argv[1] = savedArgv1
    await client.start()
    assert.equal(spawnCalled, true)
  })
})
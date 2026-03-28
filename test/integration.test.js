import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { DaemonClient } from '../dist/DaemonClient.js'
import { DaemonServer } from '../dist/DaemonServer.js'

// DaemonServer.shutdown() calls process.exit(0)
process.exit = () => {}
process.setMaxListeners(100)

const tmpSocket = () => join(tmpdir(), `int-${randomBytes(4).toString('hex')}.sock`)

async function startStack(socketPath) {
  const server = new DaemonServer(socketPath)
  const client = new DaemonClient(socketPath, '/nonexistent', 'KEY')
  server.createServer((_req, _socket, e) => { throw e })
  await server.listen()
  return { server, client }
}

describe('DaemonClient + DaemonServer integration', () => {
  it('client.send() receives the response written by the server listener', async () => {
    const path = tmpSocket()
    const { server, client } = await startStack(path)
    after(() => { server.shutdown(); try { unlinkSync(path) } catch {} })

    server.on('ping', (_req, socket) => socket.write({ pong: true }))

    const response = await client.send({ type: 'ping' })
    assert.deepEqual(response, { pong: true })
  })

  it('request payload is passed to the listener intact', async () => {
    const path = tmpSocket()
    const { server, client } = await startStack(path)
    after(() => { server.shutdown(); try { unlinkSync(path) } catch {} })

    server.on('echo', (req, socket) => socket.write({ value: req.value }))

    const response = await client.send({ type: 'echo', value: 'hello world' })
    assert.equal(response.value, 'hello world')
  })

  it('multiple sequential requests all resolve correctly', async () => {
    const path = tmpSocket()
    const { server, client } = await startStack(path)
    after(() => { server.shutdown(); try { unlinkSync(path) } catch {} })

    server.on('inc', (req, socket) => socket.write({ result: req.n + 1 }))

    for (let i = 0; i < 5; i++) {
      const res = await client.send({ type: 'inc', n: i })
      assert.equal(res.result, i + 1)
    }
  })

  it('isRunning() returns true once the server is listening', async () => {
    const path = tmpSocket()
    const { server, client } = await startStack(path)
    after(() => { server.shutdown(); try { unlinkSync(path) } catch {} })

    assert.equal(await client.isRunning(), true)
  })

  it('isRunning() returns false after server shuts down', async () => {
    const path = tmpSocket()
    const { server, client } = await startStack(path)

    assert.equal(await client.isRunning(), true)
    server.shutdown()
    // Give the OS a moment to release the socket
    await new Promise(r => setTimeout(r, 50))
    assert.equal(await client.isRunning(), false)
  })
})

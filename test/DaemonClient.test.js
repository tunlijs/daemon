import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { DaemonClient } from '../dist/DaemonClient.js'

const tmpSocket = () => join(tmpdir(), `dc-${randomBytes(4).toString('hex')}.sock`)

/** Starts a minimal mock server. onLine is called with (parsedRequest, rawSocket). */
function mockServer(socketPath, onLine) {
  return new Promise((resolve, reject) => {
    const server = net.createServer(socket => {
      let buf = ''
      socket.on('data', chunk => {
        buf += chunk.toString()
        const nl = buf.indexOf('\n')
        if (nl === -1) return
        const line = buf.slice(0, nl)
        buf = buf.slice(nl + 1)
        onLine(JSON.parse(line), socket)
      })
      socket.on('error', () => {})
    })
    server.listen(socketPath, () => resolve(server))
    server.on('error', reject)
  })
}

describe('DaemonClient', () => {
  it('isRunning() returns false when nothing is listening', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    assert.equal(await client.isRunning(), false)
  })

  it('isRunning() returns true when a server is listening', async () => {
    const path = tmpSocket()
    const server = await mockServer(path, () => {})
    after(() => { server.close(); try { unlinkSync(path) } catch {} })

    const client = new DaemonClient(path, '/nonexistent', 'KEY')
    assert.equal(await client.isRunning(), true)
  })

  it('send() resolves with the parsed JSON response', async () => {
    const path = tmpSocket()
    const server = await mockServer(path, (req, socket) => {
      socket.write(JSON.stringify({ echo: req.type, ok: true }) + '\n')
    })
    after(() => { server.close(); try { unlinkSync(path) } catch {} })

    const client = new DaemonClient(path, '/nonexistent', 'KEY')
    const response = await client.send({ type: 'ping' })
    assert.deepEqual(response, { echo: 'ping', ok: true })
  })

  it('send() rejects when the connection is refused', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    await assert.rejects(() => client.send({ type: 'ping' }))
  })

  it('send() rejects with "Invalid daemon response" on non-JSON response', async () => {
    const path = tmpSocket()
    const server = await mockServer(path, (_req, socket) => {
      socket.write('not valid json\n')
    })
    after(() => { server.close(); try { unlinkSync(path) } catch {} })

    const client = new DaemonClient(path, '/nonexistent', 'KEY')
    await assert.rejects(
      () => client.send({ type: 'ping' }),
      { message: 'Invalid daemon response' }
    )
  })

  it('send() handles a response split across multiple chunks', async () => {
    const path = tmpSocket()
    const server = await mockServer(path, (_req, socket) => {
      const response = JSON.stringify({ chunked: true })
      // Write in two parts without the newline, then write newline
      socket.write(response.slice(0, 5))
      setTimeout(() => socket.write(response.slice(5) + '\n'), 20)
    })
    after(() => { server.close(); try { unlinkSync(path) } catch {} })

    const client = new DaemonClient(path, '/nonexistent', 'KEY')
    const response = await client.send({ type: 'ping' })
    assert.deepEqual(response, { chunked: true })
  })

  it('ensureRunning() does not call start() when already running', async () => {
    const path = tmpSocket()
    const server = await mockServer(path, () => {})
    after(() => { server.close(); try { unlinkSync(path) } catch {} })

    const client = new DaemonClient(path, '/nonexistent', 'KEY')
    let startCalled = false
    client.start = async () => { startCalled = true }

    await client.ensureRunning()
    assert.equal(startCalled, false)
  })

  it('ensureRunning() calls start() when not running', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    let startCalled = false
    client.start = async () => { startCalled = true }

    await client.ensureRunning()
    assert.equal(startCalled, true)
  })

  it('stop() sends a {type:"shutdown"} request', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    let sentReq = null
    client.send = async (req) => { sentReq = req; return {} }
    client.isRunning = async () => false

    await client.stop()
    assert.equal(sentReq?.type, 'shutdown')
  })

  it('stop() polls isRunning and resolves once it returns false', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    let polls = 0
    client.send = async () => ({})
    client.isRunning = async () => { polls++; return polls < 3 }

    await client.stop()
    assert.ok(polls >= 3)
  })

  it('start() calls spawnDaemon then resolves once isRunning returns true', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'KEY')
    let spawnCalled = false
    let polls = 0
    client.spawnDaemon = () => { spawnCalled = true }
    client.isRunning = async () => { polls++; return polls >= 2 }

    await client.start()
    assert.equal(spawnCalled, true)
    assert.ok(polls >= 2)
  })

  it('start() passes envDaemonKey to spawnDaemon', async () => {
    const client = new DaemonClient(tmpSocket(), '/nonexistent', 'MY_KEY')
    let receivedKey = null
    client.spawnDaemon = (key) => { receivedKey = key }
    client.isRunning = async () => true

    await client.start()
    assert.equal(receivedKey, 'MY_KEY')
  })
})

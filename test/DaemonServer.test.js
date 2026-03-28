import { describe, it, after } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { DaemonServer } from '../dist/DaemonServer.js'
import { blackHoleLogger } from '../dist/blackHoleLogger.js'

// Each DaemonServer constructor registers SIGTERM/SIGINT — avoid MaxListeners warning
process.setMaxListeners(100)

// DaemonServer.shutdown() calls process.exit(0) — mock it for all tests in this file
const exitCodes = []
process.exit = (code) => exitCodes.push(code ?? 0)

const tmpSocket = () => join(tmpdir(), `ds-${randomBytes(4).toString('hex')}.sock`)

/** Create, wire up and start a DaemonServer on a temp socket. Returns { server, socketPath }. */
async function startServer(socketPath, errorCallback = () => {}) {
  const server = new DaemonServer(socketPath)
  server.createServer(errorCallback)
  await server.listen()
  return server
}

/** Send raw JSON line to a socket and optionally read back a response line. */
function sendLine(socketPath, obj) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath)
    let buf = ''
    socket.on('connect', () => socket.write(JSON.stringify(obj) + '\n'))
    socket.on('data', chunk => {
      buf += chunk.toString()
      if (buf.includes('\n')) {
        socket.destroy()
        resolve(JSON.parse(buf.split('\n')[0]))
      }
    })
    socket.on('error', reject)
  })
}

describe('DaemonServer', () => {
  it('createServer() returns this (fluent API)', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    const ret = server.createServer(() => {})
    assert.strictEqual(ret, server)
    server.shutdown()
  })

  it('listen() makes the socket available for connections', async () => {
    const path = tmpSocket()
    const server = await startServer(path)
    after(() => server.shutdown())

    const isUp = await new Promise(resolve => {
      const s = net.connect(path)
      s.on('connect', () => { s.destroy(); resolve(true) })
      s.on('error', () => resolve(false))
    })
    assert.equal(isUp, true)
  })

  it('on() routes requests to the matching listener by type', async () => {
    const path = tmpSocket()
    const server = await startServer(path)
    after(() => server.shutdown())

    const received = new Promise(resolve => {
      server.on('greet', (req, socket) => {
        socket.write({ reply: `hello ${req.name}` })
        resolve(req)
      })
    })

    sendLine(path, { type: 'greet', name: 'world' })
    const req = await received
    assert.equal(req.type, 'greet')
    assert.equal(req.name, 'world')
  })

  it('on() sends the response back through the SocketWrapper', async () => {
    const path = tmpSocket()
    const server = await startServer(path)
    after(() => server.shutdown())

    server.on('echo', (req, socket) => {
      socket.write({ echoed: req.value })
    })

    const response = await sendLine(path, { type: 'echo', value: 'test123' })
    assert.deepEqual(response, { echoed: 'test123' })
  })

  it('errorCallback is called when a listener throws', async () => {
    const path = tmpSocket()
    const errors = []
    const server = await startServer(path, (req, _socket, e) => errors.push({ req, e }))
    after(() => server.shutdown())

    server.on('boom', () => { throw new Error('listener error') })

    // send the request — fire and forget (no response expected)
    const socket = net.connect(path)
    socket.on('connect', () => { socket.write(JSON.stringify({ type: 'boom' }) + '\n'); socket.destroy() })

    await new Promise(r => setTimeout(r, 50))
    assert.equal(errors.length, 1)
    assert.equal(errors[0].req.type, 'boom')
    assert.equal(errors[0].e.message, 'listener error')
  })

  it('logger defaults to blackHoleLogger', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    assert.strictEqual(server.logger, blackHoleLogger)
    server.shutdown()
  })

  it('logger can be replaced', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    const custom = { debug() {}, info() {}, warn() {}, error() {}, verbose() {} }
    server.logger = custom
    assert.strictEqual(server.logger, custom)
    server.shutdown()
  })

  it('onShutdown() callback is invoked during shutdown', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    server.createServer(() => {})
    let called = false
    server.onShutdown(() => { called = true })
    server.shutdown()
    assert.equal(called, true)
  })

  it('shutdown() is idempotent — second call is a no-op', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    server.createServer(() => {})
    let callCount = 0
    server.onShutdown(() => callCount++)
    server.shutdown()
    server.shutdown()
    assert.equal(callCount, 1)
  })

  it('shuttingDown getter reflects state', () => {
    const path = tmpSocket()
    const server = new DaemonServer(path)
    server.createServer(() => {})
    assert.equal(server.shuttingDown, false)
    server.shutdown()
    assert.equal(server.shuttingDown, true)
  })

  it('shutdown() calls process.exit(0)', () => {
    const before = exitCodes.length
    const path = tmpSocket()
    const server = new DaemonServer(path)
    server.createServer(() => {})
    server.shutdown()
    assert.equal(exitCodes[before], 0)
  })

  it('handles requests split across multiple TCP chunks', async () => {
    const path = tmpSocket()
    const server = await startServer(path)
    after(() => server.shutdown())

    const received = new Promise(resolve => {
      server.on('chunked', (req, socket) => {
        socket.write({ got: req.payload })
        resolve(req)
      })
    })

    // Write the JSON in two chunks
    const full = JSON.stringify({ type: 'chunked', payload: 'hello' })
    const socket = net.connect(path)
    await new Promise(r => socket.on('connect', r))
    socket.write(full.slice(0, 10))
    await new Promise(r => setTimeout(r, 20))
    socket.write(full.slice(10) + '\n')

    const req = await received
    assert.equal(req.payload, 'hello')
    socket.destroy()
  })
})

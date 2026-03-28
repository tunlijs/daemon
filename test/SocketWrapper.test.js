import { describe, it, before, after } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { SocketWrapper } from '../dist/SocketWrapper.js'

const socketPath = join(tmpdir(), `sw-${randomBytes(4).toString('hex')}.sock`)

/** Creates a connected socket pair: [serverSideSocket, clientSideSocket] */
function socketPair() {
  return new Promise((resolve, reject) => {
    const server = net.createServer(serverSocket => {
      server.close()
      clientPromise.then(clientSocket => resolve([serverSocket, clientSocket]))
    })
    server.listen(socketPath)
    const clientPromise = new Promise((res, rej) => {
      const c = net.connect(socketPath)
      c.on('connect', () => res(c))
      c.on('error', rej)
    })
    server.on('error', reject)
  })
}

describe('SocketWrapper', () => {
  after(() => { try { unlinkSync(socketPath) } catch {} })

  it('write() sends JSON + newline to the underlying socket', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    const received = new Promise(resolve => {
      let buf = ''
      clientSocket.on('data', chunk => {
        buf += chunk.toString()
        if (buf.includes('\n')) resolve(buf)
      })
    })
    wrapper.write({ status: 'ok', value: 42 })
    const data = await received
    assert.deepEqual(JSON.parse(data.trim()), { status: 'ok', value: 42 })
    clientSocket.destroy()
    serverSocket.destroy()
  })

  it('write() is a no-op when socket is destroyed', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    serverSocket.destroy()
    // Should not throw
    assert.doesNotThrow(() => wrapper.write({ status: 'ok' }))
    clientSocket.destroy()
  })

  it('destroyed getter returns false on a live socket', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    assert.equal(wrapper.destroyed, false)
    serverSocket.destroy()
    clientSocket.destroy()
  })

  it('destroyed getter returns true after socket.destroy()', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    serverSocket.destroy()
    assert.equal(wrapper.destroyed, true)
    clientSocket.destroy()
  })

  it('rawSocket returns the underlying net.Socket', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    assert.strictEqual(wrapper.rawSocket, serverSocket)
    serverSocket.destroy()
    clientSocket.destroy()
  })

  it('on("close") fires when the socket closes and returns this', async () => {
    const [serverSocket, clientSocket] = await socketPair()
    const wrapper = new SocketWrapper(serverSocket)
    const closed = new Promise(resolve => {
      const ret = wrapper.on('close', () => resolve(true))
      assert.strictEqual(ret, wrapper, 'on() should return this')
    })
    clientSocket.destroy()
    assert.equal(await closed, true)
    serverSocket.destroy()
  })
})

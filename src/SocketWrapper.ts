import net from 'net'
import type {SocketEventMap} from "./types.js";

export class SocketWrapper<DaemonResponse> {
  readonly #socket: net.Socket

  constructor(socket: net.Socket) {
    this.#socket = socket
  }

  get destroyed() {
    return this.#socket.destroyed
  }

  get rawSocket() {
    return this.#socket
  }

  write(response: DaemonResponse) {
    if (this.#socket.destroyed) return
    this.#socket.write(JSON.stringify(response) + '\n')
  }

  on<E extends keyof SocketEventMap>(eventName: E, listener: (...args: SocketEventMap[E]) => void): this {
    this.#socket.on(eventName, listener)
    return this
  }
}

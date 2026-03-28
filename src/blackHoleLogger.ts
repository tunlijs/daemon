import type {LoggerInterface} from "./types.js";

const noop = (_message: string) => {
}

export const blackHoleLogger = {
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
  verbose: noop,
} satisfies LoggerInterface
Object.freeze(blackHoleLogger)

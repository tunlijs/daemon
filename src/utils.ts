import {fileURLToPath} from 'url'
import {dirname, join} from 'path'

// Resolves daemon-main.ts (dev) or daemon-main.js (production) relative to this file.
// src/daemon/DaemonClient.ts → src/daemon-main.ts  (one level up)
export const resolveDaemonFile = (importMeta: ImportMeta, relativePathToDaemonFile: string) => {
  const ext = importMeta.url.endsWith('.ts') ? '.ts' : '.js'
  return join(dirname(fileURLToPath(importMeta.url)), `${relativePathToDaemonFile}${ext}`)
}

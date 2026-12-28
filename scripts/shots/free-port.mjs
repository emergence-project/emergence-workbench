// A free port for an example server. The number a conversation gets (SHOTS_PORT) can be taken by another conversation or a server left running,
//   and a check that connects to that server would look at another build (feedback 12/28).
//   By hand: RW_PORT=$(node scripts/shots/free-port.mjs) prints one free port.
import net from 'node:net'
import { pathToFileURL } from 'node:url'

/** @returns {Promise<number | null>} the port that opened (0 asks the system for one), or null when it is taken */
const tryPort = (port) => new Promise((resolve, reject) => {
  const server = net.createServer()
  server.once('error', (e) => (/** @type {NodeJS.ErrnoException} */ (e).code === 'EADDRINUSE' ? resolve(null) : reject(e)))
  server.listen(port, '127.0.0.1', () => {
    const at = server.address()
    server.close(() => resolve(at && typeof at === 'object' ? at.port : null))
  })
})

/** The wanted port when it is free, otherwise a free one from the system. Call it right before the server starts */
export async function freePort(wanted = 0) {
  const port = await tryPort(wanted) ?? await tryPort(0)
  if (!port) throw new Error('빈 포트를 받지 못했습니다')
  // stderr: stdout is the port itself when run by hand, and the channel of the runner in node --test
  if (wanted && port !== wanted) console.error(`포트 ${wanted}을 다른 프로세스가 쓰고 있어 ${port}을 씁니다`)
  return port
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await freePort())

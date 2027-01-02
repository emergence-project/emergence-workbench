// Removing a test's temp folder, in one place (the run's own temp folder is scripts/ci/test-tmp.mjs)
import fs from 'node:fs'

/** What a removal gets when something wrote into the folder meanwhile */
const RACED = new Set(['ENOTEMPTY', 'EBUSY', 'EPERM', 'ENOENT'])

/**
 * Remove a test's temp folder after the app is closed.
 *
 * The app keeps working after it has answered (a commit and a push, a status refresh), and app.close() does not wait for that work.
 * A git process that ends late puts a file back while the folder is being removed, and the removal fails with ENOTEMPTY.
 * fs.rmSync's own maxRetries does not help: Node retries only the last rmdir and never removes what appeared meanwhile.
 * Measured on Node 22 with a writer that stops after 300 ms: 9 of 10 removals still failed after 5.5 s of retries.
 *
 * So wait a little and remove the whole tree again. Once the repository is gone the late process fails and stops, and the next try gets through.
 * An error of another kind, or a folder something keeps writing to for the whole wait, is thrown: that is a leak worth seeing.
 */
export async function removeTmp(dir: string, tries = 20, waitMs = 100): Promise<void> {
  for (let i = 1; ; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true }); return } catch (e) {
      const code = e instanceof Error && 'code' in e && typeof e.code === 'string' ? e.code : ''
      if (i >= tries || !RACED.has(code)) throw e
      await new Promise((r) => setTimeout(r, waitMs))
    }
  }
}

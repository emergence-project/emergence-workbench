// Where pnpm shots and pnpm test:browser build their sample repositories.
//   The folder is in the system temp folder, not in the repository: the sample holds nested git repositories,
//   and a shell sandbox that protects .git/hooks and .git/config of the work folder blocks creating and deleting them there (spec 117).
//   One folder per checkout and name, so two checkouts can run at the same time and a run replaces only its own last sample.
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/** The sample folder of this checkout for one use (`shots`, `shots-en`, `browser`) */
export function sampleDir(root, name) {
  const key = createHash('sha1').update(path.resolve(root)).digest('hex').slice(0, 10)
  return path.join(fs.realpathSync(os.tmpdir()), `rw-sample-${name}-${key}`)
}

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, mkdtemp, rename, rm, statfs, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { workerSource } from './worker.js'

const run = promisify(execFile)
const engine = '2482ad38f3c8f25a0521d284c9ad3e5838aaa812f57c936f32624b9b7b1bc36c'
const model = '1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69'
const revision = createHash('sha256').update(engine + model + workerSource).digest('hex').slice(0, 16)
export const locationOf = (config: string) => join(config, 'dictation', revision)
export const ready = (dir: string) => ['decode', 'model.bin', 'whisper.framework/whisper'].every(f => existsSync(join(dir, f)))

async function matches(file: string, digest: string, signal: AbortSignal) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(file, { signal })) hash.update(chunk)
  return hash.digest('hex') === digest
}

async function download(url: string, file: string, sha: string, limit: number, signal: AbortSignal) {
  await run('/usr/bin/curl', ['-q', '-fsSL', '--proto', '=https', '--proto-redir', '=https', '--max-filesize', String(limit), '--max-time', '1800', '-o', file, url], { signal })
  if (!await matches(file, sha, signal)) throw Error('checksum')
}

export async function install(config: string, signal: AbortSignal) {
  const target = locationOf(config)
  if (ready(target)) return
  const parent = join(config, 'dictation')
  await mkdir(parent, { recursive: true, mode: 0o700 })
  const space = await statfs(parent)
  if (space.bavail * space.bsize < 2300000000) throw Error('space')
  await run('/usr/bin/xcode-select', ['-p'], { signal }).catch(() => { throw Error('tools') })
  const tmp = await mkdtemp(join(parent, '.install-'))
  try {
    const archive = join(tmp, 'whisper.zip')
    const dest = join(tmp, 'model.bin')
    const legacy = join(homedir(), 'Applications', 'Workbench Dictation.app', 'Contents', 'Resources', 'turbo.bin')
    await download('https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-b5907-xcframework.zip', archive, engine, 67242929, signal)
    await run('/usr/bin/ditto', ['-x', '-k', archive, tmp], { signal })
    await rename(join(tmp, 'build-apple/whisper.xcframework/macos-arm64_x86_64/whisper.framework'), join(tmp, 'whisper.framework'))
    await rm(join(tmp, 'build-apple'), { recursive: true })
    await rm(archive)
    await writeFile(join(tmp, 'main.swift'), workerSource)
    await run('/usr/bin/swiftc', ['-O', '-F', tmp, '-framework', 'whisper', '-Xlinker', '-rpath', '-Xlinker', '@executable_path', join(tmp,'main.swift'), '-o', join(tmp,'decode')], { signal, timeout: 180000 })
    if (existsSync(legacy)) await copyFile(legacy, dest).catch(() => {})
    if (!existsSync(dest) || !await matches(dest, model, signal)) {
      await download('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin', dest, model, 1624555275, signal)
    }
    signal.throwIfAborted()
    // A previous install may have been interrupted or lost one of its files.
    if (existsSync(target) && !ready(target)) {
      const damaged = tmp + '-incomplete'
      await rename(target, damaged)
      try { await rename(tmp, target) }
      catch (error) { await rename(damaged, target); throw error }
      await rm(damaged, { recursive: true, force: true })
    } else await rename(tmp, target)
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}

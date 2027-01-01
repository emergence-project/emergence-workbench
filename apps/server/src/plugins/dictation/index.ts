import { spawn } from 'node:child_process'
import { join } from 'node:path'
import type { FastifyRequest } from 'fastify'
import { DictationSetup, DictationText } from '@rw/core/contract/dictation'
import { DICTATION_MANIFEST } from '@rw/core/plugins/dictation'
import { ownChild } from '../../childStop.js'
import { replies } from '../../contract.js'
import { sameComputer } from '../../hostGuard.js'
import { WorkbenchError } from '../../workbench.js'
import { t } from '../../i18n.js'
import type { ServerPlugin } from '../index.js'
import { install, locationOf, ready } from './install.js'

function local(req: FastifyRequest) {
  const h = req.headers
  if (h['x-rw-agent'] !== undefined || h['x-rw-screen'] !== '1' ||
    !sameComputer({ headers: h, remoteAddress: req.raw.socket.remoteAddress }) ||
    (req.method !== 'GET' && h.origin !== 'http://' + h.host)) {
    throw new WorkbenchError(403, t('이 Mac의 화면에서만 사용할 수 있습니다.', 'Use this Mac’s local window.'))
  }
}

function decoder(dir: string) {
  const start = () => ownChild(spawn(join(dir,'decode'), [join(dir,'model.bin')], { stdio: ['pipe','pipe','ignore'] }))
  let child: ReturnType<typeof start> | undefined
  let idle: NodeJS.Timeout | undefined
  let busy = false
  function close() {
    clearTimeout(idle)
    child?.kill()
    child = undefined
  }
  async function decode(audio: Buffer, signal: AbortSignal) {
    if (busy) throw new WorkbenchError(409, t('다른 녹음을 처리 중입니다.', 'Another recording is being processed.'))
    let cleanup = () => {}
    busy = true
    clearTimeout(idle)
    try {
      const proc = child ??= start()
      return await new Promise<DictationText>((resolve, reject) => {
        const fail = () => reject(new WorkbenchError(422, t('음성을 인식하지 못했습니다.', 'Could not transcribe audio.')))
        const timer = setTimeout(fail, 60000)
        let line = ''
        const read = (data: string) => {
          line += data
          if (!line.includes('\n')) return
          try { resolve(DictationText.parse(JSON.parse(line))) } catch { fail() }
        }
        proc.stdout.setEncoding('utf8')
        proc.stdout.on('data', read)
        proc.once('error', fail)
        proc.once('exit', fail)
        proc.stdin.once('error', fail)
        signal.addEventListener('abort', fail)
        cleanup = () => {
          clearTimeout(timer)
          proc.stdout.off('data', read)
          proc.off('error', fail)
          proc.off('exit', fail)
          proc.stdin.off('error', fail)
          signal.removeEventListener('abort', fail)
        }
        const header = Buffer.alloc(4)
        header.writeUInt32LE(audio.length)
        proc.stdin.write(header)
        proc.stdin.write(audio)
      })
    } catch (e) { close(); throw e }
    finally {
      cleanup()
      busy = false
      idle = setTimeout(close, 20000)
      idle.unref()
    }
  }
  return { decode, close }
}

export const dictationPlugin: ServerPlugin = {
  manifest: DICTATION_MANIFEST,
  setupRoutes(app, ctx) {
    const config = ctx.registry.configDir
    const status = () => ({ supported: process.platform === 'darwin', ready: ready(locationOf(config)) })
    let installing = false
    app.get('/api/dictation/setup', replies(DictationSetup), async req => { local(req); return status() })
    app.post('/api/dictation/install', replies(DictationSetup), async (req, reply) => {
      local(req)
      if (installing || !status().supported) throw new WorkbenchError(409, t('설치를 시작할 수 없습니다.', 'Cannot start installation.'))
      installing = true
      const abort = new AbortController()
      reply.raw.once('close', () => abort.abort())
      try {
        await install(config, abort.signal)
        return status()
      } catch (e) {
        const reason = e instanceof Error ? e.message : ''
        throw new WorkbenchError(422, reason === 'tools' ? t('Mac 개발자 명령줄 도구를 설치해 주세요.', 'Install Command Line Tools for Mac.')
          : reason === 'space' ? t('2.3 GB 이상의 빈 공간이 필요합니다.', 'Free at least 2.3 GB.')
          : t('설치하지 못했습니다. 인터넷 연결과 Mac 개발자 도구를 확인하세요.', 'Installation failed. Check your connection and Mac developer tools.'))
      } finally { installing = false }
    })
  },
  routes(app, ctx) {
    const dir = locationOf(ctx.registry.configDir)
    const engine = decoder(dir)
    app.addHook('onClose', async () => engine.close())
    app.post('/api/dictation/transcribe', { ...replies(DictationText), bodyLimit: 24 * 16000 * 4 }, async (req, reply) => {
      const audio = req.body
      if (!Buffer.isBuffer(audio)) throw new WorkbenchError(400, 'PCM')
      try {
        local(req)
        if (!audio.length || audio.length % 4) throw new WorkbenchError(400, 'PCM')
        if (!ready(dir)) throw new WorkbenchError(409, t('설정에서 받아쓰기를 설치하세요.', 'Install dictation in Settings.'))
        const abort = new AbortController()
        reply.raw.once('close', () => abort.abort())
        reply.header('Cache-Control','no-store')
        return await engine.decode(audio, abort.signal)
      } finally { audio.fill(0) }
    })
  },
}

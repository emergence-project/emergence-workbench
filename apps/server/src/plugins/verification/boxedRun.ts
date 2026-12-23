/** 격리 안에서 프로그램 하나를 끝까지 돌린다 (검사와 라이브러리 받기가 함께 쓴다). 셸을 거치지 않고, 새 프로세스 묶음으로 띄워 끝나면 묶음을 모두 멈춘다 */
import { spawn } from 'node:child_process'
import path from 'node:path'
import { t } from '../../i18n.js'
import { commandPath } from './checkConfig.js'

const TAIL = 4000
/** 보일 끝부분. lake가 적는 명령 줄(trace:)은 길고 까닭이 아니라 뺀다 */
export const tail = (text: string) => {
  const s = text.split('\n').filter((l) => !l.startsWith('trace: ')).join('\n')
  return (s.length > TAIL ? `…${s.slice(-TAIL)}` : s).trim()
}

/** 도는 일. stop을 부르면 지금과 다음 프로그램이 모두 멈춘다 */
export interface Job { stopped?: string; kill(): void; stop(why?: string): void }
export const newJob = (): Job => {
  const job: Job = { kill: () => {}, stop: (why = t('멈춤', 'Stopped')) => { job.stopped ??= why; job.kill() } }
  return job
}

export async function runBoxed(job: Job, o: { file: string; args: string[]; cwd: string; env: Record<string, string>; limit: number; on?: (() => boolean) | undefined }): Promise<string> {
  if (job.stopped) throw new Error(job.stopped)
  // 앱의 환경(열쇠)을 넘기지 않는다
  const child = spawn(o.file, o.args, { cwd: o.cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: commandPath().join(path.delimiter), LANG: 'en_US.UTF-8', ...o.env } })
  job.kill = () => { if (child.pid) try { process.kill(-child.pid, 'SIGKILL') } catch { /* 이미 끝남 */ } }
  const onExit = () => job.kill()
  process.once('exit', onExit)
  const limit = setTimeout(() => job.stop(t('시간 한도를 넘어 멈춤', 'Stopped at the time limit')), o.limit)
  const watch = setInterval(() => { if (o.on && !o.on()) job.stop() }, 1000)
  let said = ''
  const hear = (b: Buffer) => { said = (said + b.toString('utf8')).slice(-TAIL * 16) }
  child.stdout.on('data', hear); child.stderr.on('data', hear)
  const exit = await new Promise<string>((done) => { child.on('error', (e) => done(e.message)); child.on('exit', (c, sig) => done(c === 0 ? '' : sig ?? `exit ${c}`)) })
  clearTimeout(limit); clearInterval(watch); process.off('exit', onExit); job.kill(); job.kill = () => {}
  if (job.stopped) throw new Error(job.stopped)
  if (exit) throw new Error(tail(`${exit}\n${said}`))
  return said
}

/**
 * CI가 찍은 화면 그림 하나를 산출물 shots에서 받는다 (feedback_answer의 after).
 * 묶음은 화면 수백 장(12/28에 180MB)이라 통째로 받으면 5분을 넘기도 한다: zip의 목차를 읽고 그 그림의 자리만 받는다 (12/28 피드백, zipPick.ts).
 * 받지 못한 까닭을 나눠 던진다 (12/28 피드백): 전에는 내려받기 오류를 버려, 다시 시도할지 이름을 고칠지 알 수 없었다
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import { z } from 'zod'
import { errText } from './ghRest.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'
import { NotPickable, pickFromZip } from './zipPick.js'

const exec = promisify(execFile)

/** gh를 정해 둔 인자로 부르는 것 (appWorktree.ts의 gh, 시험은 정해 둔 답). timeout(ms)이 없으면 여느 한도 */
export type Gh = (dir: string, args: string[], timeout?: number) => Promise<string>
/** 산출물 id의 start부터 end 앞까지 바이트 */
export type ReadArtifact = (dir: string, id: number, start: number, end: number) => Promise<Buffer>

const Runs = z.array(z.object({ databaseId: z.number(), status: z.string() }))
const Artifacts = z.object({ artifacts: z.array(z.object({ id: z.number(), name: z.string(), size_in_bytes: z.number(), expired: z.boolean() })) })

/** 조각으로 읽을 수 없어 묶음을 통째로 받을 때의 한도 */
export const SHOTS_TIMEOUT = 300_000
/** 조각 하나(많아야 몇 MB)의 한도 */
export const PART_TIMEOUT = 60_000

/** gh는 GitHub이 알려 준 저장소 주소로 옮겨 갈 때 Range를 그대로 보내고 로그인은 보내지 않는다. 글이 아니라 바이트로 받아야 해서 따로 부른다 */
const ghPart: ReadArtifact = async (dir, id, start, end) => {
  try {
    const r = await exec('gh', ['api', '-H', `Range: bytes=${start}-${end - 1}`, `repos/{owner}/{repo}/actions/artifacts/${id}/zip`],
      { cwd: dir, encoding: 'buffer', timeout: PART_TIMEOUT, maxBuffer: end - start + 1024, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } })
    return r.stdout
  } catch (e) {
    // 조각 대신 묶음 전체가 오기 시작했다
    if (z.object({ code: z.literal('ERR_CHILD_PROCESS_STDIO_MAXBUFFER') }).safeParse(e).success) throw new NotPickable('the whole file came instead of a part')
    const { stderr } = z.object({ stderr: z.instanceof(Buffer) }).catch({ stderr: Buffer.alloc(0) }).parse(e)
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { stderr: stderr.toString('utf8') })
  }
}

/** gh 오류의 첫 줄. 내려받는 주소에는 서명이 붙으므로 ? 뒤를 지운다. 시간 한도로 끊긴 것은 gh가 글을 남기지 않아 따로 적는다 */
function why(e: unknown, limit?: number): string {
  if (limit && z.object({ killed: z.literal(true) }).safeParse(e).success) return t(`${limit / 1000}초 안에 끝나지 않아 멈췄습니다`, `Stopped: it did not finish within ${limit / 1000} seconds`)
  return (errText(e).trim() || String(e)).split('\n')[0]!.replace(/\?[^\s"']*/g, '?…').slice(0, 300)
}

export async function ciShot(gh: Gh, dir: string, base: string, o: { branch: string; workflow: string; name: string }, part: ReadArtifact = ghPart): Promise<Buffer> {
  const no = (ko: string, en: string) => new WorkbenchError(409, t(`CI 그림 ${o.name}: ${ko}`, `CI picture ${o.name}: ${en}`))
  if (!/^[\w-]+$/.test(o.name)) throw no('화면 이름은 영문 · 숫자 · - · _만 씁니다', 'a screen name has only letters, digits, - and _')
  let run: z.infer<typeof Runs>[number] | undefined
  try { run = Runs.parse(JSON.parse(await gh(dir, ['run', 'list', '--branch', o.branch, '--workflow', o.workflow, '--limit', '1', '--json', 'databaseId,status'])))[0] } catch (e) {
    throw no(`CI 실행을 읽지 못했습니다. 잠시 뒤 다시 부르세요. gh: ${why(e)}`, `could not read the CI runs. Call again in a moment. gh: ${why(e)}`)
  }
  if (!run) throw no('이 브랜치에 CI 실행이 없습니다', 'this branch has no CI run')
  const id = run.databaseId
  if (run.status !== 'completed') throw no(`CI 실행 ${id}이 아직 끝나지 않았습니다. app_checks로 기다린 뒤 다시 부르세요`, `CI run ${id} has not finished. Wait with app_checks, then call again`)

  const failed = (e: unknown, limit: number) => no(`CI 실행 ${id}의 그림을 내려받지 못했습니다. 화면 이름 탓이 아닙니다. gh: ${why(e, limit)}`, `could not download from the pictures of CI run ${id}. The screen name is not the cause. gh: ${why(e, limit)}`)
  const missing = () => no(`CI 실행 ${id}의 그림 묶음은 읽었지만 그 안에 이 이름의 그림이 없습니다. scripts/shots/screens.mjs의 화면 이름인지 확인하세요`, `the pictures of CI run ${id} were read, but none has this name. Check the screen name in scripts/shots/screens.mjs`)
  const file = `${o.name}.png`

  let zip: z.infer<typeof Artifacts>['artifacts'][number] | undefined
  try {
    const all = Artifacts.parse(JSON.parse(await gh(dir, ['api', `repos/{owner}/{repo}/actions/runs/${id}/artifacts?name=shots&per_page=100`]))).artifacts
    // 다시 돌린 실행에는 같은 이름이 여럿일 수 있다: 가장 새것
    zip = all.filter((a) => a.name === 'shots' && !a.expired).sort((a, b) => b.id - a.id)[0]
  } catch (e) { throw failed(e, PART_TIMEOUT) }
  if (!zip) throw no(`CI 실행 ${id}에 그림 묶음이 없습니다. 화면을 찍지 않았거나 지워졌습니다`, `CI run ${id} has no pictures. It took none, or they were deleted`)

  const { id: artifact, size_in_bytes: size } = zip
  try {
    const png = await pickFromZip((start, end) => part(dir, artifact, start, end), size, file)
    if (!png) throw missing()
    return png
  } catch (e) {
    if (e instanceof WorkbenchError) throw e
    // 받기 실패면 더 큰 통째 받기도 되지 않는다: 바로 알린다
    if (!(e instanceof NotPickable)) throw failed(e, PART_TIMEOUT)
  }

  // 조각으로 읽을 수 없는 묶음: 통째로 받는다
  fs.mkdirSync(base, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(base, '.shots-'))
  try {
    try { await gh(dir, ['run', 'download', String(id), '--name', 'shots', '--dir', tmp], SHOTS_TIMEOUT) } catch (e) { throw failed(e, SHOTS_TIMEOUT) }
    const at = path.join(tmp, file)
    if (!fs.existsSync(at)) throw missing()
    return fs.readFileSync(at)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

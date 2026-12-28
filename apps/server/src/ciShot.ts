/**
 * CI가 찍은 화면 그림 하나를 산출물 shots에서 받는다 (feedback_answer의 after).
 * 받지 못한 까닭을 나눠 던진다 (12/28 피드백): 전에는 내려받기 오류를 버려, 다시 시도할지 이름을 고칠지 알 수 없었다
 */
import fs from 'node:fs'
import path from 'node:path'
import { z } from 'zod'
import { errText } from './ghRest.js'
import { t } from './i18n.js'
import { WorkbenchError } from './workbench.js'

/** gh를 정해 둔 인자로 부르는 것 (appWorktree.ts의 gh, 시험은 정해 둔 답). timeout(ms)이 없으면 여느 한도 */
export type Gh = (dir: string, args: string[], timeout?: number) => Promise<string>
const Runs = z.array(z.object({ databaseId: z.number(), status: z.string() }))

/** 산출물은 화면 수백 장이 든 묶음이라(12/28에 어림해 100MB 남짓) 여느 gh 호출의 한도(60초)로는 모자랄 수 있다 */
export const SHOTS_TIMEOUT = 300_000

/** gh 오류의 첫 줄. 내려받는 주소에는 서명이 붙으므로 ? 뒤를 지운다. 시간 한도로 끊긴 것은 gh가 글을 남기지 않아 따로 적는다 */
function why(e: unknown, limit?: number): string {
  if (limit && z.object({ killed: z.literal(true) }).safeParse(e).success) return t(`${limit / 1000}초 안에 끝나지 않아 멈췄습니다`, `Stopped: it did not finish within ${limit / 1000} seconds`)
  return (errText(e).trim() || String(e)).split('\n')[0]!.replace(/\?[^\s"']*/g, '?…').slice(0, 300)
}

export async function ciShot(gh: Gh, dir: string, base: string, o: { branch: string; workflow: string; name: string }): Promise<Buffer> {
  const no = (ko: string, en: string) => new WorkbenchError(409, t(`CI 그림 ${o.name}: ${ko}`, `CI picture ${o.name}: ${en}`))
  if (!/^[\w-]+$/.test(o.name)) throw no('화면 이름은 영문 · 숫자 · - · _만 씁니다', 'a screen name has only letters, digits, - and _')
  let run: z.infer<typeof Runs>[number] | undefined
  try { run = Runs.parse(JSON.parse(await gh(dir, ['run', 'list', '--branch', o.branch, '--workflow', o.workflow, '--limit', '1', '--json', 'databaseId,status'])))[0] } catch (e) {
    throw no(`CI 실행을 읽지 못했습니다. 잠시 뒤 다시 부르세요. gh: ${why(e)}`, `could not read the CI runs. Call again in a moment. gh: ${why(e)}`)
  }
  if (!run) throw no('이 브랜치에 CI 실행이 없습니다', 'this branch has no CI run')
  const id = run.databaseId
  if (run.status !== 'completed') throw no(`CI 실행 ${id}이 아직 끝나지 않았습니다. app_checks로 기다린 뒤 다시 부르세요`, `CI run ${id} has not finished. Wait with app_checks, then call again`)
  fs.mkdirSync(base, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(base, '.shots-'))
  try {
    try { await gh(dir, ['run', 'download', String(id), '--name', 'shots', '--dir', tmp], SHOTS_TIMEOUT) } catch (e) {
      throw no(`CI 실행 ${id}의 그림 묶음을 내려받지 못했습니다. 화면 이름 탓이 아닙니다. gh: ${why(e, SHOTS_TIMEOUT)}`, `could not download the pictures of CI run ${id}. The screen name is not the cause. gh: ${why(e, SHOTS_TIMEOUT)}`)
    }
    const file = path.join(tmp, `${o.name}.png`)
    if (!fs.existsSync(file)) throw no(`CI 실행 ${id}의 그림 묶음은 받았지만 그 안에 이 이름의 그림이 없습니다. scripts/shots/screens.mjs의 화면 이름인지 확인하세요`, `the pictures of CI run ${id} were downloaded, but none has this name. Check the screen name in scripts/shots/screens.mjs`)
    return fs.readFileSync(file)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }) }
}

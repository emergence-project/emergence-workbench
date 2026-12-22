// 검증 코드 폴더 만들기 (명세 123): 서식(templates/lean-check)을 연구 저장소의 verification/에 넣고 검사 명령을 적는다. 이미 있는 파일은 건드리지 않는다
import fs from 'node:fs'
import path from 'node:path'
import { t } from '../../i18n.js'
import { TEMPLATES } from '../../templates.js'
import { WorkbenchError } from '../../workbench.js'
import { CHECK_CONFIG } from './checkConfig.js'

const FOLDER = 'verification'
const YAML = `# 기계 검증의 검사 명령. 바꾸면 사용자가 앱에서 다시 허락해야 돈다.
# check: 돌릴 명령 (셸을 거치지 않는다) · tools: 명령이 쓰는 파일이 든 폴더 · lean: Lean 코드 폴더
check: [sh, ${FOLDER}/tools/check.sh]
tools: [${FOLDER}/tools]
lean: ${FOLDER}/lean
`

export function makeCheckFolder(repo: string): void {
  for (const rel of [CHECK_CONFIG, FOLDER]) if (fs.lstatSync(path.join(repo, rel), { throwIfNoEntry: false })) throw new WorkbenchError(409, t(`이미 있음: ${rel}`, `Already exists: ${rel}`))
  const made = path.join(repo, FOLDER)
  fs.mkdirSync(made)
  try {
    fs.cpSync(path.join(TEMPLATES, 'lean-check'), made, { recursive: true })
    // 점으로 시작하는 파일은 묶을 때 빠지기 쉬워 서식에는 다른 이름으로 둔다
    fs.renameSync(path.join(made, 'gitignore'), path.join(made, '.gitignore'))
    fs.writeFileSync(path.join(repo, CHECK_CONFIG), YAML, { flag: 'wx' })
  } catch (e) {
    fs.rmSync(made, { recursive: true, force: true }) // 방금 만든 폴더다
    throw e
  }
}

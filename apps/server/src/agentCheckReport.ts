/**
 * 연구 저장소 검사(`pnpm agent:check`와 같은 것)를 앱 서버가 돌려 글로 돌려준다 (12/15 하네스 1단계, MCP project_check).
 * 격리 안의 대화가 셸로 앱 저장소의 pnpm 을 부르면 pnpm 저장소 잠금 · 앱 설정 폴더(읽기 막힘)에서 실패했다 (12/15 harness-eval 주 대화).
 * 검사는 파일을 고치지 않는다. 글은 scripts/agent-check.mjs 의 출력과 같은 꼴이다
 */
import type { Workbench } from './workbench.js'
import { checkWorkbench, type WorkbenchDiagnostic } from './agentCheck.js'
import { checkChanges, checkLevels } from './agentChanges.js'
import { t } from './i18n.js'

const line = (d: WorkbenchDiagnostic & { check?: string }) => `${d.level === 'error' ? t('오류', 'error') : t('경고', 'warning')} ${d.file}:${d.line} — ${d.message}${d.check ? ` [${d.check}]` : ''}`

/** 검사 결과 글: 형식 진단 · 바뀐 것 진단 · 끝줄(검사한 파일 · 오류 · 경고). base 를 못 찾으면 그렇다고 적는다 */
export function agentCheckReport(wb: Workbench, o: { base?: string; rulesText?: string } = {}): string {
  const { files, diagnostics } = checkWorkbench(wb)
  const changes = checkChanges(wb, { ...(o.base && { base: o.base }), levels: checkLevels(o.rulesText) })
  const out = diagnostics.map(line)
  if (!changes && o.base) out.push(t(`기준을 찾지 못했습니다: ${o.base}`, `Base not found: ${o.base}`))
  else if (changes) {
    out.push(...changes.diagnostics.map(line))
    out.push(t(`바뀐 것: 기준 ${changes.base}${changes.commits ? ` · 올리지 않은 커밋 ${changes.commits}` : ''} · 바뀐 파일 ${changes.files}`, `Changes: base ${changes.base}${changes.commits ? ` · unpushed commits ${changes.commits}` : ''} · changed files ${changes.files}`))
    if (changes.diagnostics.some((d) => d.level === 'error')) out.push(t('바뀐 것의 오류는 공통 규칙이 막는 변경입니다. 내가 바꾼 것이면, 사용자가 이 대화에서 직접 시킨 경우 답에 그렇게 적고 아니면 되돌리세요. 내가 바꾸지 않은 것(사용자가 앱에서 한 것)은 그대로 둡니다.', 'Errors in the changes are changes the common rules forbid. If you made them, say so in your answer when the user asked for it in this conversation, otherwise revert them. Leave changes you did not make (the user made them in the app).'))
  } else out.push(t('바뀐 것: git 기록이 없어 보지 않음', 'Changes: not checked (no git history)'))
  const all = [...diagnostics, ...(changes?.diagnostics ?? [])]
  const errors = all.filter((d) => d.level === 'error').length
  out.push(t(`검사한 파일 ${files} · 오류 ${errors} · 경고 ${all.length - errors}`, `Checked files ${files} · errors ${errors} · warnings ${all.length - errors}`))
  return `${out.join('\n')}\n`
}

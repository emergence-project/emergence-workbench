/**
 * 지식 라이브러리(_library)의 짧은 현황 (MCP project_status, 12/2 피드백 「지식 라이브러리 프로젝트」: 지식 화면에서 연 대화가 안내대로
 * rules · project_status를 project _library로 부르면 「등록되지 않은 프로젝트」(404)로 거절됐다). 라이브러리는 연구 프로젝트가 아니라 STATUS.md가 없다:
 * 무엇인지, 어떤 도구로 일하는지, 에이전트 차례인 기록만 적는다. 기록은 commentsRead.ts의 같은 계산
 */
import path from 'node:path'
import { taskTurn, type TaskTurnInput } from '@rw/core'
import { pendingQuestions, userReplies, userTurnRecords } from './commentsRead.js'

const clip = (s: string, n = 120) => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > n ? `${one.slice(0, n)}…` : one }

/** lib = 라이브러리 폴더, root = 그 기록이 든 workbench 폴더, tasks = 라이브러리의 작업 (routes/tasks.ts가 _library도 다룬다. overview와 같은 셈) */
export function libraryStatus(lib: string, root: string, tasks: readonly TaskTurnInput[] = []): string {
  const working = tasks.filter((x) => x.state === 'working').length, judging = tasks.filter((x) => taskTurn(x)).length
  const asks = pendingQuestions(root, '질문'), orders = pendingQuestions(root, '지시'), replies = userReplies(root)
  const line = (q: { target: string; id: string; body: string }) => `- ${q.target} · ${q.id}: ${clip(q.body)}`
  return [
    `# 지식 라이브러리 (project _library, 폴더 ${path.basename(lib)})`,
    '',
    '> 연구 프로젝트가 아니라 모든 프로젝트가 함께 쓰는 개념노트 · 논문 라이브러리다. STATUS.md · 노트 · 주제 · 흐름이 없다.',
    '> 개념노트: rules part "concepts" (한 번) → search_library → read_concept → edit_concept. 기록: list_records · read_records · answer_record · add_record (project _library, target concept-<id> · paper-<bib 키>). 끝낸 일: add_journal (project _library, target 없이).',
    '> 작업: list_tasks · read_task · report_task (project _library).',
    '',
    '## 지금 할 것',
    '',
    `- 답할 질문 ${asks.length} · 할 지시 ${orders.length} · 사용자가 답한 에이전트 질문 ${replies.length} · 사용자 차례 ${userTurnRecords(root)}`,
    `- 진행 중 작업 ${working} · 사용자가 판단할 작업 ${judging}`,
    ...[...asks, ...orders, ...replies].slice(0, 10).map(line),
  ].join('\n')
}

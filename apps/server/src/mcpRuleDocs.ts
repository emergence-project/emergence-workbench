// 앱이 갖고 있다가 MCP rules 도구의 part로 주는 긴 규칙 글 (앱 폴더의 docs/, 설치판에도 든다: scripts/bundle-app.mjs가 docs/*.md를 묶는다).
// 일부 일에만 필요해서 rules는 이름과 크기만 적고, 에이전트가 그 일을 할 때 part로 읽는다 (10/15).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formsText } from './agentForms.js'
import { currentLang } from './i18n.js'

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../docs')
const read = (file: string, missing: string): string => {
  const abs = path.join(DOCS, file)
  return fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : missing
}

/** rules 도구의 part 값 */
export const RULE_PARTS = ['tasks', 'concepts', 'proofread', 'forms'] as const
export const PART_HELP = 'Only this rule document: tasks = delegated-task rules (docs/agent-delegated-work.md), concepts = concept-note rules of the shared library, '
  + 'proofread = how to proofread a note or concept note when the user asks (docs/note-proofread.md), '
  + 'forms = the fields of every report and text you write (.agents/forms/)'

/** 맡긴 일의 규칙 */
export const tasksDoc = (): string => read('agent-delegated-work.md', '(delegated-task rules document not found)')

/**
 * 노트 교정 지침 (12/1 사용자 결정 「노트 교정 스킬」): 검토를 버튼이 아니라 대화에서 맡기고, 무엇을 보고 어떻게 내놓는지는 이 글이 정한다.
 * 프로젝트 노트와 개념노트에 같은 글이고, 앱의 도구로 주므로 Claude · Codex · Gemini 대화와 바깥 MCP 클라이언트가 같게 읽는다.
 * 화면 말이 한국어면 한국어판 (입력란의 /교정 · /proofread 명령이 이 part를 읽으라고 한다: apps/web/src/ChatComposer.tsx)
 */
export const proofreadDoc = (): string => read(currentLang() === 'ko' ? 'note-proofread.ko.md' : 'note-proofread.md', '(note proofreading guide not found)')

/** 양식 (.agents/forms/): 답 · 물음은 대화가 늘 받고, 나머지는 그 글을 쓸 때 이 part로 읽는다 (명세 133 C36). mine = 사용자가 바꾼 양식을 받는 대화의 글 (명세 157) */
export const formsDoc = (mine?: () => string): string => mine?.() || formsText() || '(forms document not found)'

/** 연결할 때의 안내(INSTRUCTIONS)에 드는 한 줄 */
export const PROOFREAD_INSTRUCTION = 'Proofread a note or concept note when the user asks (/proofread · /교정): rules with part: "proofread" (once) and follow it: '
  + 'fixes through note_edit / concept_edit with a reason each, things to judge as record_add questions.'

/** rules 끝의 목록: 긴 규칙은 이름과 크기만 (각 수 KB) */
export function moreRules(concepts: string, forms?: () => string): string {
  const size = (s: string) => `${(Buffer.byteLength(s) / 1024).toFixed(1)}KB`
  return ['# More rules (read only when your work touches them)', '',
    `- part: "tasks" · delegated tasks (workbench/tasks/*.md: done condition, result format, approval) · ${size(tasksDoc())}`,
    `- part: "concepts" · concept notes in the shared library (sources, format, what not to invent) · ${size(concepts)}`,
    `- part: "proofread" · proofreading a note or concept note when the user asks (what to look for, checking cited sentences against the papers, edits as suggestions, questions as records, the closing report) · ${size(proofreadDoc())}`,
    `- part: "forms" · the fields of a report to the user or the central conversation, a pull request, a spec, a research report · ${size(formsDoc(forms))}`].join('\n')
}

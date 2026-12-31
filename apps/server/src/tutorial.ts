// 시작하기 (12/2 공개 배포 준비 PR C, 사용자 결정 「안 A의 시작하기 쪽 + 안 B의 실제 화면 안내 카드」).
// 세 단계: ① Claude 로그인 ② 폴더 고르기 ③ 질문 남기기. ①은 화면이 이 컴퓨터의 Claude Code 로그인으로 판정하고(서버에 적지 않음),
// ②③의 진행과 마침 · 건너뜀은 이 컴퓨터의 config.yaml `tutorial:`에 적는다(Registry.tutorial).
// 저절로 여는 것은 새 설치(firstRun 표식, markFirstRun)이고 아직 마치지도 건너뛰지도 않았을 때만: 표식 없는 옛 설치는 설정 › 앱 기본정보의 「다시 보기」로만 연다.
import path from 'node:path'
import { calledRecordAgent } from './acpCustom.js'
import { noteRecordTarget, stamp } from '@rw/core'
import { USER_ANSWER_BY } from '@rw/core/contract/comments'
import type { Chat } from '@rw/core/contract/agentChats'
import type { TutorialView } from '@rw/core/contract/tutorial'
import { listComments } from './comments.js'
import { writeAtomic } from './fsutil.js'
import { t } from './i18n.js'
import { createNote } from './noteCopy.js'
import { listNotes } from './noteList.js'
import type { Registry } from './registry.js'
import { WorkbenchError, type Workbench } from './workbench.js'

/** 앱이 대화 사이에 적는 한 줄(기다림 안내 등)의 쓴 이: 답으로 세지 않는다 (RecordThread.tsx와 같은 값) */
const APP_BY = '앱'

export interface TutorialDeps {
  registry: Registry
  wbOf(rid: string): Workbench
  recordsRoot(rid: string): string
}

/** 노트가 하나도 없는 폴더에 시작하기가 만드는 예제 노트: ③에서 골라 물어볼 문장 둘 (지워도 된다) */
export function exampleNote(): { name: string; body: string } {
  return {
    name: t('처음 노트', 'First note'),
    body: t(
      '이 노트는 시작하기가 만든 예제입니다. 다 보고 나면 지워도 됩니다.\n\n## 물어볼 문장\n\n이 폴더에는 어떤 파일이 있고, 무엇부터 읽으면 좋을까?\n\n삼각형의 세 내각의 합은 180°이다. 구의 표면에 그린 삼각형에서도 그럴까?\n',
      'Getting started made this sample note. Delete it when you are done.\n\n## Sentences to ask about\n\nWhat files are in this folder, and which should I read first?\n\nThe angles of a triangle add up to 180°. Is that still true for a triangle drawn on a sphere?\n',
    ),
  }
}

/** 화면에 보일 시작하기의 지금 상태 */
export function tutorialView(d: TutorialDeps): TutorialView {
  const saved = d.registry.tutorial
  const view: TutorialView = { auto: d.registry.newInstall && !saved.state, state: saved.state ?? 'open' }
  const rid = saved.project
  if (!rid || !d.registry.ids().includes(rid)) return view
  let wb: Workbench
  try { wb = d.wbOf(rid) } catch { return view }
  const notes = listNotes(wb)
  view.folder = { rid, title: wb.readResearch().title, notes: notes.length, example: !!saved.example }
  const row = notes.find((n) => n.file === saved.note)
  const target = row && noteRecordTarget(row)
  if (row && target) view.note = { file: row.file, title: row.title, target }
  if (saved.since) {
    const ask = askSince(d.recordsRoot(rid), saved.since, d.registry.configDir)
    if (ask) view.ask = ask
  }
  return view
}

/** since(YYYYMMDD-HHMM) 뒤 그 프로젝트의 기록에 남긴 @ 질문 가운데 마지막 것과 에이전트의 첫 답 */
function askSince(root: string, since: string, configDir: string): TutorialView['ask'] {
  let best: NonNullable<TutorialView['ask']> | undefined
  for (const f of listComments(root)) {
    for (const c of f.comments) {
      // 기록 id는 c-YYYYMMDD-HHMM[-n]: 같은 꼴이라 글자 차례가 시간 차례다
      if (c.by || c.kind !== '질문' || c.id.slice(2) < since || !calledRecordAgent(configDir, c.body)) continue
      if (best && best.id >= c.id) continue
      const a = c.answers.find((x) => x.by !== USER_ANSWER_BY && x.by !== APP_BY)
      best = { target: f.target, id: c.id, title: f.title, body: c.body, ...(a && { answer: { by: a.by, at: a.at, body: a.body } }) }
    }
  }
  return best
}

/**
 * ② 폴더 고르기를 마친 프로젝트를 적고 ③에서 쓸 노트를 고른다: Markdown 노트 가운데 최근에 고친 것.
 * 노트가 하나도 없으면 예제 노트 하나를 만든다(`exampleNote`). 다른 파일은 건드리지 않는다
 */
export function tutorialFolder(d: TutorialDeps, rid: string): TutorialView {
  if (!d.registry.ids().includes(rid)) throw new WorkbenchError(404, t(`등록되지 않은 프로젝트: ${rid}`, `Not a registered project: ${rid}`))
  const wb = d.wbOf(rid)
  let notes = listNotes(wb)
  let example = false
  if (!notes.length) {
    const ex = exampleNote()
    const made = createNote(wb, { kind: 'note', name: ex.name }, { setup: d.registry.template(d.registry.latexDefault), authors: d.registry.authors }, d.registry.latexTemplates)
    writeAtomic(path.join(wb.repo, made.path), ex.body)
    notes = listNotes(wb, true)
    example = true
  }
  const pick = notes.find((n) => n.format === 'md' && n.file.endsWith('/note.md')) ?? notes[0]
  // 노트 · 질문을 처음부터: 예전 ③의 시작 때와 예제 표시는 버린다
  const { since: _since, example: _example, ...rest } = d.registry.tutorial
  d.registry.setTutorial({ ...rest, project: rid, ...(pick && { note: pick.file }), ...(example && { example: true as const }) })
  return tutorialView(d)
}

/** ③을 시작한다: 이 때부터 남긴 @ 질문을 시작하기의 질문으로 본다 (다시 누르면 다시 잰다) */
export function tutorialAsk(d: TutorialDeps, now = new Date()): TutorialView {
  const saved = d.registry.tutorial
  if (!saved.project) throw new WorkbenchError(409, t('폴더를 먼저 고르세요', 'Choose a folder first'))
  d.registry.setTutorial({ ...saved, since: stamp('compact', now) })
  return tutorialView(d)
}

/** 마친 뒤 「중앙과 이어서 정하기」 (명세 171): 중앙에 첫 안내를 한 번만 부탁한다. 이미 부탁했으면 그 중앙을 돌려준다. 보내지 못하면 적지 않아 다시 누를 수 있다 */
export function tutorialCentral(d: TutorialDeps, chats: { centralState(): { id?: string }; get(id: string): Chat; startCentral(rid: string | undefined, library: boolean): Chat }): Chat {
  const saved = d.registry.tutorial, id = chats.centralState().id
  if (saved.central && id) return chats.get(id)
  const chat = chats.startCentral(saved.project && d.registry.ids().includes(saved.project) ? saved.project : undefined, !!d.registry.libraryPath)
  d.registry.setTutorial({ ...saved, central: true })
  return chat
}

/** 마침 · 건너뜀을 적거나(open이면) 진행을 지우고 처음부터 (설정 › 앱 기본정보 「다시 보기」). 만든 예제 노트 · 등록한 프로젝트는 그대로 둔다 */
export function tutorialState(d: TutorialDeps, state: 'open' | 'done' | 'skipped', now = new Date()): TutorialView {
  if (state === 'open') d.registry.setTutorial({})
  else d.registry.setTutorial({ ...d.registry.tutorial, state, at: now.toISOString() })
  return tutorialView(d)
}

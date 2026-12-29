/**
 * 설정 파일을 저장할 때 바뀐 칸 (앱 이력의 활동, 12/27). 값은 뜻이 정해진 것(켬 · 끔 · 수 · 고르기)만 남긴다.
 * 이름 · 경로 · 주소 · 계정처럼 사용자의 정보가 든 칸은 「바뀜」만 남긴다: 보여도 되는 칸(SHOWN)에 없으면 모두 그렇다.
 */
import { syncEveryLabel } from '@rw/core'
import { t } from './i18n.js'

type Value = string | number | boolean | null
/** from · to가 없으면 「바뀜」, null이면 정하지 않은 값(기본값) */
export interface SettingChange { key: string; from?: Value; to?: Value }

/** 앱이 스스로 적는 표식이라 설정이 아니다 */
const SKIP = new Set(['firstRun', 'meAt', 'peopleAt', 'tutorial', 'removedResearches', 'latexBuiltins', 'ui.layoutKnown', 'agents.mergeSeen', 'agents.terminalRead', 'agents.start', 'agents.screens'])
/** 안의 칸마다 견주는 묶음 */
const OPEN = new Set(['ui', 'sync', 'agents', 'agents.limits', 'plugins'])
const SHOWN = /^(?:engine|multiDevice|openServer|librarySync|ui\.\w+|sync\.\w+|plugins\.[\w-]+|agents\.(?:instructions|questions|at|feedback|merge|minutes|screenEvery|sleepFrom|sleepTo|helper|review|agent|devReport|limits\.\w+))$/
/** 한 번에 이보다 많이 바뀌면(설정 옮기기 · 맞추기) 묶음마다 한 줄 */
const MANY = 6

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** 동기화의 한 칸 {mode, every}은 글 하나로: manual 또는 초 */
const leaf = (key: string, v: unknown): Value | undefined => {
  if (v === undefined) return null
  if (key.startsWith('sync.') && isRecord(v)) return v.mode === 'manual' ? 'manual' : typeof v.every === 'number' ? v.every : undefined
  if (typeof v === 'boolean' || typeof v === 'number') return v
  return typeof v === 'string' && /^[\w.:-]{1,30}$/.test(v) ? v : undefined
}

export function settingChanges(before: unknown, after: unknown): SettingChange[] {
  const out: SettingChange[] = []
  const walk = (a: Record<string, unknown>, b: Record<string, unknown>, at: string) => {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const key = at + k
      if (SKIP.has(key) || JSON.stringify(a[k]) === JSON.stringify(b[k])) continue
      if (OPEN.has(key)) { walk(isRecord(a[k]) ? a[k] : {}, isRecord(b[k]) ? b[k] : {}, `${key}.`); continue }
      const from = SHOWN.test(key) ? leaf(key, a[k]) : undefined, to = SHOWN.test(key) ? leaf(key, b[k]) : undefined
      out.push(from === undefined || to === undefined ? { key } : { key, from, to })
    }
  }
  walk(isRecord(before) ? before : {}, isRecord(after) ? after : {}, '')
  return out.length <= MANY ? out : [...new Set(out.map((c) => c.key.split('.')[0]!))].map((key) => ({ key }))
}

/** 칸의 이름. 없는 칸은 묶음의 이름과 키로 보인다 */
const NAMES = (): Record<string, string> => ({
  engine: t('LaTeX 엔진', 'LaTeX engine'), library: t('라이브러리 폴더', 'Library folder'), librarySync: t('라이브러리 동기화 방식', 'Library sync'), libraryCode: t('검증 코드 저장소', 'Verification code repository'),
  study: t('Obsidian 폴더', 'Obsidian folder'), reviews: t('Topic Review 폴더', 'Topic Review folder'), pdfFolders: t('논문 PDF 폴더', 'Paper PDF folders'), personalRepo: t('개인 저장소', 'Personal repository'),
  gitIdentity: t('커밋 이름', 'Commit name'), researches: t('프로젝트 목록과 정보', 'Project list and details'), multiDevice: t('여러 기기로 쓰기', 'Use on several devices'), openServer: t('서버 화면으로 열기', 'Open the server screen'),
  workFolder: t('작업 폴더', 'Work folder'), envFolders: t('환경에 더한 폴더', 'Folders of environments'), envNets: t('환경의 네트워크', 'Network of environments'),
  latexTemplates: t('LaTeX 서식', 'LaTeX templates'), latexDefault: t('기본 LaTeX 서식', 'Default LaTeX template'), authors: t('저자와 소속', 'Authors and affiliations'), people: t('네트워킹 사람', 'Networking people'),
  aiKey: t('AI 키', 'AI key'), aiUse: t('앱이 묻는 AI', 'AI the app asks'),
  ui: t('화면', 'Display'), 'ui.language': t('언어', 'Language'), 'ui.theme': t('테마', 'Theme'), 'ui.fontSize': t('글자 크기', 'Font size'), 'ui.density': t('간격', 'Density'), 'ui.accent': t('강조 색', 'Accent color'), 'ui.layouts': t('위젯 배치', 'Widget layout'),
  'ui.openText': t('글 작업물을 여는 곳', 'Where text outputs open'), 'ui.openLatex': t('LaTeX 작업물을 여는 곳', 'Where LaTeX outputs open'), 'ui.openTable': t('표 작업물을 여는 곳', 'Where table outputs open'), 'ui.openWeb': t('웹 쪽 작업물을 여는 곳', 'Where web page outputs open'), 'ui.openImage': t('그림 작업물을 여는 곳', 'Where image outputs open'), 'ui.openPdf': t('PDF 작업물을 여는 곳', 'Where PDF outputs open'), 'ui.openData': t('자료 작업물을 여는 곳', 'Where data outputs open'),
  sync: t('동기화', 'Sync'), 'sync.publish': t('올리는 간격', 'Push interval'), 'sync.pull': t('받는 간격', 'Pull interval'), 'sync.update': t('새 버전 확인 간격', 'Update check interval'),
  agents: t('에이전트', 'Agents'), 'agents.feedback': t('피드백 맡기기', 'Feedback pickup'), 'agents.merge': t('피드백 PR 합치기', 'Feedback pull request merge'), 'agents.screenEvery': t('제안 검수 반복주기', 'Proposal screening interval'), 'agents.sleepFrom': t('수면시간 시작', 'Sleep hours start'), 'agents.sleepTo': t('수면시간 끝', 'Sleep hours end'), 'agents.kinds': t('대화 종류별 설정', 'Settings by conversation kind'), 'agents.limits.chats': t('동시 실행 수', 'Conversations at once'),
  plugins: t('기능', 'Features'),
})

const shown = (key: string, v: Value): string => {
  if (v === null) return t('기본값', 'default')
  if (typeof v === 'boolean') return v ? t('켬', 'on') : t('끔', 'off')
  if (key.startsWith('sync.')) return v === 'manual' ? t('수동', 'manual') : typeof v === 'number' ? syncEveryLabel(v, t('ko', 'en') === 'ko') : v
  if (key === 'agents.screenEvery') return v === 0 ? t('끔', 'off') : t(`${v}시간`, `${v} h`)
  return String(v)
}

/** 사람과 에이전트가 읽는 한 줄: 「받는 간격: 5분 → 10분」 · 「AI 키: 바뀜」 */
export function settingText(c: SettingChange): string {
  const names = NAMES(), [group = '', ...rest] = c.key.split('.')
  const name = names[c.key] ?? (rest.length ? `${names[group] ?? group} › ${rest.join('.')}` : group)
  return c.from === undefined || c.to === undefined ? `${name}: ${t('바뀜', 'changed')}` : `${name}: ${shown(c.key, c.from)} → ${shown(c.key, c.to)}`
}

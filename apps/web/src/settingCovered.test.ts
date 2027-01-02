// 빠진 설정을 찾는 시험 (명세 139 C9). 새 설정을 만들면 여기서 실패한다: 중앙이 카드로 제안할 수 있게 core setting-list.ts에 적고 아래 표에서 그 열쇠를 가리키거나, 설정이 아닌 까닭을 적는다.
// 셋을 본다: 설정 화면의 줄(SetRow) · 저장 계약의 칸 · 줄을 쓰지 않는 화면이 보내는 저장 요청
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AgentSettings, SyncSettingsView, UiSettings } from '@rw/core/contract/settings'
import { MultiDeviceBody } from '@rw/core/contract/devices'
import { APP_SETTINGS, BROWSER_SAVE, isScreenOnly, settingOf } from '@rw/core'

const SRC = import.meta.dirname
const read = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8')
/** 글자가 적히지 않은 이름은 파일과 그 식으로 */
export function rowsIn(file: string, text: string): string[] {
  if (!/\bSetRow\b[^\n]*from '[./]*parts\/SetRow'/.test(text)) return []
  return [...text.matchAll(/<SetRow\b([^\n]*(?:\n\s+name=[^\n]*)?)/g)].map(([, head = '']) =>
    /ui="([^"]+)"/.exec(head)?.[1] ?? /name=\{t\('([^']+)'/.exec(head)?.[1] ?? `${file}: ${/(?:ui|name)=\{([^}]{1,20})/.exec(head)?.[1]}`)
}
/** 「PUT /api/…」. 주소의 바뀌는 곳은 :x로 */
export const savesIn = (text: string): string[] => [...text.matchAll(/req\((`[^`]+`|'[^']+'|\w+), *([^\n]*)/g)].flatMap(([, url = '', rest = '']) => {
  const m = /(?:send|sendSecured)\('(\w+)'|method: '(\w+)'/.exec(rest), method = m?.[1] ?? m?.[2]
  return method && method !== 'GET' ? [`${method} ${url.replace(/[`']/g, '').replace(/\$\{[^}]*\}/g, ':x')}`] : []
})

/** 설정 화면의 줄 → 목록의 열쇠 */
const ROWS: Record<string, string[]> = {
  '개발 기간 보고 규칙': ['dev-report'], '질문 처리': ['questions'], '지시 처리': ['instructions'], '지시 처리 시각': ['answers-at'], '자동 검토': ['review', 'reviewers'],
  '에이전트 제안 검수': ['screen-every'], '검수 수면시간': ['screen-sleep-from', 'screen-sleep-to'], '피드백 맡기기': ['feedback-pick'], '피드백 합치기': ['feedback-merge'], '피드백 한도': ['feedback-minutes'],
  '다음 행동 제안': ['next-actions'], '기본 에이전트': ['default-agent'], '기본 계정 줄': ['claude-default-account', 'codex-default-account'], '기본 모델 줄': ['default-model'], '기본 노력 줄': ['default-effort'],
  '동시 실행 수': ['chats-at-once'], "AgentLimits.tsx: central ? '자동 압축 기준 ": ['compact-central', 'compact-other'], '격리가 없는 대화의 권한': ['outside-permission'],
  '서버와 맞춤': ['server-sync'], '옛 시작 권한 줄': ['start-free-project', 'start-free-app'], '중앙이 쓸 계정': ['central-account'],
  '대화 알림': ['alert-chats'], '피드백 알림': ['alert-feedback'], '소리': ['alert-sound'], '여러 기기로 쓰기': ['multi-device'], '잠자지 않기': ['stay-awake'],
  '만드는 형식 줄': ['makeReport', 'makeTable', 'makeFigure', 'makeSlides'], 'SyncSettings.tsx: row.ui': ['sync-publish', 'sync-pull', 'app-update'], '업데이트 중 작업 유지': ['agent-keeper'], '새 버전으로 바꾸는 간격': ['app-restart'],
  // 화면만 여는 설정
  '에이전트 계정': ['agent-sign-in'], '상태 알리기 스위치': ['agent-tools'], '앱 밖 접속': ['agent-tools'], '이 컴퓨터에서 찾음': ['agent-tools'], '앱 개발 격리': ['app-isolation'], '계정 저장소': ['backup'], '개인 저장소': ['personal-repo'],
  '달력 주소': ['outside-accounts'], '구글 캘린더': ['outside-accounts'], '구글 클라이언트': ['outside-accounts'], '설정 동기화': ['outside-accounts'],
  '노트와 기록 저장 위치': ['data-places'], '논문 PDF 저장 위치': ['data-places'], '클라우드 줄': ['data-places'], '다른 폴더': ['data-places'], '라이브러리 경로': ['data-places'],
  '새 PDF를 저장하는 폴더': ['data-places'], 'PDF를 더 찾는 폴더': ['data-places'], '다른 컴퓨터에서 쓰는 폴더': ['data-places'],
  '이 컴퓨터를 폰에서 열기': ['phone'], 'PhoneSettings.tsx: <>{st.installed ? t(': ['phone'], '저장 공간 줄': ['storage'],
}
const SHOWS = '값을 보이기만 한다', PROJECT = '앱의 설정이 아니라 프로젝트 하나의 값이다', LIBRARY = '앱의 설정이 아니라 라이브러리의 내용이다'
const NOT_ROWS: Record<string, string> = {
  'SettingsPage.tsx: name': '화면과 편집기의 줄 모두. 계약 UiSettings의 칸으로 본다',
  '직접 고른 대화': SHOWS, '밖에서 도는 에이전트': SHOWS, '늘 묻는 일': SHOWS, '마지막 백업': SHOWS, '중앙 규칙 링크': SHOWS, '막힌 일': SHOWS, '라이브러리 Git 상태': SHOWS, '개념노트 수': SHOWS, '그림 수': SHOWS,
  '시험 알림': '한 번 보내 보는 단추다',
  'Obsidian Study': SHOWS, '메모 동기화': SHOWS, '저장 공간 전체 크기': SHOWS, 'AppUpdate.tsx: <>{line': SHOWS,
  '합친 계정 안내': '바뀐 설정의 안내', '합친 값 안내': '바뀐 설정의 안내', '서버와 설정이 다릅니다': '안내. 맞추는 것은 「서버와 맞춤」이다',
  '운영 문서 줄': LIBRARY, '운영 문서 더하기': LIBRARY, '결과물 파일 형식': PROJECT, 'PDF 서식': PROJECT, '새 대화의 에이전트': PROJECT, '새 대화의 권한': PROJECT,
  '끝나는 때': '맡기기 하나의 값이다', '검사 명령': PROJECT, 'Lean 코드 폴더': PROJECT, '검사 명령 허락': PROJECT, '검사 돌리기': PROJECT, '라이브러리 코드와 버전 견주기': PROJECT, '수정 권한': PROJECT, 'Lean 라이브러리': PROJECT,
}
/** 저장 계약의 칸 가운데 목록의 저장이 쓰지 않는 것 */
const DERIVED = '서버가 답에만 싣는다'
const NOT_FIELDS: Record<string, string> = {
  layouts: '첫 화면 배치. 화면에서 보며 고친다', layoutKnown: '배치와 함께 적는 것', start: '새 설치의 표식', proposals: PROJECT, mergeSeen: '안내를 닫았다는 표식', terminalRead: '앞 버전의 칸. terminalOff가 대신한다',
  chatCap: DERIVED, isolation: DERIVED, place: DERIVED, narrowed: DERIVED, available: DERIVED,
}
/** 설정 화면이 쓰는 호출의 파일 (api/). 줄(SetRow)을 쓰지 않는 표와 창도 여기로 저장한다 */
const API = ['account', 'agentEnvironments', 'agentHooks', 'agentMcp', 'app', 'appBox', 'appPassword', 'backup', 'claudeAccounts', 'devices', 'google', 'latex', 'nextAccounts', 'phone', 'plugins', 'settings', 'setup', 'storage', 'tex']
const SAVES: Record<string, string> = {
  'PUT /api/settings/ai-key': 'agent-sign-in', 'DELETE /api/settings/ai-key/:x': 'agent-sign-in', 'PUT /api/settings/ai-key/use': 'answer-ai',
  'POST /api/settings/codex/install': 'agent-sign-in', 'POST /api/settings/codex/login': 'agent-sign-in', 'POST /api/settings/codex/switch': 'agent-sign-in',
  'PUT /api/settings/agents': 'default-agent', 'PUT /api/settings/sync': 'sync-pull', 'PUT /api/settings': 'theme', 'PUT /api/multi-device': 'multi-device', 'PUT /api/plugins/:x': 'extension:flow',
  'POST /api/settings/env-folders': 'environment-access', 'POST /api/settings/env-net': 'environment-access', 'POST /api/settings/env-folders/remove': 'environment-access',
  'PUT /api/settings/common-rules': 'common-rules', 'PUT /api/settings/my-guides/:x': 'common-rules', 'POST /api/settings/my-guides/:x/use': 'common-rules',
  // api/claudeAccounts.ts는 주소의 앞을 이름으로 쓴다
  'POST base': 'agent-sign-in', 'POST :x/:x/limit': 'agent-sign-in', 'POST :x/:x/login': 'agent-sign-in', 'POST :x/:x/logout': 'agent-sign-in', 'PATCH :x/:x': 'agent-sign-in', 'POST :x/:x/code': 'agent-sign-in', 'DELETE :x/:x': 'agent-sign-in', 'POST :x/roles': 'claude-default-account',
  'PUT /api/next-accounts': 'next-accounts',
  'POST /api/account/login': 'outside-accounts', 'POST /api/account/cancel': 'outside-accounts', 'POST /api/account/logout': 'outside-accounts', 'POST /api/account/sync': 'outside-accounts',
  'PUT /api/google/client': 'outside-accounts', 'DELETE /api/google/client': 'outside-accounts', 'POST /api/google/connect': 'outside-accounts', 'POST /api/google/disconnect': 'outside-accounts',
  'POST /api/google/calendars': 'outside-accounts', 'PATCH /api/google/calendars/:x': 'outside-accounts', 'DELETE /api/google/calendars/:x': 'outside-accounts', 'POST /api/google/calendars/sync': 'outside-accounts', 'POST /api/google/sync/push': 'outside-accounts', 'POST /api/google/sync/restore': 'outside-accounts',
  'POST /api/devices/server': 'devices', 'POST /api/chat-place/go': 'devices', 'PUT /api/chat-place/open': 'devices', 'POST /api/devices/:x/logout': 'devices', 'DELETE /api/devices/:x/logout': 'devices', 'DELETE /api/devices/:x': 'devices', 'POST /api/devices/:x/restore': 'devices','POST /api/devices/:x/account-jobs': 'devices', 'DELETE /api/devices/:x/accounts/:x/:x': 'devices', 'POST /api/devices/:x/update': 'update-now',
  'DELETE /api/phone/links/:x': 'phone', 'DELETE /api/phone/passkeys/:x': 'phone', 'POST /api/phone/passkeys/options': 'phone', 'POST /api/phone/passkeys': 'phone',
  'PUT /api/phone/alerts': 'alert-chats', 'DELETE /api/phone/alerts': 'alert-chats', 'POST /api/phone/alerts/key': 'alert-chats', 'POST /api/phone/alerts/test': 'alert-chats',
  'DELETE /api/phone/server/links/:x': 'phone', 'DELETE /api/phone/server/passkeys/:x': 'phone',
  'POST /api/phone/on': 'phone', 'POST /api/phone/off': 'phone', 'POST /api/app-key/ticket': 'phone', 'POST /api/app-box/on': 'app-isolation', 'PUT /api/app/folders/work': 'work-folder', 'POST /api/backup': 'backup',
  'POST /api/mcp-servers': 'agent-tools', 'PUT /api/mcp-servers/:x': 'agent-tools', 'DELETE /api/mcp-servers/:x': 'agent-tools', 'POST /api/agent-hooks/install': 'agent-tools', 'POST /api/setup/agents/:x/register': 'agent-tools', 'PUT /api/setup/outside': 'agent-tools', 'PUT /api/setup/outside/:x': 'agent-tools',
  'PUT /api/setup/git': 'personal-repo', 'POST /api/setup/personal/create': 'personal-repo', 'PUT /api/setup/personal': 'personal-repo', 'PUT /api/setup/library': 'data-places', 'POST /api/setup/library/create': 'data-places',
  'PUT /api/latex-templates/:x': 'documents', 'POST /api/latex-templates': 'documents', 'DELETE /api/latex-templates/:x': 'documents', 'PUT /api/latex-templates-default': 'documents', 'PUT /api/authors': 'documents', 'PUT /api/latex-macros': 'documents', 'POST /api/tex/install': 'documents',
}
const NOT_SAVES: Record<string, string> = {
  'POST PATH': '앱 비밀번호. 에이전트가 다루지 않는다', 'PUT PATH': '앱 비밀번호', 'POST :x/check': '앱 비밀번호', 'POST :x/forget': '앱 비밀번호',
  'POST /api/setup/fetch': '프로젝트를 받는 일이다',
}

const files = fs.readdirSync(SRC, { recursive: true }).map(String).filter((f) => f.endsWith('.tsx') && !f.includes('.test.'))
const rows = () => files.flatMap((f) => rowsIn(f.replaceAll('\\', '/').split('/').at(-1)!, read(f)))
const saves = () => API.flatMap((f) => savesIn(read(`api/${f}.ts`)))
/** 표에 없는 것 */
const missing = (found: readonly string[], ...tables: Record<string, unknown>[]) => [...new Set(found)].filter((x) => !tables.some((t) => x in t))
const HOW = 'core setting-list.ts에 적고 이 시험의 표에서 그 열쇠를 가리키거나, 설정이 아닌 까닭을 적는다'

describe('빠진 설정을 찾는다', () => {
  it('설정 화면의 줄은 모두 목록에 있거나 설정이 아닌 까닭이 있다', () => {
    expect(rows().length).toBeGreaterThan(60)
    expect(missing(rows(), ROWS, NOT_ROWS), HOW).toEqual([])
  })

  it('저장 계약의 칸은 모두 목록의 저장이 쓰거나 설정이 아닌 까닭이 있다', () => {
    const written = new Set<string>()
    for (const s of APP_SETTINGS) {
      if (isScreenOnly(s)) continue
      // 칸의 이름만 본다. 받는 값이 아니면 몸이 비는 설정이 있어 값을 몇 개 넣어 본다
      for (const { url, body } of ['on', 'manual', 'never', '0'].map(s.save)) {
        if (url === BROWSER_SAVE) continue
        const ui = body.ui
        for (const k of Object.keys(typeof ui === 'object' && ui ? ui : body)) written.add(k)
      }
    }
    const fields = [UiSettings, AgentSettings, SyncSettingsView, MultiDeviceBody].flatMap((x) => Object.keys(x.shape))
    expect(missing(fields, Object.fromEntries([...written].map((k) => [k, 1])), NOT_FIELDS), HOW).toEqual([])
  })

  it('줄을 쓰지 않는 화면의 저장 요청도 모두 목록에 있거나 까닭이 있다', () => {
    expect(saves().length).toBeGreaterThan(50)
    expect(missing(saves(), SAVES, NOT_SAVES), HOW).toEqual([])
  })

  it('표가 가리키는 열쇠는 모두 목록에 있고, 없어진 줄과 요청은 표에 남지 않는다', () => {
    const at = [...Object.values(ROWS).flat(), ...Object.values(SAVES)]
    expect(at.filter((k) => !settingOf(k))).toEqual([])
    const now = new Set([...rows(), ...saves()])
    expect([ROWS, NOT_ROWS, SAVES, NOT_SAVES].flatMap((t) => Object.keys(t)).filter((x) => !now.has(x))).toEqual([])
  })

  it('견줌: 표에 없는 줄과 요청을 더하면 찾아낸다', () => {
    const page = "import { SetRow } from './parts/SetRow'\n<SetRow ui=\"새 설정\" name={t('새 설정', 'New')}>\n<SetRow\n  name={t('둘째', 'Two')}>"
    expect(missing(rowsIn('New.tsx', page), ROWS, NOT_ROWS)).toEqual(['새 설정', '둘째'])
    expect(missing(savesIn("  x: (v: string) => req(`/api/settings/${enc(v)}/new`, send('PUT', { v })).then(json),\n  y: () => req('/api/settings/new').then(json),"), SAVES, NOT_SAVES)).toEqual(['PUT /api/settings/:x/new'])
  })
})

import { CHAT_ENVS, LIBRARY_RID } from '@rw/core'
import { useEffect, useState } from 'react'
import type { ConceptCheck, ConceptIssue } from './api/concepts'

/**
 * 주소 뒤쪽(#)으로 화면을 기억한다. 제목줄의 뒤로/앞으로 버튼은 브라우저 기록을 그대로 쓴다.
 *   #/r/<연구>            프로젝트 정보 (목표·저장소·태그)
 *   #/r/<연구>/todo       할 일
 *   #/r/<연구>/problems[/<문제>][?view=chart|list][&at=<시도>] 흐름 목록 · 흐름 하나와 시도 (11/11). view는 고른 보기(11/12 차트 · 목록), at은 골라 둘 시도
 *   #/r/<연구>/problems/<문제>/<시도>              시도 화면 (11/12: 차트의 점은 미리보기, 전부는 이 화면)
 *   #/r/<연구>/edits[?key=] 고침 검토 (그 프로젝트의 에이전트 고침만, 10/14 사용자 결정)
 *   #/r/<연구>/map        지도 (예전 /tree도 여기로)
 *   #/r/<연구>/s/<진술>    진술 노트 (저장소의 statements/)
 *   #/r/<연구>/log        기록
 *   #/r/<연구>/k/<작업>    맡긴 일의 보고서 (workbench/tasks/<작업>.md)
 *   #/r/<연구>/m/<파일>    자료 (materials/의 PDF·그림)
 *   #/r/<연구>/outputs     작업물 (workbench/outputs/, 12/2: 대화가 건넨 결과 · 데이터 · 그림 · 보고서)
 *   #/r/<연구>/outputs/<작업물>  작업물 하나를 가운데 탭으로 (12/22)
 *   #/r/<연구>/f/<경로>    저장소 파일 읽기 (기록 글 속 경로를 눌러 연다. 옮긴 · 지운 파일도, 10/19)
 *   #/r/<연구>/w/<파일>    원고의 장·부록 (research.yaml sources.manuscript)
 *   #/about[/<쪽>]        이 앱 소개 (쪽마다 한 주제: 한눈에, 홈, 프로젝트, 노트 …)
 *   #/docs[/<탭>[/<묶음>]]  앱 문서의 첫 화면 · 탭 · 묶음 (명세 133)
 *   #/docs/doc/<경로>[?from=<초안의 자리>][&at=<조건 번호>]  앱 문서의 글이나 파일 하나 (at = 보일 확인할 것)
 *   #/docs/area/<영역>[?tab=<탭>]  영역 하나의 목표와 명세
 *   #/settings[/<부분>[/<PR>]] 설정 (update/<PR>: 업데이트 이력의 그 줄, features/<id>: 그 기능의 상세) (왼쪽 사이드바로 부분을 고른다. latex = PDF 서식, 예전 #/latex도 여기로)
 *   #/settings/agents/<하위> 설정 › 에이전트의 하위 쪽 (12/1 시안 「에이전트 설정 탭 넷」: accounts 에이전트 계정 · conversation 대화 기본 설정 · permissions 권한과 자동화 범위 · tools 도구와 연결).
 *   옛 주소 #/settings/agents는 계정으로, 옛 하위 connect는 도구로, auto는 권한으로
 *   #/network             네트워킹 (저자와 소속, 더한 사람)
 *   #/network/<사람>       사람 한 명의 페이지 (노트 참고 문헌에 있는 그 사람의 논문)
 *   #/feedback            피드백 모아 보기
 *   #/feedback/<키>       그 피드백 항목을 펼쳐 처리 기록 · 답까지 (키는 "날짜 시각 대상")
 *   #/feedback/proposals  에이전트 제안 갈래 (12/2, 알림 종의 줄이 연다). #/feedback/proposals/<보고 id>는 그 보고를 펼친다
 *   #/agent[/<대화>]       에이전트 대화 (모든 프로젝트, 10/21)
 *   #/agent/repo/<연구>    그 프로젝트의 저장소 (GitHub와 같은지 · 동기화하기, 12/23). 옛 #/repos는 설정 › 동기화의 프로젝트 저장소(#/settings/repos)로
 *   #/start               시작하기 (12/2 공개 배포 준비: 처음 켰을 때의 세 단계, 설정 › 앱 기본정보 「다시 보기」)
 *   #/turns               내 차례 (10/31: 모든 프로젝트의 에이전트 질문 · 맡긴 일 결과 · 흐름 결정 · 수정 검토. 폰은 연구의 것만, 12/26)
 *   #/manage              관리 (폰, 12/26: 설정과 앱 고치기)
 *   #/shelves             라이브러리 첫 화면 (폰, 12/26: 지식 · 논문 · 작업물과 이어 보기)
 *   #/memos[/<메모>]        달력 · 메모 페이지의 메모 탭 (12/26: 홈의 달력 메모를 크게 읽고 고친다. new = 새 메모)
 *   #/memos/calendar[/<메모>]  같은 페이지의 달력 탭 (12/28: 한 달 달력, 메모는 달력 옆에 연다)
 *   #/review[?key=]      개념노트의 에이전트 고침 검토 (key = concept:<id>, 그 노트를 연 채). scope=<연구>는 그 프로젝트의 고침 검토 탭으로 간다
 *   #/papers              논문 라이브러리 첫 화면 (최근 더한 논문 · 점검 · 통계)
 *   #/papers/list         논문 목록 (표 · 카드)
 *   #/papers/<거르기>       논문 목록을 거른 채 (comments · waiting · none · project:<연구> …)
 *   #/papers/open/<키>     논문 하나 열기 (PDF + 코멘트)
 *   #/papers/read/<번호>   라이브러리에 넣기 전에 읽기 (arXiv 번호나 DOI, 11/5)
 *   #/figures             그림 라이브러리 첫 화면 (최근 더한 그림 · 점검 · 통계)
 *   #/figures/list        그림 목록 (카드 · 표)
 *   #/figures/<거르기>      그림 목록을 거른 채 (library · unused · project:<연구> …)
 *   #/figures/open/<그림>   그림 하나 크게 보기 (아래 목록 줄 + 정보)
 *   #/library             지식 (주제마다 Study·개념노트·Topic Review·문헌노트)
 *   #/library/list         지식 목록 (분류·이상·점검 거르기는 query에)
 *   #/library/t/<주제>[#절] 지식 — 그 주제를 고른 채 (#절: 그 절까지 내림, 명세 83)
 *   #/library/map[/<주제>] 지식 지도 (지식 사이드바의 "지도" 줄, 주제가 있으면 그 초점 보기)
 *   #/library/study        공부 현황 (레일의 「공부」)
 *   #/library/study/list   공부 주제 목록 (명세 181)
 *   #/library/study/<id>[/<장 번호>]  주제 하나. 번호가 있으면 그 장을 연다
 *   #/library/study/<id>/about · refs · plan  그 주제의 설명 · 참고 자료 · 읽을 것과 할 일
 *   #/library/study/<id>/quiz · solve[/<묶음>]  문제와 복습, 문제 풀기 · 복습 (명세 181 PR 4). 묶음이 있으면 그 묶음을 푼다
 *   #/library/study/<id>/outline  에이전트와 목차 조율 (명세 181 PR 2)
 *   #/library/study/_new/<대화>   에이전트와 정하는 새 주제. 주제의 id는 _로 시작하지 않는다
 *   #/library/study/<id>/note/<노트 id>[#절]  그 주제에서 다듬는 공부 노트 (명세 175)
 *   #/library/study/<id>/file/<작업물>  그 주제가 가진 작업물 하나 (2027-01-01)
 *   #/library/learn        옛 "공부할 것" 주소 → 지식 첫 화면 (10/6: 만들기 메뉴와 점검 "초안 검토"로 합침)
 *   #/r/<연구>/c/<id>[#절] 개념노트 (라이브러리)를 이 프로젝트의 작업 화면에서
 *   #/r/<연구>/p/<id>      문헌노트 (라이브러리)를 이 프로젝트의 작업 화면에서
 */
/** 공부 주제의 오른쪽에 여는 것 (장이 아닌 것) */
const STUDY_VIEWS = ['about', 'refs', 'plan', 'quiz', 'solve', 'outline'] as const
export type StudyView = (typeof STUDY_VIEWS)[number]

export type Route =
  | { page: 'home'; /** 채운 채 여는 프로젝트 등록 창 (#/register?…, 12/14 피드백 14:44) */ register?: RegisterDraft }
  | { page: 'about'; part?: string; anchor?: string }
  /** 앱 문서 (명세 133): view가 없으면 첫 화면, 'doc'이면 글이나 파일 하나(id = 저장소 기준 경로, from = 초안이 있는 곳), 'area'면 영역 하나(id = 영역의 한국어 이름, tab = 들어온 탭), 그 밖은 탭의 id */
  | { page: 'docs'; view?: string; id?: string; from?: string; tab?: string; at?: string }
  | { page: 'settings'; part?: string; /** 업데이트 이력에서 보일 PR (소개 절의 "업데이트 #n") */ pr?: number; /** 설정 › 확장 기능에서 연 기능의 id (상세 화면) */ item?: string; /** 설정 › 에이전트의 하위 쪽 (12/1). 없으면 계정 */ sub?: AgentSub }
  | { page: 'network'; person?: string }
  | { page: 'feedback'; key?: string; proposals?: true; report?: string }
  /** part 'calendar': 계정 › 캘린더와 메모로 (한 일 달력의 「구글 캘린더 연결」, 11/30) */
  | { page: 'account'; part?: 'calendar' }
  /** 에이전트 대화 (10/21). id가 없으면 새 대화. project는 id 'repo'(저장소 쪽, 12/23)가 보일 프로젝트 */
  | { page: 'agent'; id?: string; project?: string }
  | { page: 'turns'; /** 이 곳의 것만 (프로젝트 id · _app · _library …) */ place?: string; /** 「일주일 넘은 것」을 펼친 채 (폰, 2027-01-02) */ old?: true; /** 「확인할 것」 보기 (폰, 2027-01-02) */ confirm?: true }
  /** 폰의 관리 (홈의 ⚙, 12/26)와 라이브러리 첫 화면 */
  | { page: 'manage' }
  | { page: 'shelves' }
  | { page: 'memos'; /** 메모 id, 새 메모는 'new' */ id?: string; /** 달력 탭 */ calendar?: true; /** 달력에서 고른 채 여는 날 (YYYY-MM-DD, 폰의 홈에서 누른 일정) */ day?: string }
  /** 시작하기 (12/2): ① Claude 로그인 ② 폴더 고르기 ③ 질문 남기기 */
  | { page: 'start' }
  /** 옛 레일의 저장소: 설정 › 저장소로 연다 (12/23). 현황과 저장소 쪽의 「저장소에서 동기화 ›」가 아직 쓴다 */
  | { page: 'repos' }
  /** 폰의 프로젝트 탭 (10/31): 목록 · 프로젝트 안(주제 · 기록 · 맡긴 일) · 주제의 노트 */
  | { page: 'projects'; /** rid가 아닌 이름: 'rid' 있는 화면은 프로젝트 작업 화면으로 본다 (App.tsx) */ project?: string; view?: 'records' | 'tasks' | 'chats'; tid?: string }
  /** 에이전트 고침 검토 (10/8). scope는 목록을 그 프로젝트(또는 library)만 */
  | { page: 'review'; key?: string; scope?: string }
  /** 거르기(filter)나 list가 있으면 목록, 없으면 첫 화면 (10/6 라이브러리 L2) */
  | { page: 'shelf'; filter?: string; open?: string; list?: true; read?: string }
  | { page: 'figures'; filter?: string; list?: true; open?: string }
  /** view: 'map'은 지도 주소를 만드는 옛 꼴 (지도 화면이 그대로 쓴다). 읽으면 kmap이 된다 */
  /** section: [[노트#절]]로 열 때 내려갈 절 (명세 83, 주소 끝의 #절) */
  | { page: 'library'; topic?: string; section?: string; view?: 'map'; list?: true; subjectPrefix?: string; issue?: ConceptIssue; check?: ConceptCheck; showEmpty?: boolean; /** 「프로젝트」 탭: 프로젝트 공통지식만 (명세 165) */ scope?: 'shared' }
  /** 지식 지도 (10/6: 지식 화면의 보기에서 왼쪽 띠의 페이지로, 주소는 그대로) */
  | { page: 'kmap'; topic?: string }
  | { page: 'study'; list?: true; /** 에이전트와 정하는 중인 새 주제의 대화 */ draft?: string; book?: string; chapter?: number; view?: StudyView; /** 푸는 묶음 (view가 solve일 때) */ set?: string; /** 그 주제의 공부 노트 (명세 175) */ note?: string; section?: string; /** 그 주제가 가진 작업물 */ file?: string }
  | { page: 'concept'; rid: string; id: string; section?: string }
  | { page: 'paper'; rid: string; id: string }
  | { page: 'overview'; rid: string; anchor?: string }
  | { page: 'map'; rid: string }
  | { page: 'todo'; rid: string }
  /** 메모 · 할 일 · 질문. 작업은 tasks (명세 108) */
  | { page: 'records'; rid: string }
  | { page: 'tasks'; rid: string }
  /** 프로젝트의 에이전트 화면(새 대화 · 최근 대화 · 최근 작업과 작업물)과 그 하위 줄 「대화 목록」 (명세 114) */
  | { page: 'agent-home'; rid: string }
  | { page: 'agent-chats'; rid: string }
  | { page: 'edits'; rid: string; key?: string }
  | { page: 'problems'; rid: string; id?: string; view?: FlowView; at?: string; attempt?: string }
  | { page: 'info'; rid: string }
  | { page: 'agents'; rid: string }
  | { page: 'status'; rid: string }
  | { page: 'changes'; rid: string }
  | { page: 'repo'; rid: string }
  | { page: 'files'; rid: string }
  | { page: 'outputs'; rid: string }
  | { page: 'verification'; rid: string }
  | { page: 'output'; rid: string; id: string }
  | { page: 'notes'; rid: string }
  | { page: 'concepts'; rid: string }
  | { page: 'papers'; rid: string }
  | { page: 'statement'; rid: string; sid: string }
  | { page: 'log'; rid: string }
  | { page: 'doc'; rid: string; name: string }
  | { page: 'file'; rid: string; path: string }
  | { page: 'part'; rid: string; file: string }
  | { page: 'topic'; rid: string; tid: string }
  /** claim: 노트의 출처 링크로 열 때 내려갈 주장 (명세 109, 주소 끝의 #C-05) */
  | { page: 'task'; rid: string; task: string; claim?: string }

/** 설정 › 에이전트의 하위 쪽 (12/1 사용자 결정 「에이전트 탭의 하위 탭/목차에서 관리」, 같은 날 시안 「에이전트 설정 탭 넷」으로 다시 나눔. 12/4 D1 받는 지침을 더함, 12/5 공통 규칙을 이 아래로) */
export const AGENT_SUBS = ['accounts', 'conversation', 'environments', 'permissions', 'tools', 'rules'] as const
/** 옛 하위 이름 (12/1 첫 판): 연결은 도구와 연결로, 자동으로 하는 일은 권한과 자동화 범위로 */
const OLD_AGENT_SUB: Record<string, AgentSub> = { connect: 'tools', auto: 'permissions' }
export type AgentSub = (typeof AGENT_SUBS)[number]

/** 에이전트 답의 링크가 채워 여는 「새로 만들기」 칸 (12/14 피드백 14:44). 누르는 것은 사용자 */
export type RegisterDraft = { title?: string; parent?: string; goal?: string }

/** 흐름 화면의 보기: 차트(질문에서 시도가 갈라지는 나무) · 목록 */
export type FlowView = 'chart' | 'list'

/** 잘못된 %(예: `100%`)가 든 조각은 그대로 둔다. decodeURIComponent가 던지면 React 밖에서 터져 빈 화면이 된다 */
const decodeSafe = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }

/** 노트 조각의 끝 #절 (href가 이름 안의 #은 %23으로 적으니, 날 #은 절의 시작) */
const withSection = (raw: string): [string, string | undefined] => {
  const i = raw.indexOf('#')
  return i < 0 ? [decodeSafe(raw), undefined] : [decodeSafe(raw.slice(0, i)), decodeSafe(raw.slice(i + 1)) || undefined]
}

export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?')
  const raw = path.split('/').filter(Boolean)
  const parts = raw.map(decodeSafe)
  const anchor = new URLSearchParams(query).get('at') ?? undefined
  // 라이브러리는 프로젝트가 아니다: 에이전트가 이미 적은 #/r/_library/c/<id>는 그 개념노트로, 나머지는 지식 첫 화면으로 (12/28 피드백)
  if (parts[0] === 'r' && parts[1] === LIBRARY_RID) return parseRoute(parts[2] === 'c' && raw[3] ? `#/library/t/${raw[3]}` : '#/library')
  if (parts[0] === 'r' && parts[1]) {
    if (parts[2] === 'tree' || parts[2] === 'map') return { page: 'map', rid: parts[1] }
    // 옛 작업 탭 주소는 기록 화면으로 (10/21 작업 탭을 기록 안으로 합침)
    if (parts[2] === 'todo') return { page: 'records', rid: parts[1] }
    if (parts[2] === 'records') return { page: 'records', rid: parts[1] }
    if (parts[2] === 'tasks') return { page: 'tasks', rid: parts[1] }
    if (parts[2] === 'agent') return { page: parts[3] === 'chats' ? 'agent-chats' : 'agent-home', rid: parts[1] }
    if (parts[2] === 'problems') {
      const q = new URLSearchParams(query), view = q.get('view'), at = q.get('at')
      // 시도 화면은 보기 · 고른 점 없이 흐름과 시도만
      if (parts[3] && parts[4]) return { page: 'problems', rid: parts[1], id: parts[3], attempt: parts[4] }
      return { page: 'problems', rid: parts[1], ...(parts[3] && { id: parts[3] }), ...((view === 'chart' || view === 'list') && { view }), ...(parts[3] && at && { at }) }
    }
    // 옛 점 차트의 주소 (11/11 없앰): 같은 이름을 이어받은 흐름 화면으로
    if (parts[2] === 'flow') return { page: 'problems', rid: parts[1] }
    if (parts[2] === 'edits') { const key = new URLSearchParams(query).get('key'); return { page: 'edits', rid: parts[1], ...(key && { key }) } }
    if (parts[2] === 'info') return { page: 'info', rid: parts[1] }
    if (parts[2] === 'agents') return { page: 'agents', rid: parts[1] }
    if (parts[2] === 'status') return { page: 'status', rid: parts[1] }
    if (parts[2] === 'changes') return { page: 'changes', rid: parts[1] }
    if (parts[2] === 'repo') return { page: 'repo', rid: parts[1] }
    if (parts[2] === 'files') return { page: 'files', rid: parts[1] }
    if (parts[2] === 'outputs') return parts[3] ? { page: 'output', rid: parts[1], id: parts[3] } : { page: 'outputs', rid: parts[1] }
    if (parts[2] === 'verification') return { page: 'verification', rid: parts[1] }
    if (parts[2] === 'notes') return { page: 'notes', rid: parts[1] }
    if (parts[2] === 'concepts') return { page: 'concepts', rid: parts[1] }
    if (parts[2] === 'papers') return { page: 'papers', rid: parts[1] }
    if (parts[2] === 's' && parts[3]) return { page: 'statement', rid: parts[1], sid: parts[3] }
    if (parts[2] === 'log') return { page: 'log', rid: parts[1] }
    if (parts[2] === 'm' && parts[3]) return { page: 'doc', rid: parts[1], name: parts[3] }
    if (parts[2] === 'f' && parts[3]) return { page: 'file', rid: parts[1], path: parts[3] }
    if (parts[2] === 'w' && parts[3]) return { page: 'part', rid: parts[1], file: parts[3] }
    if (parts[2] === 't' && parts[3]) return { page: 'topic', rid: parts[1], tid: parts[3] }
    if (parts[2] === 'k' && parts[3]) { const [task, claim] = withSection(raw[3]!); return { page: 'task', rid: parts[1], task, ...(claim && { claim }) } }
    if (parts[2] === 'c' && parts[3]) { const [id, section] = withSection(raw[3]!); return { page: 'concept', rid: parts[1], id, ...(section && { section }) } }
    if (parts[2] === 'p' && parts[3]) return { page: 'paper', rid: parts[1], id: parts[3] }
    return { page: 'overview', rid: parts[1], anchor }
  }
  if (parts[0] === 'docs') {
    const params = new URLSearchParams(query), from = params.get('from'), tab = params.get('tab'), at = params.get('at')
    // 양식은 글 하나였다가 폴더로 나눴다 (명세 133): 옛 글과 폴더의 주소는 「양식」 화면으로
    if (parts[1] === 'doc' && /^\.agents\/forms(\.md|\/)?$/.test(parts.slice(2).join('/'))) return { page: 'docs', view: 'guides', id: 'forms' }
    // 경로의 빗금은 %2F로 적지만, 손으로 적은 주소의 빗금도 받는다
    return { page: 'docs', ...(parts[1] && { view: parts[1] }), ...(parts[2] && { id: parts.slice(2).join('/') }), ...(from && { from }), ...(tab && { tab }), ...(at && { at }) }
  }
  if (parts[0] === 'about') return parts[1] ? { page: 'about', part: parts[1], ...(parts[2] && { anchor: parts[2] }) } : { page: 'about' }
  // 계정은 설정 밖 한 페이지 (11/19). 옛 주소 설정 › 계정도 여기로
  // 기기 관리는 설정 안의 한 부분 (11/20 사용자 "설정에서 관리", "기기 관리로 하자"). 옛 이름 서버의 주소도 여기로
  if (parts[0] === 'server' || (parts[0] === 'settings' && parts[1] === 'server')) return { page: 'settings', part: 'devices' }
  // 설정 › 에이전트는 하위 쪽 넷 (12/1). 옛 하위는 옮긴 쪽으로, 하위가 없는 옛 주소 · 모르는 하위는 첫 쪽(계정)으로
  // 공통 규칙의 옛 주소 (12/5 전)
  if (parts[0] === 'settings' && parts[1] === 'rules') return { page: 'settings', part: 'agents', sub: 'rules' }
  // 지침 · 스킬 · 훅은 앱 문서의 탭으로 옮겼다 (명세 133)
  if (parts[0] === 'settings' && parts[1] === 'agents' && parts[2] === 'guides') return { page: 'docs', view: 'guides' }
  // 환경 하나 (명세 138): #/settings/agents/environments/<central · project · app>. 모르는 이름은 목록으로
  if (parts[0] === 'settings' && parts[1] === 'agents' && parts[2] === 'environments') return { page: 'settings', part: 'agents', sub: 'environments', ...(CHAT_ENVS.some((x) => x === parts[3]) && { item: parts[3] }) }
  if (parts[0] === 'settings' && parts[1] === 'agents') return { page: 'settings', part: 'agents', ...(parts[2] && { sub: AGENT_SUBS.find((x) => x === parts[2]) ?? OLD_AGENT_SUB[parts[2]] ?? 'accounts' }) }
  // 다른 컴퓨터의 프로젝트는 설정 › 여러 기기로 쓰기로 옮겼다 (명세 161)
  if (parts[0] === 'account' && parts[1] === 'elsewhere') return { page: 'settings', part: 'elsewhere' }
  if (parts[0] === 'account' || (parts[0] === 'settings' && parts[1] === 'google')) return parts[0] === 'account' && parts[1] === 'calendar' ? { page: 'account', part: 'calendar' } : { page: 'account' }
  if (parts[0] === 'settings') return parts[1] ? { page: 'settings', part: parts[1], ...(Number(parts[2]) > 0 && { pr: Number(parts[2]) }), ...(parts[1] === 'features' && parts[2] && { item: parts[2] }) } : { page: 'settings' }
  if (parts[0] === 'latex') return { page: 'settings', part: 'latex' }
  if (parts[0] === 'network') return parts[1] ? { page: 'network', person: parts[1] } : { page: 'network' }
  // 피드백 키는 「날짜 시각 대상」이라 proposals로 시작하지 않는다
  if (parts[0] === 'feedback' && parts[1] === 'proposals') return { page: 'feedback', proposals: true, ...(parts[2] && { report: parts[2] }) }
  if (parts[0] === 'feedback') return parts[1] ? { page: 'feedback', key: parts.slice(1).join('/') } : { page: 'feedback' }
  if (parts[0] === 'turns') { const q = new URLSearchParams(query), place = q.get('place'); return { page: 'turns', ...(place && { place }), ...(q.has('old') && { old: true as const }), ...(q.has('confirm') && { confirm: true as const }) } }
  if (parts[0] === 'manage') return { page: 'manage' }
  if (parts[0] === 'shelves') return { page: 'shelves' }
  if (parts[0] === 'memos' && parts[1] === 'calendar') { const day = new URLSearchParams(query).get('day'); return { page: 'memos', calendar: true, ...(parts[2] && { id: parts[2] }), ...(day && /^\d{4}-\d\d-\d\d$/.test(day) && { day }) } }
  if (parts[0] === 'memos') return parts[1] ? { page: 'memos', id: parts[1] } : { page: 'memos' }
  if (parts[0] === 'start') return { page: 'start' }
  if (parts[0] === 'register') {
    const q = new URLSearchParams(query), cut = (k: string, n: number) => q.get(k)?.trim().slice(0, n) || undefined
    const title = cut('title', 120), parent = cut('parent', 500), goal = cut('goal', 300)
    return { page: 'home', register: { ...(title && { title }), ...(parent && { parent }), ...(goal && { goal }) } }
  }
  // 레일의 저장소는 설정으로 옮겼다 (12/23). 지금은 설정 › 동기화의 「프로젝트 저장소」 절
  if (parts[0] === 'repos') return { page: 'settings', part: 'repos' }
  if (parts[0] === 'projects') {
    if (!parts[1]) return { page: 'projects' }
    if (parts[2] === 't' && parts[3]) return { page: 'projects', project: parts[1], tid: parts[3] }
    if (parts[2] === 'records' || parts[2] === 'tasks' || parts[2] === 'chats') return { page: 'projects', project: parts[1], view: parts[2] }
    return { page: 'projects', project: parts[1] }
  }
  if (parts[0] === 'agent') return parts[1] ? { page: 'agent', id: parts[1], ...(parts[1] === 'repo' && parts[2] && { project: parts[2] }) } : { page: 'agent' }
  if (parts[0] === 'review') {
    const params = new URLSearchParams(query)
    const key = params.get('key') ?? undefined
    const scope = params.get('scope') ?? undefined
    // 연구노트의 고침은 프로젝트의 고침 검토 화면으로 (10/14, 예전 #/review?scope=<연구> · key=note:<연구>:<파일> 주소)
    const rid = scope && scope !== 'library' ? scope : /^note:([^:]+):/.exec(key ?? '')?.[1]
    if (rid) return { page: 'edits', rid, ...(key && { key }) }
    return { page: 'review', ...(key && { key }), ...(scope && { scope }) }
  }
  if (parts[0] === 'figures') return parts[1] === 'open' && parts[2] ? { page: 'figures', open: parts[2] } : parts[1] === 'list' ? { page: 'figures', list: true } : parts[1] ? { page: 'figures', filter: parts[1] } : { page: 'figures' }
  if (parts[0] === 'papers') {
    if (parts[1] === 'open' && parts[2]) return { page: 'shelf', open: parts[2] }
    if (parts[1] === 'read' && parts[2]) return { page: 'shelf', read: parts.slice(2).join('/') }
    return parts[1] === 'list' ? { page: 'shelf', list: true } : parts[1] ? { page: 'shelf', filter: parts[1] } : { page: 'shelf' }
  }
  if (parts[0] === 'library') {
    if (parts[1] === 'map') return { page: 'kmap', ...(parts[2] && { topic: parts[2] }) }
    if (parts[1] === 'study') {
      if (parts[2] === 'list') return { page: 'study', list: true }
      if (parts[2] === '_new') return { page: 'study', ...(parts[3] ? { draft: parts[3] } : { list: true }) }
      if (parts[2] && parts[3] === 'note' && raw[4]) { const [note, section] = withSection(raw[4]); return { page: 'study', book: parts[2], note, ...(section && { section }) } }
      if (parts[2] && parts[3] === 'file' && parts[4]) return { page: 'study', book: parts[2], file: parts[4] }
      const view = STUDY_VIEWS.find((v) => v === parts[3])
      return { page: 'study', ...(parts[2] && { book: parts[2] }), ...(view ? { view, ...(view === 'solve' && parts[4] && { set: parts[4] }) } : Number(parts[3]) > 0 && { chapter: Number(parts[3]) }) }
    }
    if (parts[1] === 'list') {
      const params = new URLSearchParams(query)
      const issue = params.get('issue') as ConceptIssue | null
      const check = params.get('check') as ConceptCheck | null
      return { page: 'library', list: true,
        ...(params.has('subject') && { subjectPrefix: params.get('subject')! }),
        ...(issue && ['empty', 'emptySection', 'todo', 'brokenLink', 'noSource', 'unknownCite'].includes(issue) && { issue }),
        ...(check && ['unchecked', 'changedAfterCheck', 'draftsToReview', 'nonEnglishTitles'].includes(check) && { check }),
        ...(params.get('empty') === '1' && { showEmpty: true }),
        ...(params.get('scope') === 'shared' && { scope: 'shared' as const }),
      }
    }
    if (parts[1] === 'learn') return { page: 'library' }
    if (parts[1] === 't' && parts[2]) { const [topic, section] = withSection(raw[2]!); return { page: 'library', topic, ...(section && { section }) } }
    return { page: 'library' }
  }
  return { page: 'home' }
}

/** 라이브러리 목록 화면인지 (첫 화면이 아니라) */
export const isListRoute = (r: Route) => (r.page === 'library' && !!r.list && !r.topic && !r.view) || (r.page === 'shelf' && !r.open && (!!r.list || !!r.filter)) || (r.page === 'figures' && !r.open && (!!r.list || !!r.filter))

export function href(r: Route): string {
  const e = encodeURIComponent
  switch (r.page) {
    case 'home': {
      if (!r.register) return '#/'
      const q = new URLSearchParams(Object.entries(r.register).filter((kv): kv is [string, string] => !!kv[1])).toString()
      return `#/register${q ? `?${q}` : ''}`
    }
    case 'about': return `#/about${r.part ? `/${e(r.part)}${r.anchor ? `/${e(r.anchor)}` : ''}` : ''}`
    case 'docs': {
      const q = new URLSearchParams({ ...(r.from && { from: r.from }), ...(r.tab && { tab: r.tab }), ...(r.at && { at: r.at }) })
      return `#/docs${r.view ? `/${e(r.view)}${r.id ? `/${e(r.id)}` : ''}` : ''}${q.size ? `?${q}` : ''}`
    }
    case 'settings': return `#/settings${r.part ? `/${e(r.part)}${r.part === 'agents' && r.sub ? `/${r.sub}` : ''}${r.pr ? `/${r.pr}` : r.item ? `/${e(r.item)}` : ''}` : ''}`
    case 'network': return `#/network${r.person ? `/${e(r.person)}` : ''}`
    case 'feedback': return r.proposals ? `#/feedback/proposals${r.report ? '/' + e(r.report) : ''}` : `#/feedback${r.key ? '/' + e(r.key) : ''}`
    case 'account': return `#/account${r.part ? `/${r.part}` : ''}`
    case 'turns': {
      const q = [r.place && `place=${e(r.place)}`, r.old && 'old=1', r.confirm && 'confirm=1'].filter(Boolean).join('&')
      return `#/turns${q && `?${q}`}`
    }
    case 'manage': return '#/manage'
    case 'shelves': return '#/shelves'
    case 'memos': return `#/memos${r.calendar ? '/calendar' : ''}${r.id ? `/${e(r.id)}` : ''}${r.calendar && r.day ? `?day=${r.day}` : ''}`
    case 'start': return '#/start'
    case 'repos': return '#/settings/repos'
    case 'projects': return `#/projects${r.project ? `/${e(r.project)}${r.tid ? `/t/${e(r.tid)}` : r.view ? `/${r.view}` : ''}` : ''}`
    case 'agent': return `#/agent${r.id ? `/${e(r.id)}${r.project ? `/${e(r.project)}` : ''}` : ''}`
    case 'review': {
      const p = new URLSearchParams()
      if (r.scope) p.set('scope', r.scope)
      if (r.key) p.set('key', r.key)
      return `#/review${p.size ? `?${p}` : ''}`
    }
    case 'figures': return r.open ? `#/figures/open/${e(r.open)}` : `#/figures${r.filter ? `/${e(r.filter)}` : r.list ? '/list' : ''}`
    case 'shelf': return r.read ? `#/papers/read/${e(r.read)}` : r.open ? `#/papers/open/${e(r.open)}` : `#/papers${r.filter ? `/${e(r.filter)}` : r.list ? '/list' : ''}`
    case 'library': {
      if (r.list && !r.topic && !r.view) {
        const p = new URLSearchParams()
        if (r.subjectPrefix !== undefined) p.set('subject', r.subjectPrefix)
        if (r.issue) p.set('issue', r.issue)
        if (r.check) p.set('check', r.check)
        if (r.showEmpty) p.set('empty', '1')
        if (r.scope) p.set('scope', r.scope)
        return `#/library/list${p.size ? `?${p}` : ''}`
      }
      return r.view === 'map' ? href({ page: 'kmap', ...(r.topic && { topic: r.topic }) }) : `#/library${r.topic ? `/t/${e(r.topic)}${r.section ? `#${e(r.section)}` : ''}` : ''}`
    }
    case 'kmap': return `#/library/map${r.topic ? `/${e(r.topic)}` : ''}`
    case 'study': return `#/library/study${r.list ? '/list' : r.draft ? `/_new/${e(r.draft)}` : r.book ? `/${e(r.book)}${r.note ? `/note/${e(r.note)}${r.section ? `#${e(r.section)}` : ''}` : r.file ? `/file/${e(r.file)}` : r.view ? `/${r.view}${r.view === 'solve' && r.set ? `/${e(r.set)}` : ''}` : r.chapter ? `/${r.chapter}` : ''}` : ''}`
    case 'concept': return `#/r/${e(r.rid)}/c/${e(r.id)}${r.section ? `#${e(r.section)}` : ''}`
    case 'paper': return `#/r/${e(r.rid)}/p/${e(r.id)}`
    case 'overview': return `#/r/${e(r.rid)}${r.anchor ? `?at=${e(r.anchor)}` : ''}`
    case 'map': return `#/r/${e(r.rid)}/map`
    case 'todo': return `#/r/${e(r.rid)}/todo`
    case 'records': return `#/r/${e(r.rid)}/records`
    case 'tasks': return `#/r/${e(r.rid)}/tasks`
    case 'agent-home': return `#/r/${e(r.rid)}/agent`
    case 'agent-chats': return `#/r/${e(r.rid)}/agent/chats`
    case 'problems': {
      if (r.id && r.attempt) return `#/r/${e(r.rid)}/problems/${e(r.id)}/${e(r.attempt)}`
      const q = [r.view && `view=${r.view}`, r.id && r.at && `at=${e(r.at)}`].filter(Boolean).join('&')
      return `#/r/${e(r.rid)}/problems${r.id ? `/${e(r.id)}` : ''}${q ? `?${q}` : ''}`
    }
    case 'edits': return `#/r/${e(r.rid)}/edits${r.key ? `?key=${e(r.key)}` : ''}`
    case 'info': return `#/r/${e(r.rid)}/info`
    case 'agents': return `#/r/${e(r.rid)}/agents`
    case 'status': return `#/r/${e(r.rid)}/status`
    case 'changes': return `#/r/${e(r.rid)}/changes`
    case 'repo': return `#/r/${e(r.rid)}/repo`
    case 'files': return `#/r/${e(r.rid)}/files`
    case 'verification': return `#/r/${e(r.rid)}/verification`
    case 'outputs': return `#/r/${e(r.rid)}/outputs`
    case 'output': return `#/r/${e(r.rid)}/outputs/${e(r.id)}`
    case 'notes': return `#/r/${e(r.rid)}/notes`
    case 'concepts': return `#/r/${e(r.rid)}/concepts`
    case 'papers': return `#/r/${e(r.rid)}/papers`
    case 'statement': return `#/r/${e(r.rid)}/s/${e(r.sid)}`
    case 'log': return `#/r/${e(r.rid)}/log`
    case 'doc': return `#/r/${e(r.rid)}/m/${e(r.name)}`
    case 'file': return `#/r/${e(r.rid)}/f/${e(r.path)}`
    case 'part': return `#/r/${e(r.rid)}/w/${e(r.file)}`
    case 'topic': return `#/r/${e(r.rid)}/t/${e(r.tid)}`
    case 'task': return `#/r/${e(r.rid)}/k/${e(r.task)}${r.claim ? `#${e(r.claim)}` : ''}`
  }
}

const routeGuards = new Set<(route: Route) => boolean>()
/** A temporary guard keeps an editor mounted until its close-time save settles. */
export function registerRouteGuard(guard: (route: Route) => boolean): () => void {
  routeGuards.add(guard)
  return () => { routeGuards.delete(guard) }
}
const canNavigate = (r: Route) => [...routeGuards].every((guard) => guard(r))

/** 지금 주소를 다시 고른 것: 주소는 그대로라 hashchange가 없다. 작업 화면이 가려 둔 갈래 화면을 다시 보인다 (Workspace, 11/30) */
export const ROUTE_AGAIN = 'rw-route-again'

export function go(r: Route): void {
  if (!canNavigate(r)) return
  const h = href(r)
  if (location.hash !== h) location.hash = h
  else window.dispatchEvent(new CustomEvent(ROUTE_AGAIN))
}

/** Native history and direct hash links follow the same guard as app navigation. */
export function subscribeRoute(onRoute: (route: Route) => void): () => void {
  // Browser entry keys also cover visits made before this version was loaded.
  const navigation = (window as { navigation?: {
    currentEntry: { key: string } | null
    traverseTo(key: string): { finished: Promise<unknown> }
  } }).navigation
  let acceptedHash = location.hash
  let acceptedKey = navigation?.currentEntry?.key
  let acceptedState: unknown = history.state
  let restoring = false
  const restoreFallback = () => {
    // Older browsers cannot identify the entry. Keep the prior URL intact and
    // restore this screen with a new entry rather than overwrite a past visit.
    if (location.hash !== acceptedHash) history.pushState(acceptedState, '', acceptedHash)
    acceptedKey = navigation?.currentEntry?.key
    restoring = false
  }
  const on = () => {
    if (location.hash === acceptedHash && navigation?.currentEntry?.key === acceptedKey) { restoring = false; return }
    if (restoring) return
    const next = parseRoute(location.hash)
    if (!canNavigate(next)) {
      if (navigation && acceptedKey) {
        restoring = true
        try { void navigation.traverseTo(acceptedKey).finished.then(() => { restoring = false }, restoreFallback) }
        catch { restoreFallback() }
      } else restoreFallback()
      return
    }
    acceptedHash = location.hash
    acceptedKey = navigation?.currentEntry?.key
    acceptedState = history.state
    onRoute(next)
  }
  window.addEventListener('popstate', on)
  window.addEventListener('hashchange', on)
  return () => { window.removeEventListener('popstate', on); window.removeEventListener('hashchange', on) }
}

/**
 * 글 속 링크(<a href="#/…">)가 지금 주소를 가리키면 브라우저는 아무 일도 하지 않는다(hashchange가 없다). go()와 같게 다시 고른 것으로 알린다
 * (12/23 피드백 「앱 안 링크가 작동을 안 해」: 대화 · PDF 탭이 가린 갈래 화면으로 가는 링크). 새 창으로 여는 누름과 화면이 스스로 처리한 누름은 그대로
 */
export function linkAgain(e: MouseEvent): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const a = e.target instanceof Element ? e.target.closest('a[href^="#/"]') : null
  if (!a || a.getAttribute('target') || a.getAttribute('href') !== location.hash) return
  window.dispatchEvent(new CustomEvent(ROUTE_AGAIN))
}

/** seen(화면을 그릴 때 읽은 주소)에서 벌써 바뀌었으면 바로 알리고, 그 뒤 바뀔 때마다 알린다 */
export function followRoute(seen: string, onRoute: (route: Route) => void): () => void {
  if (location.hash !== seen) onRoute(parseRoute(location.hash))
  return subscribeRoute(onRoute)
}

export function useRoute(): Route {
  // 첫 화면을 그리는 사이에 바뀐 주소(시작하자마자 누른 알림 · 뒤로 가기)는 아직 듣는 곳이 없어 놓친다: 듣기 시작할 때 처음 읽은 주소와 견준다
  const [[first, start]] = useState(() => [location.hash, parseRoute(location.hash)] as const)
  const [route, setRoute] = useState<Route>(start)
  useEffect(() => followRoute(first, setRoute), [first])
  useEffect(() => { document.addEventListener('click', linkAgain); return () => document.removeEventListener('click', linkAgain) }, [])
  return route
}

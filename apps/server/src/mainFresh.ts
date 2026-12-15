// 주 대화 새로 시작 (12/15 사용자 「중앙 대화와 동일하게」): 넘길 요약 초안.
// 중앙(centralFresh.ts)처럼 에이전트에게 묻지 않고 앱이 가진 자료(이 프로젝트의 다른 대화 · 내 차례 · 주 대화의 마지막 글)로 모은다. 사용자가 창에서 고친다
import { LIVE, type Stored } from './agentChatsBase.js'
import { compactions } from './centralFresh.js'
import { t } from './i18n.js'

/** 마지막 글을 넘길 때의 길이 (넘으면 자르고 「…」) */
const LAST = 1500
const excerpt = (s: string): string => { const x = s.trim(); return x.length > LAST ? `${x.slice(0, LAST).trimEnd()}…` : x }
/** 목록마다 보일 줄 수: 넘치면 「외 n개」 (요약이 보내기 한도 20000자를 넘지 않게) */
const MAX_LIST = 25
const capped = (lines: string[]): string[] => lines.length > MAX_LIST ? [...lines.slice(0, MAX_LIST), t(`- 외 ${lines.length - MAX_LIST}개`, `- and ${lines.length - MAX_LIST} more`)] : lines

const stateName = (c: Stored): string => {
  const names: Record<string, string> = { running: t('작업 중', 'working'), waiting: t('사용자 대기', 'waiting for you'), queued: t('대기', 'queued'), idle: t('차례 끝남', 'turn ended'), stopped: t('멈춤', 'stopped'), error: t('오류', 'error') }
  return names[c.state] ?? c.state
}

/** 새 주 대화의 첫 말이 될 요약 초안 (c = 옛 주 대화, all = 모든 대화) */
export function mainDraft(c: Stored, all: readonly Stored[]): string {
  const others = all.filter((o) => o.rid === c.rid && o.id !== c.id && !o.archived && !o.machine)
  const mine = others.filter((o) => o.state === 'waiting')
  const busy = others.filter((o) => LIVE.has(o.state) && o.state !== 'waiting')
  const last = [...c.items].reverse().find((i) => i.kind === 'text' && !i.sub)
  const n = compactions(c.items).count
  const d = new Date(c.created), day = `${d.getMonth() + 1}/${d.getDate()}`
  const none = t('- 없음', '- none')
  return [
    t(`이전 주 대화(${day} 시작${n ? `, 요약 ${n}번` : ''})에서 이어 갑니다. 아래는 넘겨받을 것입니다.`,
      `Continuing from the previous main conversation (started ${day}${n ? `, summarized ${n} time${n > 1 ? 's' : ''}` : ''}). Below is what carries over.`),
    '', t('## 이 프로젝트의 다른 대화', '## Other conversations of this project'), ...(others.length ? capped(others.map((o) => `- 「${o.title}」 · ${stateName(o)}`)) : [none]),
    '', t('## 사용자가 답할 것', '## Waiting for the user'), ...(mine.length ? capped(mine.map((o) => `- 「${o.title}」`)) : [none]),
    '', t('## 하던 일', '## Work in progress'), ...(busy.length ? capped(busy.map((o) => `- 「${o.title}」 · ${stateName(o)}`)) : [none]),
    // 마지막 글은 줄바꿈을 살린다: 한 줄로 줄이면 표 · 목록이 뭉개진다 (12/15 시안에서 찾음)
    ...(last?.kind === 'text' ? ['', t('## 주 대화의 마지막 글', '## The main conversation\'s last message'), excerpt(last.text)] : []),
  ].join('\n')
}

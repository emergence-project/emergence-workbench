import { useMemo, type ReactNode } from 'react'
import { GOAL_CONDITIONS, GOAL_ENDED, GOAL_WHY, goalConditions, goalParts, type SpecDoc } from '@rw/core'
import { t } from '../i18n'
import { ObsidianMarkdown, type RenderOptions } from '../ObsidianMarkdown'
import { TextButton } from '../parts/Button'
import { href } from '../router'
import { Sec } from './docParts'
import type { DocsModel, SpecRow } from './model'

export const GOAL_NAMES: Record<string, string> = {
  배경: t('배경', 'Background'), 이유: t('이유', 'Reason'), '고르지 않은 방향': t('고르지 않은 방향', 'Directions not taken'), '다시 볼 때': t('다시 볼 때', 'When to look again'),
  '바꾼 이유': t('바꾼 이유', 'Why it changed'), '배운 것': t('배운 것', 'What was learned'), '다시 하지 않을 것': t('다시 하지 않을 것', 'Not to be tried again'),
}

/** 짧은 줄과 목록으로만 적은 칸은 한 문단으로 잇는다. 표 · 번호 목록 · 인용 · 코드 · 딸린 줄 · 여러 문단이 있으면 적은 그대로 보인다 */
export const oneLine = (s: string) => (/^(?:\s+\S|\||>|#|```|~~~|\d+[.)]\s)|\n\s*\n/m.test(s) ? s : s.split('\n').map((l) => l.trim()).filter(Boolean).reduce((a, l) => { const item = /^[-*]\s+(.*)$/.exec(l); return !a ? item?.[1] ?? l : item ? `${a} · ${item[1]}` : `${a} ${l}` }, ''))

/** 조건마다 채우는 명세. 앱이 믿지 않는 초안(남이 연 PR)은 세지 않고, 한 명세의 초안이 여럿이면 하나만 보인다 */
export const fillers = (specs: readonly SpecRow[], id: string): SpecRow[] =>
  specs.filter((s) => s.trusted && (s.spec?.meets ?? []).includes(id)).filter((s, i, all) => all.findIndex((x) => x.path === s.path) === i)

/** 이 틀로 보일 목표인가: 배경이나 조건을 적었거나, 끝내며 이유를 남겼거나, 채워야 승인할 수 있는 목표. 나머지 옛 목표는 글 그대로 보인다 */
export const hasGoalParts = (spec: SpecDoc, body: string): boolean => {
  const { parts } = goalParts(body)
  return spec.gaps.length > 0 || ['배경', '고르지 않은 방향', GOAL_CONDITIONS, ...GOAL_ENDED].some((n) => n in parts)
}

/** 목표 한 장 (명세 143): 왜 정했는지와, 무엇이 되면 이룬 것인지와 그것을 채우는 명세. 끝난 목표는 왜 바꿨는지를 먼저 보인다 */
export function GoalParts({ model, row, spec, body, opts, act }: { model: DocsModel; row: SpecRow; spec: SpecDoc; body: string; opts: RenderOptions; /** 조건 옆의 단추 (묶어서 승인하기) */ act?: ReactNode }) {
  const { parts, before, after } = useMemo(() => goalParts(body), [body]), { list: conditions, rest: loose } = useMemo(() => goalConditions(parts[GOAL_CONDITIONS]), [parts])
  const specs = model.specsOf(row), ended = GOAL_ENDED.filter((n) => parts[n])
  const line = (name: string) => {
    const text = oneLine(parts[name] ?? ''), empty = spec.gaps.includes(name)
    return (text || empty) && <li key={name} className="info-row" data-ui={name}><div className="now-text"><span className="ad-line-title">{GOAL_NAMES[name]}</span>
      {empty && <span className="ad-line-sub ad-turn">{t('비어 있음 · 적은 뒤에 승인할 수 있습니다', 'Empty. You can approve it once this is written')}</span>}
      {text && <div className="ad-line-sub"><ObsidianMarkdown text={text} options={opts} /></div>}</div></li>
  }
  const list = (lines: ReactNode, words = false) => <ul className={`info-list ag-plain ad-lines${words ? ' ad-words' : ''}`}>{lines}</ul>
  const why = GOAL_WHY.some((n) => parts[n] || spec.gaps.includes(n))
  // 끝났다는 줄은 글의 맨 끝에 적혀 있다. 끝난 목표를 지금의 목표로 읽지 않게 맨 위로 올린다
  const end = ended.length > 0 ? /^끝:[ \t]*(.+)$/m.exec(after) : null, rest = end ? after.replace(end[0], '').trim() : after
  return <div className="ad-goal">
    {end && <ObsidianMarkdown text={`${t('이 목표는 끝났습니다', 'This goal has ended')}: ${end[1]}`} options={opts} />}
    {before && <ObsidianMarkdown text={before} options={opts} />}
    {ended.length > 0 && <Sec name={spec.end?.word === '그만둠' ? t('왜 그만뒀나', 'Why it was stopped') : spec.end?.word === '이룸' ? t('돌아보기', 'Looking back') : t('왜 바꿨나', 'Why it changed')} ui="왜 바꿨나">{list(ended.map(line), true)}</Sec>}
    {why && <Sec name={ended.length ? t('처음의 배경과 이유', 'The first background and reason') : t('배경과 이유', 'Background and reason')} ui="배경과 이유">{list(GOAL_WHY.map(line), true)}</Sec>}
    {(conditions.length > 0 || loose) && <Sec name={t('이룬 것으로 볼 조건', 'Reached when')} {...(conditions.length > 0 && { n: conditions.length })} act={conditions.length > 0 && act} ui={GOAL_CONDITIONS}>
      {conditions.length > 0 && list(conditions.map((c, i) => {
        const by = fillers(specs, c.id)
        return <li key={i} className="info-row" data-ui="목표의 조건"><div className="now-text"><div className="ad-line-title"><ObsidianMarkdown text={`${c.id} ${c.text}`} options={opts} /></div>
          <span className="ad-line-sub">{by.length ? <>{t('채우는 명세', 'Specs that fill it')}: {by.map((s, k) => <span key={s.key}>{k > 0 && ' · '}<TextButton inherit href={href(s.to)}>{s.title}</TextButton></span>)}</> : <span className="ad-turn" data-ui="채우는 명세 없음">{t('채우는 명세 없음', 'No spec fills it')}</span>}
            {c.how && <> · {t('확인하는 방법', 'How to check')}: {c.how}</>}</span></div></li>
      }))}
      {/* 조건으로 읽지 못한 줄도 보인다: 보지 못한 것을 승인하지 않게 */ loose && <ObsidianMarkdown text={loose} options={opts} />}</Sec>}
    {rest && <ObsidianMarkdown text={rest} options={opts} />}
  </div>
}

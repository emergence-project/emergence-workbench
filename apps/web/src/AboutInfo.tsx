import type { ReactNode } from 'react'
import type { AboutPart, AboutSection } from './aboutContent'
import { sectionAnchor } from './about/places'
import { checkRecord, checkState, lastPr, prsSince, useAboutChecks } from './aboutChecks'
import type { AboutCheck } from './api'
import { portUrl } from './about/code'
import { BasicInfo, InfoFacts } from './DocInfo'
import { InfoSection } from './RightSidebar'
import { t } from './i18n'
import { href } from './router'
import { Empty } from './parts/Empty'
import { TextButton } from './parts/Button'

/**
 * 소개 정보 칸 (11/30 사용자 결정 「화면 결정 모음」 8a · 8d–8f, 문서 정보 칸 한 양식의 첫 화면).
 * 맨 위는 모든 문서가 같이 쓰는 「기본정보」(DocInfo.tsx): 종류 · 상태(확인 상태와 이력으로 가는 길) · 파일 · 고친 때(마지막 업데이트와 날짜).
 * 이름은 본문에 절 제목이 크게 있어 숨기고, 요약(summary)은 본문 맨 위에 그대로 있어 숨긴다.
 * 그 아래 소개만의 절 「구현」: 구현 파일(목록이라 접힘) · MCP · 이식 안내서. 예전 본문 절 아래의 접힌 「구현」 줄과 이식 안내서 줄을 옮겼다(본문에서 뺌).
 * 빈 칸은 숨긴다: 설치판은 확인 기록(피드백 폴더)과 업데이트 날짜(앱 저장소)가 없어 그 값이 빠진다.
 */
export function AboutInfo({ part, at, onHistory, lock }: { part: AboutPart; at: number; onHistory(): void; /** 앱 문서의 「잠금」 스위치 (고칠 수 있는 앱만) */ lock?: ReactNode }) {
  const checks = useAboutChecks()
  const sec = at >= 0 ? part.sections?.[at] : undefined
  if (!sec) {
    return (
      <div className="note-info about-info" data-ui="소개 정보">
        <Empty className="rs-empty">{t('이 쪽은 절로 나뉘지 않아 절마다의 정보가 없습니다', 'This page is not split into sections, so there is no section info')}</Empty>
      </div>
    )
  }
  const rec = checkRecord(checks.sections, part, sec, sectionAnchor(sec, at))
  const review = checks.enabled ? reviewOf(sec, rec, checks.exists) : undefined
  const pr = lastPr(sec)
  const date = shortDate(checks.prDates[pr])
  return (
    <div className="note-info about-info" data-ui="소개 정보">
      <BasicInfo
        kind={sec.kind && KIND[sec.kind]()}
        state={review && (
          <span className="about-info-review">
            {review.state === 'unchecked' && <span className="turn-dot pale" aria-hidden />}
            <span>{review.text}</span>
            {/* 확인 상태에서 이력으로: 확인 전이면 그 절의 가장 최근 확인 전 줄을 고른다 (「확인 전 ›」과 같은 길) */}
            {pr > 0 && <TextButton type="button" data-ui="이력 열기" onClick={onHistory}>{t('버전 기록 ›', 'Version history ›')}</TextButton>}
          </span>
        )}
        file={sec.file && <code title={`${sec.file.startsWith('principles/') ? 'apps/web/src/about' : 'docs/about'}/${sec.file}.md`}>about/{sec.file}.md</code>}
        changed={pr > 0 && (
          <>
            <TextButton href={href({ page: 'settings', part: 'update', pr })} title={t('이 업데이트를 설정 › 업데이트 이력에서 봅니다', 'See this update in Settings › Update history')}>#{pr}</TextButton>
            {date && ` · ${date}`}
          </>
        )}
      />
      {/* 새 양식 절의 의도가 초안인지 (12/7 사용자 결정: 사이드바와 본문 「의도」 제목 옆) */}
      {sec.card?.intentDraft !== undefined && (
        <InfoFacts label={t('새 양식', 'New format')} ui="새 양식 정보" rows={[
          ['의도', t('의도', 'Intent'), sec.card.intentDraft ? t('초안 · 사용자가 승인하기 전', 'Draft · not yet approved by the user') : t('사용자가 승인함', 'Approved by the user')],
        ]} />
      )}
      <InfoFacts label={t('앱 문서', 'App docs')} ui="소개 글의 잠금" rows={[['잠금', t('잠금', 'Lock'), lock]]} />
      {(sec.code?.length || sec.mcp?.length || sec.port) && (
        <InfoSection label={t('구현', 'Implementation')} count={sec.code?.length} ui="구현">
          {sec.code && sec.code.length > 0 && <ul className="rs-list">{sec.code.map((f) => <li key={f}><code>{f}</code></li>)}</ul>}
          {sec.mcp && sec.mcp.length > 0 && <p className="about-info-line" data-ui="MCP">MCP {sec.mcp.map((m, n) => <span key={m}>{n > 0 && ' · '}<code>{m}</code></span>)}</p>}
          {/* 이 기능을 다른 앱에 옮기는 이식 안내서 (11/19). 11/30부터 본문 대신 여기에 */}
          {sec.port && <p className="about-info-line" data-ui="이식 안내서">{t('다른 앱에 옮기기: ', 'Port to another app: ')}<TextButton href={portUrl(sec.port)} target="_blank" rel="noreferrer">{`docs/ports/${sec.port}.md`}</TextButton></p>}
        </InfoSection>
      )}
    </div>
  )
}

/** 절 종류 (about-md.ts의 kind) */
const KIND: Record<NonNullable<AboutSection['kind']>, () => string> = {
  feature: () => t('기능', 'Feature'),
  norm: () => t('규범', 'Norm'),
  reference: () => t('참조', 'Reference'),
}

/** 확인 상태 한 줄. 확인 기록 파일이 없거나 확인할 업데이트가 없는 절은 적지 않는다 (확인하지 않은 것을 확인함으로 보이지 않게) */
function reviewOf(sec: AboutSection, rec: AboutCheck | undefined, exists: boolean): { state: 'checked' | 'unchecked' | 'pending'; text: string } | undefined {
  const state = checkState(sec, rec, exists)
  if (state === 'pending') return { state, text: t('반영 대기', 'Waiting to apply') }
  if (!exists || !sec.prs?.length) return undefined
  if (state === 'unchecked') {
    const n = prsSince(sec, rec).length
    return { state, text: t(`확인 전 · 업데이트 ${n}`, `Not reviewed · ${n} update${n === 1 ? '' : 's'}`) }
  }
  const last = [rec?.at, ...Object.values(rec?.ok ?? {})].filter((d): d is string => !!d).sort().at(-1)
  return { state, text: last ? t(`확인함 ${shortDate(last)}`, `Reviewed ${shortDate(last)}`) : t('확인함', 'Reviewed') }
}

const shortDate = (d?: string) => { const m = d && /^\d{4}-(\d{2})-(\d{2})/.exec(d); return m ? `${Number(m[1])}/${Number(m[2])}` : '' }

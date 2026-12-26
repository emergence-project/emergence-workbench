import { Icon } from './icons'
import { go, type Route } from './router'
import { t } from './i18n'
import { NoticeBell } from './NoticeBell'
import { useRightHidden } from './noteScreen'
import { ServerLink } from './ServerLink'
import { IconButton } from './parts/Button'
import { cx } from './parts/cx'
import { PAGE_TOOLS } from './parts/pageTools'

/** 위치 표시의 한 칸: 누르면 그 화면으로 (to가 없으면 글자만) */
export interface Crumb { label: string; to?: Route; title?: string }

/**
 * 상단바 (10/5 시안 "상단바", 앱 것만): 홈 · 왼쪽 사이드바 여닫기 · 뒤로 · 앞으로 · 위치 … (서버 연결 표시) · 검색 · 알림 · 피드백 | 오른쪽 사이드바 여닫기 (11/28: 홈을 레일에서 옮기고 두 패널은 탭 바 오른쪽 끝으로).
 * 오른쪽 사이드바의 칸(에이전트 대화 · 정보 · 기록)은 상단바가 아니라 오른쪽 레일로 고른다 (11/28, RightRail.tsx).
 * 위치는 "프로젝트 › 주제"까지(노트 이름은 탭 · 나무 · 제목이 보인다), 이름마다 그 화면으로 간다.
 * 아이콘만 두고 가리키면 이름과 키가 뜬다(data-tip). 켜진 것은 회색 바탕(.on).
 * 테마는 설정으로, 빠른 메모는 오른쪽 사이드바 메모와 M 키로, 두 칸 맞바꾸기는 칸 머리를 끌어서 한다.
 */
export function TopBar({ crumbs, heading, home, leftToggle, sideOpen, onSide, rightToggle, rightOpen, onRight, search, onSearch, feedback, onFeedback }: {
  crumbs: Crumb[]
  /** 화면에 h1이 없으면 마지막 위치를 제목으로 알린다 (에이전트·화면 읽기 프로그램용) */
  heading: boolean
  /** 홈 화면에 있는가 (홈 단추에 불) */
  home: boolean
  leftToggle: boolean; sideOpen: boolean; onSide(): void
  /** 오른쪽 사이드바가 있는 화면이면 여닫기 버튼을 보인다 */
  rightToggle: boolean; rightOpen: boolean; onRight(): void
  search: boolean; onSearch(): void
  feedback: boolean; onFeedback(): void
}) {
  const rightHidden = useRightHidden()
  return (
    <header className="titlebar topbar bar3" data-ui="제목줄">
      <div className="tb-left">
        {/* 홈은 창 전체의 것이라 상단바 맨 왼쪽에 (11/28 사용자 결정, 왼쪽 레일에서 옮김) */}
        <IconButton on={home} className="tip-start" aria-current={home ? 'page' : undefined} data-ui="홈" data-tip={t('홈 — 모든 프로젝트', 'Home: all projects')} aria-label={t('홈', 'Home')} onClick={() => go({ page: 'home' })}>{Icon.home}</IconButton>
        {/* 왼쪽 사이드바를 여닫는 버튼은 사이드바가 있는 왼쪽 끝에 (10/3 피드백, 10/5 시안 "여닫는 버튼은 그 칸 쪽에") */}
        {leftToggle && <IconButton on={sideOpen} data-ui="사이드바 켜고 끄기" data-tip={t('왼쪽 사이드바 (⌘\\)', 'Left sidebar (⌘\\)')} aria-label={t('왼쪽 사이드바 켜고 끄기', 'Toggle left sidebar')} aria-pressed={sideOpen} onClick={onSide}>{Icon.panelLeft}</IconButton>}
        <IconButton data-ui="뒤로" data-tip={t('뒤로', 'Back')} aria-label={t('뒤로', 'Back')} onClick={() => history.back()}>{Icon.back}</IconButton>
        <IconButton data-ui="앞으로" data-tip={t('앞으로', 'Forward')} aria-label={t('앞으로', 'Forward')} onClick={() => history.forward()}>{Icon.forward}</IconButton>
      </div>
      <nav className="tb-where" data-ui="위치 표시" aria-label={t('위치', 'Location')} title={crumbs.map((c) => c.label).join(' › ')}>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1
          const label = c.to
            ? <button className={`tb-crumb${i === 0 ? ' tb-proj' : ''}`} data-ui={i === 0 ? '프로젝트 이름' : '위치 칸'} title={c.title} onClick={() => go(c.to!)}>{c.label}</button>
            : <span className="tb-crumb plain">{c.label}</span>
          return <span key={i} className="tb-c" {...(last && heading && { role: 'heading', 'aria-level': 1 })}>{label}{!last && <span className="tb-sepch" aria-hidden> › </span>}</span>
        })}
      </nav>
      <div className="tb-right">
        {/* 서버 연결 표시 (11/30 저장 · 서버 1단계): 서버가 다른 컴퓨터일 때만, 오른쪽 묶음 맨 앞 */}
        <ServerLink />
        {/* 지금 화면의 도구 자리 (12/26): 위젯 격자가 있는 화면이 「배치 고치기」를 여기에 그린다 (parts/WidgetGrid.tsx). 맨 앞이라 다른 단추의 자리가 밀리지 않는다 */}
        <span className="tb-page" id={PAGE_TOOLS} />
        {/* 전역 검색은 제목줄에 (10/4 19:33 피드백). 오른쪽 묶음의 맨 왼쪽 (11/28) */}
        <IconButton on={search} data-ui="검색 버튼" data-tip={t('검색 (/)', 'Search (/)')} aria-label={t('검색 — 모든 프로젝트와 라이브러리', 'Search all projects and the library')} aria-pressed={search} onClick={onSearch}>{Icon.search}</IconButton>
        <NoticeBell />
        {/* 에이전트 대화는 프로젝트에서는 오른쪽 사이드바의 에이전트 탭, 그 밖에서는 레일 › 에이전트 (10/22 안 A: 상단바 반짝이를 뺌) */}
        {/* 10/5 10:57 "팝업 창에서 코멘트를 달 수 없다": 창이 열려 있어도 이 버튼은 그 위에서 눌리고(fb-toggle),
            누를 때 창이나 펼친 상자가 "바깥을 눌렀다"며 닫히지 않게 mousedown을 여기서 멈춘다. 켜면 창 안의 부위에도 피드백을 남긴다.
            기호는 위치 핀 + 글줄 (말풍선은 코멘트만, 10/5 시안 "기호") */}
        <IconButton on={feedback} className={cx('fb-toggle', !rightToggle && 'tip-end')} data-feedback-ui data-tip={t('피드백', 'Feedback')} aria-label={t('피드백 모드 — 화면 부위를 눌러 피드백 남기기', 'Feedback mode: click a part of the screen to leave feedback')} aria-pressed={feedback} onMouseDown={(e) => e.stopPropagation()} onClick={onFeedback}>{Icon.feedback}</IconButton>
        {rightToggle && <>
          <span className="tb-sep" />
          {/* 열려 있어도 보일 칸이 없으면(논문 목록에서 고른 것이 없을 때, noteScreen.ts) 꺼진 모양이고, 누르면 그 화면에 있는 칸(에이전트 대화)을 연다 */}
          <IconButton on={rightOpen && !rightHidden} className="tip-end" data-ui="맥락 칸 켜고 끄기" data-tip={t('오른쪽 사이드바 (⌥⌘\\)', 'Right sidebar (⌥⌘\\)')} aria-label={t('오른쪽 사이드바 켜고 끄기', 'Toggle right sidebar')} aria-pressed={rightOpen && !rightHidden} onClick={onRight}>{Icon.panelRight}</IconButton>
        </>}
      </div>
    </header>
  )
}

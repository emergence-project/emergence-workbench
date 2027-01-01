// 병합 편집기 머리줄의 「언제 · 누가」: 이름 옆의 짧은 글을 누르면 두 글의 나머지 정보가 나란히 열린다 (2027-01-01 사용자 결정)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { syncedAt } from './format'
import { t } from './i18n'
import type { MergeAbout, MergeFile } from './mergeFile'
import { Popover } from './parts/Popover'

const when = (ms: number) => { const s = syncedAt(ms); return s.includes('/') ? s : t(`오늘 ${s}`, `today ${s}`) }

/** 파일이나 저장본이 바뀔 때(key) 다시 읽는다. 읽지 못하면 비운다: 비교와 저장에는 쓰지 않는다 */
export function useMergeAbout(file: MergeFile, key: unknown): MergeAbout {
  const [about, setAbout] = useState<MergeAbout>({})
  useEffect(() => {
    let live = true
    setAbout({})
    void file.about?.().then((a) => { if (live) setAbout(a) }, () => {})
    return () => { live = false }
  }, [file.key, key]) // eslint-disable-line react-hooks/exhaustive-deps -- 파일과 저장본이 바뀔 때만
  return about
}

export function AboutButton({ about: { saved, mine }, side, path }: { about: MergeAbout; side: 'now' | 'mine'; path: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLButtonElement>(null)
  const text = side === 'now' ? saved && [when(saved.at), saved.by].filter(Boolean).join(' · ')
    : mine && `${t(`${when(mine.at)}까지 적음`, `Written until ${when(mine.at)}`)} · ${t('저장 안 함', 'not saved')}`
  if (!text) return null
  const git = saved?.git
  const rows: [name: string, now: ReactNode, mine: ReactNode][] = [
    [t('고친 때', 'Changed'), saved && when(saved.at), mine && when(mine.at)],
    [t('고친 이', 'By'), saved?.by ?? (git && t('커밋 전이라 모름', 'Unknown until committed')), t('나', 'Me')],
    [t('위치', 'Kept in'), t('파일에 저장됨', 'Saved in the file'), t('이 브라우저에만', 'This browser only')],
    ...(mine?.since === undefined ? [] : [[t('적기 시작', 'Started'), '', when(mine.since)] satisfies [string, string, string]]),
    ...(git ? [[t('커밋', 'Commit'), git.last.uncommitted ? t('아직 안 함', 'Not yet') : git.short, t('없음', 'None')] satisfies [string, string, string]] : []),
  ]
  return <>
    <button ref={box} type="button" className="mg-about-btn" data-ui="병합 글 정보" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>{text}</button>
    {open && <Popover anchor={box} align="start" onClose={() => setOpen(false)} className="mg-about" role="dialog" aria-label={t('두 글의 정보', 'About the two texts')} data-ui="병합 글 정보 창">
      <table><thead><tr><td /><th scope="col">{t('저장본', 'Saved version')}</th><th scope="col">{t('내 초안', 'My draft')}</th></tr></thead>
        <tbody>{rows.map(([name, a, b]) => <tr key={name}><th scope="row">{name}</th><td>{a}</td><td>{b}</td></tr>)}</tbody>
        <tbody><tr><th scope="row">{t('파일', 'File')}</th><td colSpan={2}>{path}</td></tr>
          {git?.branch && <tr><th scope="row">{t('브랜치', 'Branch')}</th><td colSpan={2}>{git.branch} {t('(둘 다 같음)', '(same for both)')}</td></tr>}</tbody></table>
    </Popover>}
  </>
}

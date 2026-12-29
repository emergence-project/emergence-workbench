import { useQuery } from '@tanstack/react-query'
import { PathMenu } from './parts/PathMenu'
import { useEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from 'react'
import { api, type ProjectInfo, type RepoTree } from './api'
import { FileIcon, FolderIcon } from './fileIcons'
import { Icon } from './icons'
import { openAppLabel, plural, t } from './i18n'
import { useProjectInfo } from './projectQueries'
import { qk } from './queries'
import { type Route } from './router'
import { store, strings } from './store'
import { Empty } from './parts/Empty'
import { IconButton } from './parts/Button'

/**
 * 저장소의 파일 나무 (왼쪽 사이드바 머리줄 ⋯ › 「파일」, 10/28 시안 6절 · 11/30 ⋯ 안으로). 나무는 이 한 곳에만 두고, 누르면 저장소 쪽이 그 파일을 탭으로 연다.
 * 폴더 옆 회색 말은 앱에서 그것이 무엇인지(주제 · 노트 · 흐름 · 기록 · 규칙 · 참고문헌 …), 주황 점은 커밋 안 한 변경.
 * 지금 연 파일(저장소 쪽의 탭, 또는 지금 연 노트 · 파일 탭)이 골라져 있고 그 위 폴더는 펼쳐진다. 펼친 폴더는 프로젝트마다 기억한다.
 */

export interface Dir { name: string; path: string; dirs: Map<string, Dir>; files: { name: string; path: string; size: number }[] }
interface Meaning { label: string; to?: Route }

function buildTree(files: RepoTree['files']): Dir {
  const root: Dir = { name: '', path: '', dirs: new Map(), files: [] }
  for (const f of files) {
    const parts = f.path.split('/')
    let d = root
    for (const p of parts.slice(0, -1)) {
      let next = d.dirs.get(p)
      if (!next) { next = { name: p, path: d.path ? `${d.path}/${p}` : p, dirs: new Map(), files: [] }; d.dirs.set(p, next) }
      d = next
    }
    d.files.push({ name: parts[parts.length - 1]!, path: f.path, size: f.size })
  }
  return root
}

/** 앱에서 이 경로가 무엇인지 (모르는 것은 null). 폴더는 바로 아래 개수를 붙인다 */
export function meaningOf(rid: string, path: string, dir: Dir | null, sources: ProjectInfo['sources'] | undefined): Meaning | null {
  const n = (k: number) => (k ? ` ${k}` : '')
  const kids = dir ? dir.files.length : 0
  const subdirs = dir ? dir.dirs.size : 0
  const seg = path.split('/')
  if (seg[0] === 'workbench') {
    const [, a, b, c] = seg
    if (seg.length === 1) return { label: t('앱 기록', 'App records') }
    if (a === 'research.yaml') return { label: t('프로젝트 정보', 'Project info'), to: { page: 'info', rid } }
    if (a === 'topics' && seg.length === 2) return { label: t(`주제${n(subdirs)}`, `Topics${n(subdirs)}`) }
    if (a === 'topics' && b && seg.length === 3 && dir) return { label: t('주제', 'Topic'), to: { page: 'topic', rid, tid: b } }
    if (a === 'topics' && c && seg.length === 4 && dir) return { label: t('노트', 'Note') }
    if (a === 'notes' && seg.length === 2) return { label: t(`노트${n(subdirs)}`, `Notes${n(subdirs)}`) }
    if (a === 'notes' && b && seg.length === 3 && dir) return { label: t('노트', 'Note') }
    if (seg.length === 2 && dir) {
      if (a === 'problems') return { label: t(`흐름${n(kids)}`, `Flows${n(kids)}`), to: { page: 'problems', rid } }
      if (a === 'comments') return { label: t(`기록${n(kids)}`, `Records${n(kids)}`), to: { page: 'records', rid } }
      if (a === 'tasks') return { label: t(`작업${n(kids)}`, `Tasks${n(kids)}`), to: { page: 'tasks', rid } }
      if (a === 'log') return { label: t(`일지${n(kids)}`, `Journal${n(kids)}`) }
      if (a === 'decisions') return { label: t(`결정${n(kids)}`, `Decisions${n(kids)}`), to: { page: 'agents', rid } }
      if (a === 'rules') return { label: t('규칙', 'Rules'), to: { page: 'agents', rid } }
      if (a === 'operations') return { label: t('운영 문서', 'Operating documents'), to: { page: 'agents', rid } }
      if (a === 'figures') return { label: t('그림', 'Figures') }
    }
  }
  if (path === 'AGENTS.md' || path === 'CLAUDE.md') return { label: t('규칙', 'Rules'), to: { page: 'agents', rid } }
  if (sources) {
    const hit = (xs: string[]) => xs.some((x) => x.replace(/\/$/, '') === path)
    if (hit(sources.canon.map((c) => c.path))) return { label: t('정본 문서', 'Canonical document') }
    if (hit(sources.bib)) return { label: t('참고문헌', 'References') }
    if (hit(sources.materials)) return { label: t('자료', 'Materials') }
    if (hit(sources.reviews)) return { label: t('검토 문서', 'Review documents') }
    if (sources.tasks && hit([sources.tasks])) return { label: t('작업 목록', 'Task list') }
  }
  return null
}

/** 이름으로 찾기: 파일 이름이 맞는 것이 먼저, 폴더만 맞는 것이 뒤. 같으면 저장소의 차례대로 */
export function findFiles<T extends { path: string }>(files: T[], query: string, limit = 300): T[] {
  const q = query.trim().toLowerCase()
  const hit = files.filter((f) => f.path.toLowerCase().includes(q))
  const named = (f: T) => f.path.slice(f.path.lastIndexOf('/') + 1).toLowerCase().includes(q)
  return [...hit.filter(named), ...hit.filter((f) => !named(f))].slice(0, limit)
}

const OPEN_KEY = (rid: string) => `rw-repo-open-${rid}`

export function FileTree({ rid, current, onOpen }: { rid: string; current: string | null; onOpen(path: string): void }) {
  const tree = useQuery({ queryKey: qk.repoTree(rid), queryFn: () => api.research(rid).repoTree() })
  const sources = useProjectInfo(rid).data?.sources
  const data = tree.data
  // 바뀐 파일과 그 위 폴더 모두에 점
  const changed = useMemo(() => {
    const s = new Set<string>()
    for (const p of data?.changed ?? []) { const seg = p.split('/'); for (let i = 1; i <= seg.length; i++) s.add(seg.slice(0, i).join('/')) }
    return s
  }, [data])
  // 파일 줄의 ⋯ · 오른쪽 클릭 메뉴: 경로 복사 · 맥 앱으로 열기 (10/29 08:08)
  const repoRoot = useQuery({ queryKey: qk.summary(rid), queryFn: () => api.research(rid).summary() }).data?.root
  return <FileTreeView openKey={OPEN_KEY(rid)} openAtFirst={PROJECT_OPEN} files={data?.files} error={tree.error} current={current} onOpen={onOpen}
    mean={(path, dir) => meaningOf(rid, path, dir, sources)?.label} changed={changed}
    menu={(path, p) => <PathMenu {...p} path={path} fullPath={repoRoot && `${repoRoot.replace(/\/$/, '')}/${path}`} onOpenApp={() => api.research(rid).openRepoFile(path)} />}
    foot={data && (data.source === 'git'
      ? t(`git이 추적하는 파일과 새 파일 ${data.files.length}개`, `${plural(data.files.length, 'file')} tracked by git or new`)
      : t(`폴더의 파일 ${data.files.length}개`, `${plural(data.files.length, 'file')} in the folder`)) + (data.truncated ? t(' (앞부분만)', ' (first part only)') : '')} />
}
const PROJECT_OPEN = ['workbench']
const NONE: ReadonlySet<string> = new Set()

/** 파일 나무의 모양과 움직임. 무엇을 보일지(프로젝트의 저장소 · 앱의 저장소)는 쓰는 쪽이 준다 */
export function FileTreeView({ files, error, current, onOpen, openKey, openAtFirst, mean, mark, changed = NONE, menu, foot, changedTip }: {
  /** 아직 읽는 중이면 undefined */
  files: RepoTree['files'] | undefined
  error?: Error | null
  current: string | null
  onOpen(path: string): void
  /** 펼친 폴더를 기억하는 열쇠와, 처음에 펼칠 폴더 */
  openKey: string
  openAtFirst: readonly string[]
  /** 줄 끝의 회색 말. 폴더면 dir을 준다 */
  mean?(path: string, dir: Dir | null): string | undefined
  /** 줄 끝의 표시 (앱 문서의 자물쇠) */
  mark?(path: string, dir: boolean): ReactNode
  changed?: ReadonlySet<string>
  /** 그 점의 뜻. 없으면 「커밋 안 한 변경」 */
  changedTip?: string
  menu(path: string, p: Pick<ComponentProps<typeof PathMenu>, 'anchor' | 'align' | 'onClose' | 'onSaid'>): ReactNode
  foot?: ReactNode
}) {
  const [open, setOpen] = useState<Set<string>>(() => new Set(store.get<string[]>(openKey, [...openAtFirst], strings)))
  const [query, setQuery] = useState('')
  useEffect(() => store.set(openKey, [...open]), [openKey, open])
  // 지금 연 파일의 위 폴더를 펼친다
  useEffect(() => {
    if (!current) return
    const seg = current.split('/').slice(0, -1)
    const ups = seg.map((_, i) => seg.slice(0, i + 1).join('/'))
    setOpen((s) => (ups.every((p) => s.has(p)) ? s : new Set([...s, ...ups])))
  }, [current])
  useEffect(() => {
    document.querySelector<HTMLElement>('.fv-tree .fv-row.on')?.scrollIntoView({ block: 'nearest' })
  }, [current, files])

  const root = useMemo(() => (files ? buildTree(files) : null), [files])
  const found = query.trim() && files ? findFiles(files, query) : null
  const toggle = (p: string) => setOpen((s) => { const n = new Set(s); if (n.has(p)) n.delete(p); else n.add(p); return n })
  const [menuAt, setMenu] = useState<{ path: string; x: number; y: number } | null>(null)
  const [note, setNote] = useState<{ path: string; text: string } | null>(null)
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(null), 1800); return () => clearTimeout(id) }, [note])
  const openMenu = (path: string, x: number, y: number) => setMenu({ path, x, y })

  const fileRow = (f: { name: string; path: string }, depth: number, showPath = false) => {
    const m = mean?.(f.path, null)
    const said = note?.path === f.path ? note.text : null
    return (
      <div key={f.path} className={`fv-line${menuAt?.path === f.path ? ' menu-on' : ''}`} onContextMenu={(e) => { e.preventDefault(); openMenu(f.path, e.clientX, e.clientY) }}>
        <button className={`fv-row file${current === f.path ? ' on' : ''}`} style={{ '--fv-depth': depth } as CSSProperties} title={f.path}
          aria-current={current === f.path ? 'true' : undefined} onClick={() => onOpen(f.path)}>
          <FileIcon name={f.name} />
          <span className="fv-name">{f.name}</span>
          {/* 찾은 줄은 이름 뒤에 폴더를 보인다. 좁으면 앞쪽(먼 폴더)이 잘린다 */}
          {showPath && f.path !== f.name && <span className="fv-folder"><bdi>{f.path.slice(0, -f.name.length - 1)}</bdi></span>}
          {changed.has(f.path) && <span className="fv-mod" role="img" aria-label={changedTip ?? t('커밋 안 한 변경', 'Uncommitted change')} title={changedTip} />}
          {said ? <span className="fv-mean">{said}</span> : m && !showPath && <span className="fv-mean">{m}</span>}
          {!said && mark?.(f.path, false)}
        </button>
        <IconButton sm className="fv-more" data-ui="파일 줄 메뉴" aria-label={t('더 보기', 'More')} aria-haspopup="menu" title={`${t('경로 복사', 'Copy path')} · ${openAppLabel()}`}
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); openMenu(f.path, r.right - 180, r.bottom + 2) }}>{Icon.more}</IconButton>
      </div>
    )
  }
  const dirRows = (d: Dir, depth: number): ReactNode[] => {
    const dirs = [...d.dirs.values()].sort((a, b) => a.name.localeCompare(b.name))
    const inside = [...d.files].sort((a, b) => a.name.localeCompare(b.name))
    return [
      ...dirs.flatMap((x) => {
        const opened = open.has(x.path)
        const m = mean?.(x.path, x)
        return [
          <button key={x.path} className={`fv-row dir${opened ? ' open' : ''}`} style={{ '--fv-depth': depth } as CSSProperties} aria-expanded={opened} title={x.path} onClick={() => toggle(x.path)}>
            <span className="fv-chev" aria-hidden>›</span><FolderIcon open={opened} /><span className="fv-name">{x.name}</span>
            {changed.has(x.path) && <span className="fv-mod" role="img" aria-label={changedTip ?? t('커밋 안 한 변경이 있음', 'Has uncommitted changes')} title={changedTip} />}
            {m && <span className="fv-mean">{m}</span>}
            {mark?.(x.path, true)}
          </button>,
          ...(opened ? dirRows(x, depth + 1) : []),
        ]
      }),
      ...inside.map((f) => fileRow(f, depth)),
    ]
  }

  return (
    <div className="fv-side" data-ui="파일 나무">
      <input className="fv-find" type="search" data-ui="파일 찾기" value={query} placeholder={t('파일 이름 찾기', 'Find a file name')} aria-label={t('파일 이름 찾기', 'Find a file name')} onChange={(e) => setQuery(e.target.value)} />
      <nav className="fv-tree" aria-label={t('파일 나무', 'File tree')}>
        {error ? <Empty>{error.message}</Empty>
          : !root ? <p className="muted fv-pad">{t('읽는 중…', 'Reading…')}</p>
            : found ? (found.length ? found.map((f) => fileRow({ name: f.path.slice(f.path.lastIndexOf('/') + 1), path: f.path }, 0, true)) : <p className="muted fv-pad">{t('맞는 파일이 없습니다', 'No matching files')}</p>)
              : dirRows(root, 0)}
      </nav>
      {menuAt && menu(menuAt.path, { anchor: { left: menuAt.x, right: menuAt.x, top: menuAt.y, bottom: menuAt.y }, align: 'start', onClose: () => setMenu(null), onSaid: (text) => setNote({ path: menuAt.path, text }) })}
      {foot && <p className="fv-count muted">{foot}</p>}
    </div>
  )
}

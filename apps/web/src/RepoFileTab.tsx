import { useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { APP_OPENABLE, stripFrontMatter } from '@rw/core'
import { api, ConflictError } from './api'
import { ObsidianMarkdown } from './ObsidianMarkdown'
import { openedFrom, replaceRecordPath, repoImageUrl, useRepoFile } from './repoPaths'
import { monthDay } from './format'
import { flash } from './flash'
import { recordWrites } from './useRecordActions'
import { onWindows, openAppLabel, t } from './i18n'
import { CodeEdit, CodeView } from './CodeView'
import { Icon } from './icons'
import { qk } from './queries'
import { WebPage } from './WebPage'
import type { RepoFile } from './api'
import { Empty } from './parts/Empty'
import { Button, IconButton, TextButton } from './parts/Button'
import { PaneHead } from './parts/PageHead'

/** 저장하지 않은 글: 탭을 닫거나 다른 프로젝트에 다녀와도 남는다 (앱을 새로 고치면 사라진다). was · base = 연 때의 파일 글과 해시 */
interface Draft { text: string; was: string; base: string }
const drafts = new Map<string, Draft>()

/**
 * 저장소 파일 탭 (10/19 피드백 09:53, 시안 안 1): 기록 글 속 경로를 누르면 연다.
 * 서버가 해시를 준 글 파일(research.yaml과 workbench/ 밖의 글, repoEdit.ts)은 연필로 그 자리에서 고친다 (12/27 피드백 18:10). 나머지는 읽기만 한다.
 * 적힌 자리에 없으면 옮긴 곳을 열고 그 사실을 위에 알린다. 지운 파일은 지우기 전 마지막 판을 보인다(사용자 "옮긴 파일 · 삭제된 파일임을 알게").
 * 경로를 연 기록을 알면 "기록의 경로를 새 자리로 고치기"로 기록 글의 옛 경로를 새 경로로 바꾼다.
 */
export function RepoFileTab({ rid, path }: { rid: string; path: string }) {
  const client = useQueryClient()
  const { data, error, refetch } = useRepoFile(rid, path, true)
  const [fixed, setFixed] = useState(false)
  const key = `${rid}/${path}`
  const [draft, setDraftState] = useState(() => drafts.get(key) ?? null)
  /** 저장하지 못한 까닭. stale = 그새 파일이 바뀜 */
  const [failed, setFailed] = useState<{ why: string; stale?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const setDraft = (d: Draft | null) => { if (d) drafts.set(key, d); else drafts.delete(key); setDraftState(d) }
  const from = openedFrom(rid, path)
  const rapi = api.research(rid)
  // 이 파일은 바깥에서 바뀌어도 알림이 없을 수 있어, 고치기 전에 다시 읽는다
  const edit = async () => {
    setBusy(true)
    const { data: now, error: failedRead } = await refetch()
    setBusy(false)
    if (failedRead) { flash(failedRead.message); return }
    if (now?.text === undefined || now.hash === undefined) { flash(t('지금은 이 파일을 고칠 수 없습니다', 'This file cannot be edited now')); return }
    setDraft({ text: now.text, was: now.text, base: now.hash }); setFailed(null)
  }
  const save = async () => {
    if (!draft || !data || busy || failed?.stale || draft.text === draft.was) return
    setBusy(true)
    try {
      const saved = await rapi.saveRepoFile(data.path, draft.text, draft.base)
      client.setQueryData<RepoFile>(qk.repoFile(rid, path, true), (old) => (old ? { ...old, text: saved.text, hash: saved.hash } : saved))
      void client.invalidateQueries({ queryKey: qk.repoTree(rid), exact: true })
      void client.invalidateQueries({ queryKey: qk.status(rid) })
      setDraft(null); setFailed(null)
      flash(t('파일을 저장했습니다', 'Saved the file'))
    } catch (e) {
      setFailed(e instanceof ConflictError
        ? { stale: true, why: t('그새 파일이 바뀌어 저장하지 않았습니다. 다시 읽으면 여기 쓴 글은 사라지니, 필요하면 먼저 복사하세요.', 'Not saved: the file changed in the meantime. Reloading discards what you wrote here, so copy it first if you need it.') }
        : { why: e instanceof Error ? e.message : String(e) })
    } finally { setBusy(false) }
  }
  if (error && !draft) return <div className="ws-doc"><Empty center>{(error as Error).message}</Empty></div>
  if (!data) return <div className="ws-doc" />
  const when = data.at ? monthDay(data.at) : null
  const fixPath = async () => {
    if (!from) return
    try {
      const updated = await recordWrites(rid).updateLatest(from.target, from.id, (file) => {
        const record = file.comments.find((c) => c.id === from.id)
        const text = record ? replaceRecordPath(record.body, data.asked, data.path) : null
        return text === null ? null : { text }
      })
      if (!updated) { flash(t('기록 글에 이 경로가 없습니다', 'The record no longer has this path')); return }
      setFixed(true)
      flash(t('기록의 경로를 새 자리로 고쳤습니다', 'Updated the path in the record'))
    } catch (e) { flash((e as Error).message) }
  }
  return (
    <div className="ws-doc file-tab" data-ui="파일 보기">
      <PaneHead ui="머리줄">
        <span className="crumb" title={data.path}>{t('파일', 'File')} · <b>{data.path}</b></span>
        <span className="sp" />
        {draft ? <>
          <Button sm disabled={busy} onClick={() => { setDraft(null); setFailed(null) }}>{t('취소', 'Cancel')}</Button>
          <Button sm primary disabled={busy || !!failed?.stale || draft.text === draft.was} onClick={() => void save()}>{t('저장', 'Save')}</Button>
        </> : <>
          {(data.status === 'here' || data.status === 'moved') && APP_OPENABLE.test(data.path) &&
            <Button sm onClick={() => { rapi.openRepoFile(data.path).catch((e: Error) => flash(e.message)) }}>{openAppLabel()}</Button>}
          {data.hash !== undefined && <IconButton data-ui="파일 고치기" disabled={busy} title={t('수정 — 이 파일을 여기서 고칩니다', 'Edit this file here')} aria-label={t('수정', 'Edit')} onClick={() => void edit()}>{Icon.pencil}</IconButton>}
        </>}
      </PaneHead>
      {draft && failed && <div className="file-notice" role="alert" data-ui="파일 저장 알림">
        <span>{failed.why}</span>
        {failed.stale && <TextButton onClick={() => void edit()}>{t('다시 읽기', 'Reload')}</TextButton>}
      </div>}
      {data.status === 'moved' && <div className="file-notice" data-ui="옮긴 파일 알림">
        <span>{when
          ? t(`기록에 적힌 자리(${data.asked})에는 없어서, git 이력에서 옮긴 곳을 찾아 열었습니다 (${when} 옮김).`, `Not at the path in the record (${data.asked}); opened where git history moved it (moved ${when}).`)
          : t(`기록에 적힌 자리(${data.asked})에는 없어서, 저장소에서 같은 이름의 파일을 찾아 열었습니다.`, `Not at the path in the record (${data.asked}); opened the file with the same name in the repository.`)}</span>
        {from && !fixed && <TextButton onClick={() => void fixPath()}>{t('기록의 경로를 새 자리로 수정', 'Update the path in the record')}</TextButton>}
      </div>}
      {data.status === 'deleted' && <div className="file-notice" data-ui="지운 파일 알림">
        <span>{t(`지운 파일입니다${when ? ` (${when} 지움)` : ''}. 삭제 전 마지막 판을 읽기만 합니다.`, `This file was deleted${when ? ` (${when})` : ''}. Showing the last version before deletion, read-only.`)}</span>
      </div>}
      <section className="pane" data-ui="본문">
        <div className="scroll">
          {draft ? <CodeEdit key={draft.base} path={data.path} text={draft.text} base={draft.was} label={t(`${data.path} 원문`, `Source of ${data.path}`)} onChange={(text) => setDraft({ ...draft, text })} onSave={() => void save()} />
            : <RepoFileBody rid={rid} data={data} />}
        </div>
      </section>
    </div>
  )
}

/** 마크다운의 숨은 메모(<!-- … -->)는 읽기 화면에 보이지 않는다. 코드 안의 것은 글이라 그대로 둔다 */
export const hideComments = (text: string) => text.replace(/(^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\2[^\n]*$|`[^`\n]*`)|<!--[\s\S]*?-->/gm, (_, code?: string) => code ?? '')
/** 저장소의 마크다운 글: 그림은 그 글의 폴더를 기준으로 찾는다 */
export function RepoMarkdown({ rid, path, text }: { rid: string; path: string; text: string }) {
  const options = useMemo(() => ({ image: (src: string) => repoImageUrl(rid, path, src) }), [rid, path])
  return <div className="page-body"><ObsidianMarkdown text={hideComments(stripFrontMatter(text))} options={options} /></div>
}

/** 파일 내용: 글은 읽기 화면, 코드 · 글 파일은 줄 번호와 문법 색, PDF · 그림은 그대로, 웹 쪽은 가둔 틀에 (파일 탭과 프로젝트 정보 › 파일이 같이 쓴다) */
export function RepoFileBody({ rid, data }: { rid: string; data: RepoFile }) {
  return (<>
    {data.status === 'missing' ? <Empty center>{t(`저장소에 없는 파일입니다: ${data.asked}`, `File not in the repository: ${data.asked}`)}</Empty>
      : data.kind === 'markdown' && data.text !== undefined ? <RepoMarkdown rid={rid} path={data.path} text={data.text} />
        : data.kind === 'text' && data.text !== undefined ? <CodeView path={data.path} text={data.text} />
          : data.kind === 'pdf' && data.status !== 'deleted' ? <iframe className="file-frame" title={data.path} src={api.research(rid).repoFileRawUrl(data.path)} />
            : data.kind === 'image' && data.status !== 'deleted' ? <div className="file-image"><img src={api.research(rid).repoFileRawUrl(data.path)} alt={data.path} /></div>
              : data.kind === 'html' && data.status !== 'deleted' ? <div className="file-web"><WebPage title={data.path} src={api.research(rid).repoFileFrameUrl(data.path)} /></div>
                : data.status === 'deleted' ? <Empty center>{t('지운 파일이라 이 종류는 보일 수 없습니다', 'This file was deleted, so this kind of file cannot be shown')}</Empty>
                  : <Empty center>{!APP_OPENABLE.test(data.path) ? t('이 종류의 파일은 앱에서 보이지 않습니다', 'This kind of file is not shown in the app') : onWindows ? t('이 종류의 파일은 앱에서 보이지 않습니다. 기본 앱으로 여세요', 'This kind of file is not shown in the app. Open it in the default app') : t('이 종류의 파일은 앱에서 보이지 않습니다. 맥 앱으로 여세요', 'This kind of file is not shown in the app. Open it in the Mac app')}</Empty>}
    {data.truncated && <p className="muted file-cut">{t('파일이 커서 앞 1MB만 보입니다', 'Large file: showing the first 1 MB')}</p>}
  </>)
}

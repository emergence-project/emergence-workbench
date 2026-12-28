// 크게 보기 창 안의 코드 · 글 파일: 작업물(OutputViewer.tsx)과 같은 「보기 · 수정 · 저장」 (12/27 피드백 「크게보기 창에서도 바로 편집」).
// 앱 고치기 대화의 파일은 그 대화의 작업 폴더에, 프로젝트의 파일은 그 저장소에 저장한다. 저장하지 않은 고침은 창(PictureGallery)이 닫거나 넘기기 전에 묻는다
import { useContext, useEffect, useRef, useState } from 'react'
import { askConfirm } from './askText'
import { AutosaveContext } from './autosave'
import { CodeEdit } from './CodeView'
import { useFileEdit } from './fileEdit'
import { flash } from './flash'
import { t } from './i18n'
import { Banner } from './parts/Banner'
import { Button } from './parts/Button'
import { Empty } from './parts/Empty'
import { HeadBar } from './parts/HeadBar'
import { PillButton, type PillComment } from './parts/PillBar'
import { RepoFileBody } from './RepoFileTab'
import { pillZoom } from './viewZoom'

export function FileViewer({ rid, path, comment, onEdit }: { rid: string; path: string; /** 댓글을 받는 곳이 있을 때만 */ comment?: PillComment; /** 수정을 켜기 전에 (댓글 끄기) */ onEdit(): void }) {
  const [zoom, setZoom] = useState(1)
  const e = useFileEdit(rid, path), { data, draft } = e
  const discardable = async () => {
    await e.settled()
    return !e.isDirty() || askConfirm({ title: t('저장하지 않은 수정을 버릴까요?', 'Discard unsaved edits?'), hint: t(`${path} 파일은 그대로 남습니다.`, `The file ${path} stays as it is.`), ok: t('버리기', 'Discard'), danger: true })
  }
  const stop = async () => { if (!(await discardable())) return false; e.drop(); return true }
  const group = useContext(AutosaveContext)
  const latest = useRef({ stop, dirty: e.isDirty })
  latest.current = { stop, dirty: e.isDirty }
  useEffect(() => group?.register({ get pending() { return latest.current.dirty() }, flush: () => latest.current.stop() }), [group])
  const where = rid.startsWith('_app:') ? t('이 대화의 작업 폴더에 저장합니다. 다음 PR에 함께 올라갑니다 (⌘S)', 'Save to the work folder of this conversation. It goes up with the next pull request (⌘S)') : t('저장소의 파일에 저장합니다. 커밋하지 않습니다 (⌘S)', 'Save to the file in the repository, without a commit (⌘S)')
  return <>
    <HeadBar comment={draft ? undefined : comment} zoom={draft || /\.html?$/i.test(path) ? undefined : pillZoom(zoom, setZoom)}>
      {(draft || data?.hash !== undefined) && <>
        <PillButton ui="파일 글 보기" on={!draft} tip={t('보기만 합니다. 손으로 고쳐지지 않습니다', 'Look only: nothing changes by hand')} onClick={() => void stop()}>{t('보기', 'View')}</PillButton>
        <PillButton ui="파일 글 수정" on={!!draft} tip={t('이 파일을 여기서 고칩니다', 'Edit this file here')} disabled={e.busy && !draft} onClick={() => { if (!draft) { onEdit(); void e.start() } }}>{t('수정', 'Edit')}</PillButton>
        {draft && <PillButton ui="파일 글 저장" strong tip={where} disabled={!e.dirty || e.busy || !!e.failed?.stale} onClick={() => void e.save(true)}>{e.busy ? t('저장 중…', 'Saving…') : t('저장', 'Save')}</PillButton>}
      </>}
    </HeadBar>
    {draft && e.failed && <Banner danger data-ui="파일 저장 알림">
      <span>{e.failed.stale ? t('고치는 사이 파일이 바뀌어 저장하지 않았습니다. 고친 글은 그대로 있습니다.', 'The file changed while you were editing, so nothing was saved. Your edits are still here.') : e.failed.why}</span>
      {e.failed.stale && <>
        <Button sm onClick={() => void navigator.clipboard.writeText(draft.text).then(() => flash(t('고친 글을 복사했습니다', 'Copied your text')), (x: Error) => flash(x.message, undefined, { error: true }))}>{t('고친 글 복사', 'Copy my text')}</Button>
        <Button sm onClick={() => void discardable().then((ok) => { if (ok) void e.start() })}>{t('다시 읽기', 'Reload')}</Button>
      </>}
    </Banner>}
    {draft && data ? <div className="gallery-own-file"><CodeEdit key={e.round} path={data.path} text={draft.text} base={draft.was} label={t(`${data.path} 원문`, `Source of ${data.path}`)} onChange={e.change} onSave={() => void e.save(true)} /></div>
      : data ? <div className="gallery-own-file" style={{ zoom }}><RepoFileBody rid={rid} data={data} /></div>
        : <Empty center>{e.error ? e.error.message : t('불러오는 중…', 'Loading…')}</Empty>}
  </>
}

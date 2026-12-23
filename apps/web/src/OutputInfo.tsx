// 작업물 정보 칸 (12/2 「작업물 · Outputs」): 오른쪽 사이드바 › 정보. 고른 작업물의 미리보기 · 상태 · 판 · 사용처 · 폴더에서 보기
import { archiveLock, deleteLock, isUsed } from '@rw/core'
import { outputsApi, type OutputRow } from './api'
import { showFigure } from './figureView'
import { Icon } from './icons'
import { josa, t } from './i18n'
import { go } from './router'
import { OutputPreview, VersionWho } from './OutputPreview'
import { askDelete, lockText, openElsewhereLabel, useOutputActions } from './outputActions'
import { bytes, changedText, changedTip, GROUP_LABEL, STATE_LABEL, STATE_TIP, useOutputs, usePickedOutput, whenLong } from './outputsView'
import { EmptyBox } from './parts/Empty'
import { TagButton } from './parts/Tag'
import { Button, IconButton, TextButton } from './parts/Button'
import { useState } from 'react'
import { canEditText, openOutputEdit } from './outputEdit'
import { canLook, OutputBody, viewOf } from './OutputBody'
import { PictureGallery } from './PictureGallery'
import { outputPicture } from './chatOpen'

/** id: 지금 앞에 있는 작업물 탭의 작업물(없으면 카드로 고른 것). 탭에 이미 전부 보이므로 작은 미리보기는 뺀다. 「수정」도 뺀다: 탭의 막대에 같은 단추가 있다 (12/23 사용자). place: 받은편지함(에이전트 › 작업물)에서 연 것이면 그 프로젝트 이름 — 「곳」 줄과 그 작업물 화면으로 가는 단추 */
export function OutputInfo({ rid, id: fixed, place }: { rid: string; id?: string; place?: string }) {
  const list = useOutputs(rid).data?.outputs
  const picked = usePickedOutput(rid)
  const id = fixed ?? picked
  const o = list?.find((x) => x.id === id)
  if (!o) return <EmptyBox className="out-info" data-ui="작업물 정보"><p className="muted">{t('작업물을 고르면 판과 사용처가 여기 보입니다.', 'Pick an output to see its versions and where it is used.')}</p></EmptyBox>
  return <OutputDetail key={o.id} rid={rid} o={o} place={place} inTab={!!fixed} />
}

/** 고른 작업물 하나의 정보 (테스트가 바로 그린다) */
export function OutputDetail({ rid, o, place, inTab }: { rid: string; o: OutputRow; place?: string; inTab?: boolean }) {
  const a = useOutputActions(rid)
  const [big, setBig] = useState(false)
  const used = o.uses.length > 0, noDelete = lockText(deleteLock(o.uses), 'delete'), noArchive = lockText(archiveLock(o.uses), 'archive')
  const versions = [...o.versions].reverse()
  // 공용 그림으로 가져와 쓰는 노트는 그 그림마다 묶어 「공용 그림 「이름」으로 씀」 줄 아래에 둔다 (명세 51 B)
  // 아직 보지 않은 새 판이 바꾼 노트는 맨 위에 따로 모은다 (명세 114)
  const isChanged = (u: OutputRow['uses'][number]) => u.kind === 'note' && !u.via && !!o.changedNotes?.includes(u.ref)
  const changed = o.uses.filter(isChanged), direct = o.uses.filter((u) => !u.via && !isChanged(u))
  const viaFigure = new Map<string, { name: string; uses: OutputRow['uses'] }>()
  for (const u of o.uses) if (u.via) {
    const g = viaFigure.get(u.via.id) ?? { name: u.via.name, uses: [] }
    g.uses.push(u)
    viaFigure.set(u.via.id, g)
  }
  const useTag = (u: OutputRow['uses'][number]) => {
    const to = () => {
      if (u.kind === 'note') go({ page: 'part', rid: u.rid ?? rid, file: u.ref })
      else if (u.kind === 'concept') go({ page: 'concept', rid, id: u.ref })
      else if (u.kind === 'task') go({ page: 'task', rid, task: u.ref })
      else if (u.kind === 'attempt') { const [flow, attempt] = u.ref.split('/'); go({ page: 'problems', rid, id: flow, ...(attempt && { attempt }) }) }
    }
    return <TagButton key={`${u.kind}:${u.rid ?? ''}:${u.ref}`} label line title={u.ref} onClick={to}>{u.label}</TagButton>
  }
  return (
    <div className="out-info" data-ui="작업물 정보">
      {!inTab && <div className="out-info-pv"><OutputPreview rid={rid} o={o} /></div>}
      <div className="out-info-name">
        <span className="nm" title={o.name}>{o.name}</span>
        <IconButton sm className={noDelete ? 'dim' : ''} data-ui="작업물 정보 삭제" disabled={!!noDelete}
          data-tip={noDelete ?? t('삭제', 'Delete')} aria-label={t('삭제', 'Delete')} onClick={() => askDelete([o.id])}>{Icon.trash}</IconButton>
      </div>
      {o.description && <p className="out-info-desc">{o.description}</p>}
      <div className="out-kv">
        {place && <><span className="k">{t('곳', 'Place')}</span><span><TextButton sm data-ui="작업물 정보 곳" data-tip={t('이 프로젝트의 자료 › 작업물', 'Materials › Outputs of this project')} onClick={() => go({ page: 'outputs', rid })}>{place}</TextButton></span></>}
        <span className="k">{t('상태', 'State')}</span><span title={STATE_TIP[o.state]()}>{STATE_LABEL[o.state]()}
          {o.state === 'waiting' && <TextButton sm className="out-kv-act" onClick={() => void a.check([o])}>{t('확인함으로 표시', 'Mark checked')}</TextButton>}
          {o.state === 'archived' && <TextButton sm className="out-kv-act" onClick={() => void a.unarchive([o])}>{t('보관에서 꺼내기', 'Unarchive')}</TextButton>}</span>
        <span className="k">{t('갈래', 'Group')}</span><span>{GROUP_LABEL[o.group]()}{o.ext ? ` · ${o.ext.toUpperCase()}` : ''}</span>
        <span className="k">{t('크기', 'Size')}</span><span>{bytes(o.size)}{o.total > o.size ? t(` (모든 판 ${bytes(o.total)})`, ` (all versions ${bytes(o.total)})`) : ''} · {o.outsideGit ? t('git 밖 · 이 컴퓨터에만', 'outside git, this computer only') : t('git에 올림', 'in git')}</span>
        <span className="k">{t('폴더', 'Folder')}</span><span className="mono">{o.folder}</span>
      </div>
      <h4>{t('판', 'Versions')} <span className="muted">{o.versions.length}</span></h4>
      <div className="out-vers" data-ui="작업물 판">
        {versions.map((v, i) => <div key={v.n} className={`v${i === 0 ? ' on' : ''}`} title={v.note}>
          <span className="n">{t(`판 ${v.n}`, `v${v.n}`)}</span>
          <span className="out-who"><VersionWho v={v} /></span>
          <span className="when">{whenLong(v.at)}</span>
          <span className="sp" />
          {i === 0 ? <span className="end muted">{t('지금', 'Current')}</span>
            : v.kept ? <TextButton className="end" href={viewOf(o.ext) === 'html' ? outputsApi(rid).frameUrl(o.id, v.at, v.n) : outputsApi(rid).fileUrl(o.id, v.n)} target="_blank" rel="noreferrer">{t('보기', 'View')}</TextButton>
              : <span className="end muted" title={t('10MB가 넘는 판은 사본을 두지 않았습니다', 'No copy kept of versions over 10 MB')}>{t('사본 없음', 'No copy')}</span>}
        </div>)}
      </div>
      <p className="out-hint">{o.outsideGit ? t('10MB가 넘는 파일은 폴더에서 고쳐도 새 판으로 세지 않습니다', 'Edits to files over 10 MB are not counted as new versions') : t('「수정」이나 폴더에서 고쳐 저장하면 「나」의 새 판이 됩니다. 기다림인 파일을 고치면 확인함으로 셉니다', 'Edit it with Edit or in the folder and it becomes a new version by you. Editing a waiting file counts as checked')}</p>
      <h4>{t('사용처', 'Used in')}</h4>
      {used ? <>
        {changed.length > 0 && <div className="out-via-group" data-ui="작업물 바뀐 노트">
          <p className="out-via" title={changedTip()}>{t(`새 버전으로 ${changedText(changed.length)}`,`New version: ${changedText(changed.length)}`)}</p>
          <div className="out-cite">{changed.map(useTag)}</div>
        </div>}
        {direct.length > 0 && <div className="out-cite" data-ui="작업물 근거">{direct.map(useTag)}</div>}
        {[...viaFigure].map(([fid, g]) => <div key={fid} className="out-via-group">
          <p className="out-via" data-ui="작업물 공용 그림">{t(`공용 그림 「${g.name}」${josa(g.name, '로')} 씀`, `Used as shared figure "${g.name}"`)} · <TextButton sm data-ui="작업물 공용 그림 열기" onClick={() => showFigure(fid)}>{t('그림 열기', 'Open figure')}</TextButton></p>
          <div className="out-cite" data-ui="작업물 근거">{g.uses.map(useTag)}</div>
        </div>)}
      </> : <p className="out-hint">{t('노트 본문이나 흐름 시도의 files가 workbench/outputs/<폴더>/<파일>을 가리키면 쓰임이 됩니다', 'Marked as used when a note or a flow attempt points to workbench/outputs/<folder>/<file>')}</p>}
      {noArchive ? <p className="out-hint">{isUsed(o.uses) ? t('근거로 쓰이는 동안은 보관 · 삭제할 수 없습니다', 'While used as evidence it cannot be archived or deleted') : t('진행 중인 작업이 가리키는 동안은 보관 · 삭제할 수 없습니다', 'While an open task points to it, it cannot be archived or deleted')}</p> : noDelete && <p className="out-hint">{noDelete}</p>}
      <div className="out-btns">
        {canEditText(o) && !inTab && <Button primary data-ui="작업물 고치기" title={t('가운데 탭에서 바로 고칩니다', 'Edit it in the center tab')} onClick={() => openOutputEdit(rid, o.id)}>{t('수정', 'Edit')}</Button>}
        {canLook(o) && <Button onClick={() => setBig(true)}>{t('크게 보기', 'View larger')}</Button>}
        <Button data-ui="작업물 폴더에서 보기" onClick={() => void a.reveal(o)}>{t('폴더에서 보기', 'Show in folder')}</Button>
        {!o.missing && <Button data-ui="작업물 열기" title={t('이 컴퓨터에서 그 형식에 연결된 앱(VSCode 등)으로 엽니다', 'Opens in the app this computer uses for the format, such as VSCode')} onClick={() => void a.open(o)}>{openElsewhereLabel()}</Button>}
      </div>
      {big && <PictureGallery pictures={[outputPicture(rid, o)]} start={0} onClose={() => setBig(false)}
        own={() => ({ zoom: true, bar: viewOf(o.ext) !== 'pdf', body: (zoom) => <OutputBody rid={rid} o={o} zoom={zoom} /> })} />}
    </div>
  )
}

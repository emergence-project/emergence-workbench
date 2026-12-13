import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, conceptsApi, topicKey, type ConceptMissing, type ConceptSimilar, type LibraryInfo } from './api'
import { TitleText } from './parts/cardParts'
import { useKnowledge } from './ConceptNotes'
import { flash } from './flash'
import { eulReul, josa, plural, t } from './i18n'
import { go } from './router'
import { Tag } from './parts/Tag'
import { Button, TextButton } from './parts/Button'

/**
 * 아직 없는 개념노트 (11/30 결정 2 B). [[이름]]을 눌렀거나 주소로 열었는데 그 이름의 노트가 없을 때.
 * 보통 노트처럼 본문 열 맨 위에 이름, 그 아래 「아직 없는 노트」 태그와 가리키는 곳(개념노트 n · 프로젝트 노트 m),
 * 한 줄 안내와 「＋ 이 이름으로 만들기」, 그리고 이름이 비슷한 노트(이름 · 분류 · 한 줄 요약 · 「링크를 이 노트로」).
 * 「링크를 이 노트로」는 가리키는 라이브러리 개념노트의 [[이름]]을 그 노트로 바꾼다(프로젝트 노트는 그대로). 확인 창 없이, 알림의 「되돌리기」로 돌린다.
 * 그 이름이 실제로는 있는 노트면(다른 이름 · 옛 형식 · 방금 만든 노트) renderNote로 그 노트를 그린다.
 */
export function MissingConcept({ name, info, rid, onChanged, renderNote }: {
  name: string; info: LibraryInfo | null
  /** 프로젝트 탭이면 그 프로젝트 (만든 노트 · 비슷한 노트를 프로젝트 안에서 연다) */
  rid?: string
  onChanged(): void
  renderNote(id: string): ReactNode
}) {
  const [data, setData] = useState<ConceptMissing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const { data: knowledge } = useKnowledge(info)
  // 늦게 온 답은 버린다: 다른 이름으로 옮겼거나 다시 읽기를 또 시작했으면
  const reads = useRef(0)
  const load = useCallback(() => {
    const n = ++reads.current
    conceptsApi.missing(name).then((d) => { if (n === reads.current) { setData(d); setError(null) } }, (e: Error) => { if (n === reads.current) setError(e.message) })
  }, [name])
  // 이름이 바뀌면 부품을 새로 만든다(key). 라이브러리가 바뀌면 보던 것을 둔 채 다시 읽는다 (깜빡이지 않게)
  useEffect(() => { load() }, [load, info])

  const open = (id: string) => go(rid ? { page: 'concept', rid, id } : { page: 'library', topic: id })
  const key = topicKey(name)
  const other = knowledge?.topics.find((x) => x.concept && x.names.includes(key))
  const found = data?.note?.id ?? other?.concept?.id
  if (found) return <>{renderNote(found)}</>

  const create = async () => {
    setBusy('create')
    try {
      const { id } = await api.createConcept({ title: name })
      onChanged()
      open(id)
    } catch (e) { flash((e as Error).message, undefined, { error: true }) } finally { setBusy(null) }
  }
  const writable = data?.concepts.filter((c) => !c.locked) ?? []
  const lockedN = (data?.concepts.length ?? 0) - writable.length
  const relink = async (to: ConceptSimilar) => {
    if (!data) return
    setBusy(to.id)
    try {
      const r = await conceptsApi.relink({ from: name, to: to.id, notes: Object.fromEntries(data.concepts.map((c) => [c.id, c.hash])) })
      onChanged(); load()
      const n = r.changed.length
      const parts = [r.failed.length ? t(`${n}개 바뀜 · ${r.failed.length}개 실패`, `${n} changed · ${r.failed.length} failed`) : t(`노트 ${n}개의 링크를 [[${r.title}]]${josa(r.title, '로')} 바꿨습니다`, `Changed the links in ${plural(n, 'note')} to [[${r.title}]]`)]
      if (r.locked.length) parts.push(t(`${r.locked.length}개는 잠겨 그대로`, `${r.locked.length} locked, left as is`))
      if (r.unchanged.length) parts.push(t(`${r.unchanged.length}개는 바꿀 링크가 없음(코드 안 등)`, `${r.unchanged.length} had no link to change (inside code etc.)`))
      const undo = r.undo
      flash(parts.join(' · '), undo ? { label: t('되돌리기', 'Undo'), run: () => void undoRelink(undo) } : undefined, r.failed.length ? { error: true } : undefined)
    } catch (e) {
      // 409: 그 사이 바뀐 노트가 있어 아무것도 쓰지 않았다. 다시 읽어 다음 누름에 새 hash를 보낸다
      flash((e as Error).message, undefined, { error: true }); load()
    } finally { setBusy(null) }
  }
  const undoRelink = async (token: string) => {
    try {
      const u = await conceptsApi.undoRelink(token)
      onChanged(); load()
      flash([t(`노트 ${u.restored.length}개를 되돌렸습니다`, `Restored ${plural(u.restored.length, 'note')}`),
        u.skipped.length && t(`${u.skipped.length}개는 그 사이 또 바뀌어 그대로`, `${u.skipped.length} changed again since, left as is`),
        u.failed.length && t(`${u.failed.length}개 실패`, `${u.failed.length} failed`)].filter(Boolean).join(' · '), undefined, u.skipped.length || u.failed.length ? { error: true } : undefined)
    } catch (e) { flash((e as Error).message, undefined, { error: true }) }
  }
  const relinkTip = (to: ConceptSimilar) => !writable.length
    ? t('바꿀 개념노트가 없습니다 (프로젝트 노트의 링크는 바꾸지 않습니다)', 'No concept notes to change (links in project notes are not changed)')
    : [t(`노트 ${writable.length}개의 [[${name}]]${eulReul(name)} [[${to.title}]]${josa(to.title, '로')} 바꿉니다`, `Changes [[${name}]] to [[${to.title}]] in ${plural(writable.length, 'note')}`),
      lockedN && t(`${lockedN}개는 잠겨 그대로`, `${lockedN} locked, left as is`),
      writable.some((c) => c.checked === 'ok') && t('확인한 노트는 다시 확인이 필요합니다', 'Reviewed notes will need review again')].filter(Boolean).join(' · ')
  const conceptN = data?.concepts.length ?? 0
  const projectN = data?.projectNotes ?? 0

  return (
    <div className="ws-doc note-screen cn-doc cn-missing" data-ui="없는 개념노트">
      <section className="pane">
        {/* 보통 노트와 같은 머리줄 자리 (제목이 같은 높이에 오게): 이 노트는 아직 고칠 것이 없어 비어 있다 */}
        <div className="note-toolbar" data-ui="머리줄"><div className="nt-row"><div className="nt-left" /></div></div>
        <div className="scroll kn-read">
          <div className="page-body cn-body">
            <header className="cn-head">
              <h1 className="h-title"><TitleText text={name} /></h1>
              <div className="cn-facts cn-missing-facts">
                <Tag>{t('아직 없는 노트', 'Not written yet')}</Tag>
                {data && <span data-ui="가리키는 곳" data-tip={conceptN ? data.concepts.map((c) => c.title).join(', ') : undefined}>
                  {t('가리키는 곳', 'Linked from')} {t(`개념노트 ${conceptN} · 프로젝트 노트 ${projectN}`, `${conceptN} concept note${conceptN === 1 ? '' : 's'} · ${projectN} project note${projectN === 1 ? '' : 's'}`)}
                </span>}
              </div>
            </header>
            {error && <p className="muted">{error}</p>}
            <div className="cn-missing-lead">
              <p>{conceptN + projectN
                ? t('이 이름을 링크한 노트가 있지만, 그 이름의 개념노트는 아직 없습니다. 이 이름으로 만들거나, 뜻한 노트가 따로 있으면 아래에서 링크를 그 노트로 바꿉니다.', 'Some notes link to this name, but no concept note has it yet. Create one with this name, or if you meant another note, point the links to it below.')
                : t('이 이름의 개념노트는 아직 없습니다. 이 이름으로 만들 수 있습니다.', 'No concept note has this name yet. You can create one with this name.')}</p>
              <Button data-ui="이 이름으로 만들기" disabled={busy !== null} onClick={() => void create()}>{busy === 'create' ? t('만드는 중…', 'Creating…') : t('＋ 이 이름으로 만들기', '＋ Create with this name')}</Button>
            </div>
            <section className="cn-links" data-ui="비슷한 노트">
              <h2 className="cn-links-h">{t('비슷한 노트', 'Similar notes')}</h2>
              {!data ? <p className="muted">{t('찾는 중…', 'Searching…')}</p>
                : data.similar.length === 0 ? <p className="muted">{t('이름이 비슷한 노트가 없습니다.', 'No notes with a similar name.')}</p>
                : <ul className="cn-sim">
                  {data.similar.map((s) => (
                    <li key={s.id} className="cn-sim-row" data-ui="비슷한 노트 줄" data-ui-item={s.title}>
                      <div className="cn-sim-main">
                        <div className="cn-sim-head">
                          <TextButton className="cn-sim-name" onClick={() => open(s.id)}><TitleText text={s.title} /></TextButton>
                          <span className="cn-sim-subject">{s.subject || (s.format === 'tex' ? t('LaTeX (옛 형식)', 'LaTeX (old format)') : t('분류 없음', 'No subject'))}</span>
                        </div>
                        {s.summary && <p className="cn-sim-summary"><TitleText text={s.summary} /></p>}
                      </div>
                      <Button sm className="tip-end" data-ui="링크를 이 노트로" data-tip={relinkTip(s)} disabled={busy !== null || !writable.length} onClick={() => void relink(s)}>
                        {busy === s.id ? t('바꾸는 중…', 'Changing…') : t('링크를 이 노트로', 'Link to this note')}</Button>
                    </li>
                  ))}
                </ul>}
            </section>
          </div>
        </div>
      </section>
    </div>
  )
}

import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { networkApi, type Coauthor, type PersonAppearance, type PersonView } from '../api'
import { askConfirm } from '../askText'
import { Icon } from '../icons'
import { go } from '../router'
import { eulReul, HERE, plural, t } from '../i18n'
import { qk } from '../queries'
import { ExcludedPapers, excludeTip } from './ExcludedPapers'
import { MergePersonDialog } from './MergePersonDialog'
import { NewPapersSection } from './NewPapers'
import { NoteAuthors } from './NoteAuthors'
import { PersonCard } from './PersonCard'
import { PersonEditDialog } from './PersonEditDialog'
import { addedOf, announce, Avatar, FRESH, useMe, usePeople } from './people'
import { Tag } from '../parts/Tag'
import { Button, IconButton, TextButton } from '../parts/Button'
import { SecHead } from '../parts/PageHead'

/** 이름으로 찾는 바깥 주소 (프로필의 "찾아보기") */
const arxivSearch = (name: string) => `https://arxiv.org/search/?searchtype=author&query=${encodeURIComponent(name)}`
const scholarSearch = (name: string) => `https://scholar.google.com/scholar?q=${encodeURIComponent(`author:"${name}"`)}`

/** 사람 페이지. 사람이 바뀌면 새로 그린다(고치기 창이 닫힌다): NetworkPage가 key로 준다 */
export function PersonPage({ id, onSaved }: { id: string; onSaved(m: string): void }) {
  const { data: people, error: peopleError } = usePeople()
  const me = useMe(people)
  const { data, error } = useQuery({ queryKey: qk.person(id), queryFn: () => networkApi.person(id), ...FRESH })
  /** 프로필은 읽기로 보이고, 오른쪽 위 연필을 눌렀을 때만 고치는 칸이 열린다 (10/4 18:55·18:56). 주 연구 분야도 수정 창에서 고친다 (11/29: 읽는 화면에 ×와 「＋ 분야 추가」가 늘 열려 있었다) */
  const [editing, setEditing] = useState(false)
  const [merging, setMerging] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  if (error ?? peopleError) return <p className="muted">{(error ?? peopleError)!.message}</p>
  if (!data || !people) return <p className="muted">{t('불러오는 중…', 'Loading…')}</p>
  const { person, papers, excluded, coauthors, appears } = data
  const isMe = me?.id === person.id
  const setExcluded = async (paper: string, out: boolean) => {
    setBusy(paper)
    try { await networkApi.excludePaper(person.id, paper, out); announce() } catch (e) { onSaved(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const save = async (next: PersonView[], message: string) => {
    try { await networkApi.savePeople(addedOf(next)); announce(); onSaved(message); return true } catch (e) { onSaved((e as Error).message); return false }
  }
  const remove = async () => {
    if (!await askConfirm({ title: t(`"${person.name}"${eulReul(person.name)} 네트워킹에서 뺄까요?`, `Remove "${person.name}" from Networking?`), hint: t('적어 둔 소속·분야·메모가 사라지고, 참고 문헌은 그대로입니다.', 'The affiliation, fields and memo you wrote are lost. References stay.'), ok: t('제거', 'Remove') })) return
    void save(people.filter((p) => p.id !== person.id), t(`"${person.name}"${eulReul(person.name)} 뺐습니다`, `Removed "${person.name}"`)).then(() => go({ page: 'network' }))
  }
  const [main, ...more] = person.affiliations
  const emails = [person.email, ...person.emails].filter((m): m is string => !!m)

  return (
    <div data-ui="사람 페이지">
      {/* 10/4 18:55 "사람 프로필 다시": 큰 머리글자, 주소속·보조 소속, 이메일, 그 밖에 홈페이지·찾아보기·함께 쓴 사람 */}
      <section className="net-profile" data-ui="프로필">
        {/* 프로필 하나뿐인 화면이라 연필 · 제거는 가리키지 않아도 늘 보인다 (11/29: 빈 소속이 「연필을 눌러 적습니다」라고 하는데 연필이 숨어 있었다) */}
        <div className="net-profile-actions">
          {people.length > 1 && <Button sm data-ui="프로필 합치기" title={t('같은 연구자의 프로필이 둘이면 하나로 합칩니다', 'Merge two profiles of the same researcher')} onClick={() => setMerging(true)}>{t('프로필 합치기', 'Merge profiles')}</Button>}
          <IconButton muted data-ui="저자 정보 고치기" title={t('수정 — 이름·소속·이메일·홈페이지·메모', 'Edit name, affiliation, email, homepage and memo')} aria-label={t('프로필 수정', 'Edit profile')} onClick={() => setEditing(true)}>{Icon.pencil}</IconButton>
          {person.added && !person.author && <IconButton muted data-ui="사람 빼기" title={t('제거 — 네트워킹에서 뺍니다', 'Remove from Networking')} aria-label={t('네트워킹에서 제거', 'Remove from Networking')} onClick={() => void remove()}>{Icon.x}</IconButton>}
        </div>
        <div className="net-profile-top">
          <PhotoPicker person={person} onSaved={onSaved} />
          <div className="net-profile-id">
            <h1 className="h-title">{person.name}{isMe && <Tag>{t('나', 'Me')}</Tag>}{person.author && <Tag title={t('노트를 내보낼 때 저자로 고를 수 있습니다', 'Can be chosen as an author when exporting notes')}>{t('노트 저자', 'Note author')}</Tag>}</h1>
          </div>
        </div>
        {editing && <PersonEditDialog person={person} people={people} onDone={(nextId) => { setEditing(false); if (nextId && nextId !== person.id) go({ page: 'network', person: nextId }) }} onSaved={onSaved} />}
        {merging && <MergePersonDialog person={person} people={people} onClose={() => setMerging(false)} onMerged={(nextId) => {
          setMerging(false)
          if (nextId !== person.id) go({ page: 'network', person: nextId })
          announce(); onSaved(t('프로필을 합쳤습니다', 'Profiles merged'))
        }} />}
        <dl className="net-facts">
          {/* 10/4 20:52 "소속도 아래로 내리고 이메일 위에": 이름 아래는 비우고 소속·이메일을 같은 줄 모양으로 */}
          <dt>{t('소속', 'Affiliation')}</dt>
          <dd>
            {main ? <span className="net-aff">{main}</span> : <span className="muted">{t('모릅니다. 연필을 눌러 적습니다.', 'Unknown. Click the pencil to add it.')}</span>}
            {more.map((a) => <span key={a} className="muted net-aff2">{a}</span>)}
          </dd>
          {/* 10/4 20:53 "이메일 여러 개": 첫 이메일이 노트를 내보낼 때 \email 줄에 들어간다 */}
          <dt>{t('이메일', 'Email')}</dt>
          <dd className="net-inline">
            {emails.length
              ? emails.map((m, i) => <TextButton key={m} className="solo" href={`mailto:${m}`} title={i === 0 && person.author ? t('노트를 내보낼 때 쓰는 이메일', 'Email used when exporting notes') : undefined}>{m}</TextButton>)
              : <span className="muted">{t('없음', 'None')}</span>}
          </dd>
          {person.homepage && <><dt>{t('홈페이지', 'Homepage')}</dt><dd><TextButton className="solo" href={person.homepage} target="_blank" rel="noreferrer">{person.homepage.replace(/^https?:\/\//, '').replace(/\/$/, '')}</TextButton></dd></>}
          <dt>{t('주 연구 분야', 'Main research field')}</dt><dd className="net-tags">{person.tags.length ? person.tags.map((tag) => <Tag key={tag} label>{tag}</Tag>) : <span className="muted">{t('없음', 'None')}</span>}</dd>
          {person.note && <><dt>{t('메모', 'Memo')}</dt><dd>{person.note}</dd></>}
          {person.aliases.length > 0 && <><dt>{t('다른 이름', 'Other names')}</dt><dd>{person.aliases.join(', ')}</dd></>}
          <dt>{t('찾아보기', 'Look up')}</dt>
          <dd className="net-inline">
            <TextButton className="solo" href={arxivSearch(person.name)} target="_blank" rel="noreferrer">arXiv</TextButton>
            <TextButton className="solo" href={scholarSearch(person.name)} target="_blank" rel="noreferrer">Google Scholar</TextButton>
          </dd>
        </dl>
        {isMe && <NoteAuthors person={person} people={people} onSaved={onSaved} />}
      </section>
      <NewPapersSection person={person} onSaved={onSaved} />
      {/* 10/4 20:49 "다른 저자와 관계를 나타내는 섹션": 함께 쓴 사람을 같은 사람 카드로 (노트 저자는 내 프로필 카드 안) */}
      <Relations people={people} coauthors={coauthors} />
      <section data-ui="그 사람의 논문">
        <SecHead><h2>{t('참고 문헌 수록 논문', 'Papers in references')}</h2><span className="count">{papers.length}</span></SecHead>
        {papers.length === 0
          ? <p className="muted">{t('아직 없습니다. 노트가 인용하는 references.bib나 프로젝트 bib에 이 사람이 저자인 논문이 들어오면 여기에 보입니다.', 'None yet. Papers by this person show here once they are in references.bib or a project bib that your notes cite.')}</p>
          : (
            <ol className="net-papers">
              {papers.map((e) => {
                const url = e.eprint ? `https://arxiv.org/abs/${e.eprint}` : e.doi ? `https://doi.org/${e.doi}` : undefined
                return (
                  <li key={e.id} data-ui="논문 줄" data-ui-item={e.key}>
                    {url ? <TextButton className="solo net-title" href={url} target="_blank" rel="noreferrer" title={t('논문 페이지 열기', 'Open paper page')}>{e.title ?? e.key}</TextButton> : <span className="net-title">{e.title ?? e.key}</span>}
                    <div className="muted net-meta">
                      {[e.author?.replace(/\s+and\s+/g, ', '), [e.journal, e.year].filter(Boolean).join(' '), e.eprint && `arXiv:${e.eprint}`].filter(Boolean).join(' · ')}
                    </div>
                    <div className="net-where">
                      {e.where.map((w, i) => w.rid
                        ? <TextButton key={i} onClick={() => go({ page: 'overview', rid: w.rid! })}>{w.title}</TextButton>
                        : <span key={i} className="muted">{w.title}</span>)}
                      <TextButton disabled={busy === e.id} data-ui="논문 제외" title={excludeTip()} onClick={() => void setExcluded(e.id, true)}>{t('제외', 'Exclude')}</TextButton>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        <ExcludedPapers papers={excluded.map((e) => ({ id: e.id, title: e.title ?? e.key }))} busy={busy} onRestore={(paper) => void setExcluded(paper, false)} />
      </section>
      <Appears appears={appears} />
    </div>
  )
}

/** 사진 (10/19 사람 페이지): 큰 동그라미를 누르면 사진을 고른다. 화면에서 256px 정사각형 JPEG로 줄여 보낸다 */
function PhotoPicker({ person, onSaved }: { person: PersonView; onSaved(m: string): void }) {
  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      const bitmap = await createImageBitmap(file)
      const side = Math.min(bitmap.width, bitmap.height)
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 256
      canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256)
      await networkApi.savePhoto(person.id, canvas.toDataURL('image/jpeg', 0.85))
      announce()
      onSaved(t('사진을 바꿨습니다', 'Photo changed'))
    } catch (e) { onSaved(t(`사진을 넣지 못했습니다 — ${(e as Error).message}`, `Could not set the photo: ${(e as Error).message}`)) }
  }
  return (
    <label className="net-photo" data-ui="사진 바꾸기" title={t(`사진 바꾸기 — ${HERE.ko}의 사진 파일을 고릅니다`, `Change photo: pick an image file on ${HERE.en}`)}>
      <Avatar name={person.name} xl person={person} />
      <span className="net-photo-cam">{t('사진 바꾸기', 'Change photo')}</span>
      <input type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
    </label>
  )
}

/** 나오는 곳 (10/19 사람 페이지): 프로젝트마다 그 프로젝트 bib의 이 사람 논문 수와 이름이 들어간 기록 */
function Appears({ appears }: { appears: PersonAppearance[] }) {
  if (!appears.length) return null
  return (
    <section className="net-appears" data-ui="나오는 곳">
      <SecHead><h2>{t('나오는 곳', 'Appears in')}</h2></SecHead>
      {appears.map((a) => (
        <div key={a.rid} className="net-appear">
          <TextButton className="net-title" onClick={() => go({ page: 'overview', rid: a.rid })}>{a.title}</TextButton>
          {a.papers > 0 && <span className="muted net-meta">{t(`프로젝트 참고 문헌에 이 사람 논문 ${a.papers}편`, `${plural(a.papers, 'paper')} by this person in project references`)}</span>}
          {a.records.map((r) => <TextButton key={`${r.target}/${r.id}`} className="net-appear-rec" data-ui="이름이 나온 기록" title={t('기록 탭에서 보기', 'See it in the Records tab')} onClick={() => go({ page: 'records', rid: a.rid })}>{`${r.kind} · ${r.text}`}</TextButton>)}
        </div>
      ))}
    </section>
  )
}

/** 함께 쓴 사람 (10/4 20:49): 노트 참고 문헌에서 함께 저자인 사람을 사람 카드로 */
function Relations({ people, coauthors }: { people: PersonView[]; coauthors: Coauthor[] }) {
  const byId = new Map(people.map((p) => [p.id, p]))
  const others = coauthors.map((c) => byId.get(c.id)).filter((p): p is PersonView => !!p)
  if (!others.length) return null
  return (
    <section className="net-author-sec" data-ui="함께하는 사람">
      {others.length > 0 && (
        <div className="net-group" data-ui="함께 쓴 사람">
          <SecHead><h2>{t('공저자', 'Coauthors')}</h2><span className="count">{t('노트 참고 문헌에서 함께 저자인 논문 수', 'Shared papers in note references')}</span></SecHead>
          <div className="net-cards">
            {coauthors.map((c) => { const p = byId.get(c.id); return p && <PersonCard key={c.id} p={p} people={people} sub={t(`함께 쓴 논문 ${c.count}편`, plural(c.count, 'shared paper'))} /> })}
          </div>
        </div>
      )}
    </section>
  )
}

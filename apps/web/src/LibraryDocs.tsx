// 라이브러리 맨 위의 지침 문서: 설정 › 라이브러리 관리의 절과, 앱 문서와 함께 쓰는 고치기 창
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LIBRARY_RID } from '@rw/core'
import { api } from './api'
import { flash } from './flash'
import { t } from './i18n'
import { Icon } from './icons'
import { Banner } from './parts/Banner'
import { Button, IconButton } from './parts/Button'
import { row } from './parts/MoreMenu'
import { SecHead } from './parts/PageHead'
import { Popover } from './parts/Popover'
import { SetRow } from './parts/SetRow'
import { qk } from './queries'
import type { Route } from './router'
import { TextEditDialog } from './TextEditDialog'

/** 앱 문서의 주소 #/docs/library/<파일>. 왼쪽 목록과 화면이 서로 불러오지 않게 여기 둔다 */
export const LIBRARY_VIEW = 'library'
export const libraryDocRoute = (file: string): Route => ({ page: 'docs', view: LIBRARY_VIEW, id: file })
export const useLibraryDocs =() => useQuery({ queryKey: qk.libraryDocs, queryFn: api.libraryDocs, staleTime: 30_000 })

/** 지침 문서 하나를 고치는 창. 저장하면 라이브러리의 그 파일이 바뀐다 */
export function LibraryDocEdit({ file, onSaved, onClose }: { file: string; onSaved(m: string): void; onClose(): void }) {
  const queries = useQueryClient()
  return <TextEditDialog title={t(`라이브러리 지침: ${file}`, `Library guidance: ${file}`)} ui="운영 문서 고치기" ext="md" name={file} at={{ rid: LIBRARY_RID, path: file }} saveLabel={t('저장', 'Save')}
    hint={t('저장하면 라이브러리의 이 파일이 바뀝니다.', 'Saving changes this file in the library.')}
    load={() => api.readLibraryDoc(file)} onClose={onClose}
    save={async (base, text) => {
      await api.saveLibraryDoc(file, text, base.hash)
      void queries.invalidateQueries({ queryKey: qk.libraryDocs })
      onSaved(t(`${file}를 저장했습니다`, `Saved ${file}`))
    }} />
}

/** 설정 › 라이브러리 관리 › 지침 문서 */
export function LibraryDocsSection({ onSaved }: { onSaved(m: string): void }) {
  const { data, error } = useLibraryDocs(), queries = useQueryClient()
  const [open, setOpen] = useState<string | null>(null), [picking, setPicking] = useState(false), [busy, setBusy] = useState(false)
  const add = useRef<HTMLSpanElement>(null)
  const set = async (file: string, on: boolean) => {
    setBusy(true)
    try {
      queries.setQueryData(qk.libraryDocs, await api.setLibraryDoc(file, on))
      void queries.invalidateQueries({ queryKey: qk.library })
      onSaved(on ? t(`${file}를 라이브러리 지침으로 정했습니다`, `${file} is now library guidance`) : t(`${file}를 다시 개념노트로 봅니다`, `${file} is a concept note again`))
    } catch (e) { flash((e as Error).message, undefined, { error: true }) } finally { setBusy(false) }
  }
  return (
    <section id="library-docs" data-ui="운영 문서">
      <SecHead><h2>{t('라이브러리 지침', 'Library guidance')}</h2></SecHead>
      <p className="set-desc">{t('라이브러리 맨 위에 두는 규칙과 약속입니다. 개념노트가 아니어서 지식 목록과 지식 점검에 나오지 않습니다. 앱 문서에서도 읽습니다.', 'Rules and agreements at the top of the library. They are not concept notes, so they do not show in the Knowledge list or check. You can also read them in App docs.')}</p>
      {error && <Banner danger>{error.message}</Banner>}
      {data && <div className="set-rows">
        {data.docs.map((d) => <SetRow key={d.file} ui="운영 문서 줄" item={d.file} name={d.file} desc={d.title}>
          <Button onClick={() => setOpen(d.file)}>{t('열기', 'Open')}</Button>
          {!d.fixed && <IconButton className="tip-end" data-ui="운영 문서 빼기" data-tip={t('다시 개념노트로', 'Make it a concept note again')} aria-label={t('다시 개념노트로', 'Make it a concept note again')} disabled={busy} onClick={() => void set(d.file, false)}>{Icon.x}</IconButton>}
        </SetRow>)}
        <SetRow ui="운영 문서 더하기" name={t('다른 문서', 'Another document')} desc={data.others.length ? t('맨 위의 다른 문서를 라이브러리 지침으로 정하면 지식 목록에서 빠집니다.', 'Choose another document at the top of the library; it leaves the Knowledge list.') : t('라이브러리 맨 위에 다른 문서가 없습니다.', 'There is no other document at the top of the library.')}>
          <span ref={add}><Button aria-haspopup="menu" aria-expanded={picking} disabled={busy || !data.others.length} onClick={() => setPicking(!picking)}>＋ {t('추가', 'Add')}</Button></span>
        </SetRow>
      </div>}
      {picking && data && <Popover anchor={add} onClose={() => setPicking(false)} className="more-menu-pop" role="menu" data-ui="운영 문서 고르기">
        {data.others.map((d) => row({ label: d.file, note: d.title, onClick: () => void set(d.file, true) }, () => setPicking(false), false))}
      </Popover>}
      {open && <LibraryDocEdit file={open} onSaved={onSaved} onClose={() => setOpen(null)} />}
    </section>
  )
}

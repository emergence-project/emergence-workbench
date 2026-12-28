// 앱 문서에서 읽는 라이브러리의 운영 문서. 정본은 앱 저장소가 아니라 이 컴퓨터의 라이브러리다: PR로 올리지 않고 그 파일을 고친다
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../api'
import { t } from '../i18n'
import { Icon } from '../icons'
import { LibraryDocEdit, useLibraryDocs } from '../LibraryDocs'
import { ObsidianMarkdown } from '../ObsidianMarkdown'
import { IconButton, TextButton } from '../parts/Button'
import { Empty, EmptyBox } from '../parts/Empty'
import { PaneHead } from '../parts/PageHead'
import { useScreenBar } from '../phone/screen'
import { usePhone } from '../phoneLayout'
import { qk } from '../queries'
import { href } from '../router'
import { Reading } from './DocView'
import { GUIDES_TAB } from './model'
import { docText } from './text'

const OPTS = { href: () => undefined, image: () => undefined }

export function LibraryDocPage({ file: asked, onSaved }: { file?: string; onSaved(m: string): void }) {
  const list = useLibraryDocs(), phone = usePhone(), [editing, setEditing] = useState(false)
  const file = asked ?? list.data?.docs[0]?.file
  const doc = useQuery({ queryKey: qk.libraryDoc(file ?? ''), queryFn: () => api.readLibraryDoc(file!), enabled: !!file })
  const text = doc.data && docText(doc.data.text), title = text?.heading ?? file ?? t('운영 문서', 'Operating documents')
  const edit = () => setEditing(true)
  useScreenBar({ title, items: [!!text && { label: t('수정', 'Edit'), ui: '운영 문서 수정', lead: Icon.pencil, onClick: edit }] })
  const failed = list.error ?? doc.error
  return (
    <main className="stage full" data-ui="라이브러리 운영 문서">
      <section className="pane file-tab">
        <PaneHead className="about-tools" ui="머리줄">
          <span className="crumb"><TextButton href={href({ page: 'docs', view: GUIDES_TAB })}>{t('에이전트 지침', 'Agent guides')}</TextButton> / {t('라이브러리', 'Library')} / <b>{file ?? title}</b></span>
          {!phone && text && <span className="ad-acts"><IconButton data-ui="운영 문서 수정" className="tip-wrap tip-end" data-tip={t('수정 · 저장하면 라이브러리의 이 파일이 바뀝니다', 'Edit · saving changes this file in the library')} aria-label={t('수정', 'Edit')} onClick={edit}>{Icon.pencil}</IconButton></span>}
        </PaneHead>
        <div className="scroll">
          <article key={file} className="page-body about" data-ui="운영 문서 본문">
            {failed ? <EmptyBox data-ui="읽지 못함"><p>{t('글을 읽지 못했습니다', 'Could not read the doc')}: {failed.message}</p><TextButton onClick={() => void (list.error ? list : doc).refetch()}>{t('다시 시도', 'Try again')}</TextButton></EmptyBox>
              : list.data && !file ? <Empty>{t('라이브러리에 운영 문서가 없습니다', 'The library has no operating documents')}</Empty>
              : !text ? <Reading />
              : <>
                <header><h1 className="h-title">{title}</h1><p className="h-sub">{t('공유 라이브러리의 운영 문서', 'Operating document of the shared library')} · <TextButton href={href({ page: 'settings', part: 'library-docs' })}>{t('라이브러리 관리', 'Library settings')}</TextButton></p></header>
                <ObsidianMarkdown text={text.body} options={OPTS} />
              </>}
          </article>
        </div>
      </section>
      {editing && file && <LibraryDocEdit file={file} onSaved={onSaved} onClose={() => setEditing(false)} />}
    </main>
  )
}

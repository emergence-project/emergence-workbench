import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { appDocsApi, type AppDocCheck } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Button, TextButton } from '../parts/Button'
import { ListArea } from '../parts/ListArea'
import { PaneHead } from '../parts/PageHead'
import { qk } from '../queries'
import { go } from '../router'
import { Sec } from './docParts'
import { kindOf } from './kinds'
import type { DocsModel } from './model'
import { Changes, mergeWords, noApproval, PublicNote, useSend, type Compare } from './write'

/** 말로 고치기 (명세 133 PR 5): 바꿀 것을 적으면 에이전트가 고친 글을 글로만 내고, 사용자가 「승인」을 눌러야 PR이 열린다 */
export function DocWords({ model, path, title, locked, check, phone, onDirect, onClose, onCompare }: {
  model: DocsModel; path: string; title: string; locked: boolean; /** 끝난 답이나 실패 */ check: AppDocCheck | undefined; phone: boolean
  onDirect(): void; onClose(): void; onCompare(c: Compare): void
}) {
  const [again, setAgain] = useState(false), done = !again && check?.state === 'done' ? check : undefined
  const [words, setWords] = useState(check?.words ?? ''), { busy, run, write } = useSend()
  const reach = useQuery({ queryKey: qk.appDocReach(path), queryFn: () => appDocsApi.reach(path), staleTime: 5 * 60_000 }).data
  const send = async () => {
    if (!words.trim() || busy) return
    // 앞의 답은 새 말을 맡길 때 버린다
    const r = await run(async () => { const next = await appDocsApi.check({ kind: 'words', path, words }); if (check) await appDocsApi.dropCheck(check.id); return next })
    if (r) { flash(t('에이전트에게 맡겼습니다', 'Given to an agent')); onClose() }
  }
  const approve = async () => {
    const r = done && await write({ op: 'words', id: done.id })
    if (!r) return
    if (r.changed) onCompare({ from: done.files[0]!.before, to: r.changed.text, note: t('에이전트가 고치는 사이 글이 바뀌어 승인하지 않았습니다. 다시 맡깁니다.', 'The doc changed while the agent was drafting, so it was not approved. Ask again.') })
    else { flash(t('승인했습니다', 'Approved')); onClose() }
  }
  return <main className="stage full" data-ui="앱 문서 글">
    <section className="pane file-tab">
      <PaneHead className="about-tools" ui="편집 머리줄"><span className="crumb"><b title={path}>{title}</b></span>
        <span className="ad-acts" data-ui="글에 하는 일">{done ? <><Button sm data-ui="닫기" onClick={onClose}>{t('닫기', 'Close')}</Button><Button sm data-ui="다시 말하기" disabled={busy} onClick={() => setAgain(true)}>{t('다시 말하기', 'Say it again')}</Button><Button sm primary data-ui="고친 글 승인" disabled={busy} onClick={() => void approve()}>{t('승인', 'Approve')}</Button></>
          : <Button sm data-ui="고치기 취소" onClick={onClose}>{t('취소', 'Cancel')}</Button>}</span></PaneHead>
      <div className="file-notice" data-ui="저장 안내"><span>{done ? `${t('에이전트가 고친 글입니다. 승인하면 PR이 열리고', 'This is the text the agent drafted. Approving opens a pull request')}${mergeWords(done.files.some((f) => model.highRisk(f.path)))}${done.files.some((f) => model.row(f.path)?.spec?.changedSections.length) ? ` ${noApproval(true)}` : ''}`
        : <>{locked && `${t('잠긴 글입니다.', 'This doc is locked.')} `}{t('바꿀 것을 말로 적으면 에이전트가 고친 글을 만들어 보이고, 승인해야 들어갑니다.', 'Say what to change. An agent drafts the new text, and it goes in only after you approve it.')}</>}</span></div>
      <div className="scroll"><article className="page-body about">
        {done ? <>
          <Sec ui="내 말" name={t('내 말', 'My words')}><blockquote className="ad-said">{done.words}</blockquote></Sec>
          {done.files.map((f, i) => <Changes key={f.path} from={f.before} to={f.after} ui={i ? '함께 고친 글' : '바뀌는 곳'} name={i ? <>{t('함께 고친 글', 'Also changed')}: {model.card(f.path)?.title ?? f.path}</> : t('바뀌는 곳', 'Changes')} />)}
          <Sec ui="여파" name={t('여파', 'Impact')}><p className="ad-impact">{done.impact}</p>{done.chat && <TextButton sm onClick={() => go({ page: 'agent', id: done.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>}</Sec>
        </> : <>
          <Sec ui="무엇을 바꿀까요" name={t('무엇을 바꿀까요?', 'What should change?')}>
            {check?.state === 'failed' && <p className="muted" role="alert">{t('앞의 답을 받지 못했습니다', 'The last answer failed')}: {check.error}</p>}
            <ListArea className="tex-code cr-edit ad-words" data-ui="바꿀 것" aria-label={t('바꿀 것', 'What to change')} rows={4} value={words} onText={setWords} onSend={() => void send()} />
            <PublicNote>{t('승인하면 이 말도 PR에 적힙니다. 공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'When you approve, these words are written in the pull request too, in a public repository. Do not write anything private.')}</PublicNote>
            <div className="ad-btns"><Button primary data-ui="고칠 글 맡기기" disabled={busy || !words.trim()} onClick={() => void send()}>{t('에이전트에게 맡기기', 'Give to an agent')}</Button>{!phone && <Button data-ui="직접 고치기" onClick={onDirect}>{t('직접 수정', 'Edit it myself')}</Button>}</div>
          </Sec>
          {reach && <Sec ui="이 글이 닿는 곳" name={t('이 글이 닿는 곳', 'What this doc reaches')}><ul className="info-list ad-lines">
            <li className="info-row">{t(`받는 에이전트의 환경 ${reach.agents}곳`, `Received in ${reach.agents} agent environments`)}</li><li className="info-row">{t(`이 글을 가리키는 파일 ${reach.files}개`, `Mentioned in ${reach.files} files`)}</li><li className="info-row">{t('종류', 'Kind')}: {kindOf(model, path)}</li></ul></Sec>}
        </>}
      </article></div>
    </section>
  </main>
}

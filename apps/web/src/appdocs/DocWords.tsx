import { Fragment, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { appDocsApi, type AppDocCheck } from '../api'
import { flash } from '../flash'
import { t } from '../i18n'
import { Button, TextButton } from '../parts/Button'
import { VoiceArea } from '../parts/VoiceArea'
import { PaneHead } from '../parts/PageHead'
import { qk } from '../queries'
import { go, href } from '../router'
import { DocCrumb, LockMark, Sec } from './docParts'
import { useAgentEnvironments } from '../AgentEnvironments'
import { envName, guideRoute } from '../agentGuideNames'
import { kindOf } from './kinds'
import type { DocsModel } from './model'
import { Changes, mergeWords, noApproval, PublicNote, useSend, type Compare } from './write'

/** 말로 고치기 (명세 133 PR 5): 바꿀 것을 적으면 에이전트가 고친 글을 글로만 내고, 사용자가 「승인」을 눌러야 PR이 열린다 */
export function DocWords({ model, path, title, locked, check, phone, onDirect, onClose, onCompare }: {
  model: DocsModel; path: string; title: string; locked: boolean; /** 끝난 답이나 실패 */ check: AppDocCheck | undefined; phone: boolean
  onDirect(): void; onClose(): void; onCompare(c: Compare): void
}) {
  const [again, setAgain] = useState(false), done = !again && check?.state === 'done' ? check : undefined
  const told = !!done && !done.files.length, [words, setWords] = useState(check?.words ?? ''), { busy, run, write } = useSend()
  const reach = useQuery({ queryKey: qk.appDocReach(path), queryFn: () => appDocsApi.reach(path), staleTime: 5 * 60_000 }).data
  // 받는 환경의 이름은 에이전트 지침 탭과 같은 자료에서 읽는다. 지침이 아닌 글이면 없다
  const guides = useAgentEnvironments().data?.docs, envs = (guides ? [guides.agents, guides.design, ...guides.forms, ...guides.rules, ...guides.skills, ...guides.manage, ...guides.about] : []).find((d) => d?.path === path)?.envs ?? []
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
      <PaneHead className="about-tools" ui="편집 머리줄"><DocCrumb model={model} path={path} title={title} />{locked && <LockMark />}
        <span className="ad-acts" data-ui="글에 하는 일">{done ? <><Button sm data-ui="닫기" onClick={onClose}>{t('닫기', 'Close')}</Button><Button sm data-ui="다시 말하기" disabled={busy} onClick={() => setAgain(true)}>{t('다시 말하기', 'Say it again')}</Button>{!told && <Button sm primary data-ui="고친 글 승인" disabled={busy} onClick={() => void approve()}>{t('승인', 'Approve')}</Button>}</>
          : <Button sm data-ui="고치기 취소" onClick={onClose}>{t('취소', 'Cancel')}</Button>}</span></PaneHead>
      <div className="file-notice" data-ui="저장 안내"><span>{told ? t('에이전트의 답입니다. 바뀌는 글은 없습니다.', 'This is the answer from the agent. No text changes.') : done ? `${t('에이전트가 고친 글입니다. 승인하면 PR이 열리고', 'This is the text the agent drafted. Approving opens a pull request')}${mergeWords(done.files.some((f) => model.highRisk(f.path)))}${done.files.some((f) => model.row(f.path)?.spec?.changedSections.length) ? ` ${noApproval(true)}` : ''}`
        : <>{locked && `${t('잠긴 글입니다.', 'This doc is locked.')} `}{t('바꿀 것을 말로 적으면 에이전트가 고친 글을 만들어 보이고, 승인해야 들어갑니다.', 'Say what to change. An agent drafts the new text, and it goes in only after you approve it.')}</>}</span></div>
      <div className="scroll"><article className="page-body about">
        {done ? <>
          <Sec ui="내 말" name={t('사용자 말', 'Your words')}><blockquote className="ad-said">{done.words}</blockquote></Sec>
          {done.files.map((f, i) => <Changes key={f.path} from={f.before} to={f.after} ui={i ? '함께 고친 글' : '바뀌는 곳'} name={i ? <>{t('함께 고친 글', 'Also changed')}: {model.card(f.path)?.title ?? f.path}</> : t('바뀌는 곳', 'Changes')} />)}
          <Sec ui="여파" name={told ? t('답', 'Answer') : t('여파', 'Impact')}><p className="ad-impact">{done.impact}</p>{done.chat && <TextButton sm onClick={() => go({ page: 'agent', id: done.chat! })}>{t('대화 보기 ›', 'Open the conversation ›')}</TextButton>}</Sec>
        </> : <>
          <Sec ui="무엇을 바꿀까요" name={t('무엇을 바꿀까요?', 'What should change?')}>
            {check?.state === 'failed' && <p className="muted" role="alert">{t('앞의 답을 받지 못했습니다', 'The last answer failed')}: {check.error}</p>}
            <VoiceArea className="tex-code cr-edit ad-words" data-ui="변경" aria-label={t('변경', 'What to change')} rows={4} value={words} onText={setWords} onSend={() => void send()} />
            <PublicNote>{locked ? t('승인하면 이 말도 PR에 적힙니다. 공개 저장소에 올라갑니다. 개인적인 내용은 적지 않습니다.', 'When you approve, these words are written in the pull request too, in a public repository. Do not write anything private.')
              : t('이 말은 PR에 적지 않습니다. 에이전트가 잠긴 글도 함께 고쳤을 때만 승인하면 공개되는 PR에 적힙니다.', 'These words are not written in the pull request. Only when the agent also changed a locked doc does approving write them in the public pull request.')}</PublicNote>
            <div className="ad-btns is-left"><Button primary data-ui="고칠 글 맡기기" disabled={busy || !words.trim()} onClick={() => void send()}>{t('에이전트에게 맡기기', 'Give to an agent')}</Button>{!phone && <Button data-ui="직접 고치기" onClick={onDirect}>{t('직접 수정', 'Edit it myself')}</Button>}</div>
          </Sec>
          {reach && <Sec ui="이 글이 닿는 곳" name={t('이 글이 닿는 곳', 'What this doc reaches')}><ul className="info-list ag-plain ad-lines">
            <li><div className="info-row" data-ui="받는 에이전트"><span className="now-text"><span className="ad-line-title">{envs.length ? t('받는 에이전트', 'Agents that receive it') : t(`받는 에이전트의 환경 ${reach.agents}곳`, `Received in ${reach.agents} agent environments`)}</span>
              {envs.length > 0 && <span className="ad-line-sub">{envs.map((e, i) => <Fragment key={e}>{i > 0 && ' · '}<TextButton href={href(guideRoute({ kind: 'env', id: e }))}>{envName(e)} ›</TextButton></Fragment>)}</span>}</span></div></li>
            <li><div className="info-row" data-ui="가리키는 파일"><span className="now-text"><span className="ad-line-title">{t(`이 글을 가리키는 파일 ${reach.files}개`, `Mentioned in ${reach.files} files`)}</span>
              {reach.names.length > 0 && <span className="ad-line-sub">{reach.names.map((f, i) => <Fragment key={f}>{i > 0 && ' · '}<TextButton href={href(model.routeOf(f))} title={f}>{f.slice(f.lastIndexOf('/') + 1)} ›</TextButton></Fragment>)}{reach.files > reach.names.length && ` · ${t(`외 ${reach.files - reach.names.length}개`, `and ${reach.files - reach.names.length} more`)}`}</span>}</span></div></li>
            <li><div className="info-row"><span className="ad-line-title">{t('종류', 'Kind')}: {kindOf(model, path)}</span></div></li></ul></Sec>}
        </>}
      </article></div>
    </section>
  </main>
}

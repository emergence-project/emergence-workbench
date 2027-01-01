import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { agentName, useAgentPrefs } from './AgentPick'
import { isLive, PanelChat, useChat, useChatList } from './AgentChats'
import { agentChatsApi, CENTRAL_RID, type ChatMessageBody } from './api'
import { Composer, type Settings } from './ChatComposer'
import { flash } from './flash'
import { qk } from './queries'
import { t } from './i18n'
import { Button, TextButton } from './parts/Button'
import { WidgetBox } from './parts/WidgetBox'
import { go, useRoute, type Route } from './router'
import { followUps, TourActions } from './NextActions'
import { GuideMark, clearTour, pendingTurn, visitedScreens, saveTourProgress, saveTourTurn } from './tutorialGuide'

const destinations = {
  '#/': { page: 'home' }, '#/start': { page: 'start' }, '#/papers': { page: 'shelf' },
  '#/library': { page: 'library' }, '#/library/study': { page: 'study' },
  '#/agent': { page: 'agent' }, '#/review': { page: 'review' },
} satisfies Record<string, Route>
function isScreen(hash: string): hash is keyof typeof destinations { return Object.hasOwn(destinations, hash) }
function exercise(page: string) {
  switch (page) {
    case 'project': return { selector: '[data-ui="예시 노트 열기"]', result: '[data-ui="예시 기록"]', hint: t('실험 노트를 열어 보세요.', 'Open the lab note.'), done: t('노트 아래 질문과 답을 비교해 보세요. 장소가 달라진 점을 찾으셨나요?', 'Compare the question and reply. Did you notice the change of location?') }
    case 'shelf': return { selector: '[data-ui="논문 찾기"] input', result: '[data-ui="논문 찾기"] input:focus', hint: t('위쪽 논문 찾기 칸을 눌러 보세요.', 'Focus the paper search box.'), done: t('제목이나 저자, arXiv 번호로 찾습니다. 지금은 입력하지 않고 넘어가도 됩니다.', 'Search by title, author or arXiv number. You can continue without typing.') }
    case 'study': return { selector: '[data-ui="책 · 강의 더하기"]', result: '.dialog[data-ui^="책 · 강의"], [data-ui^="책 · 강의"] .dialog', hint: t('＋ 책 · 강의를 눌러 보세요.', 'Press + Book or lecture.'), done: t('추가 창을 열었습니다. 연습 중에는 저장하지 않고 취소해도 됩니다.', 'You opened the form. Cancel to continue without saving.') }
    case 'library': return { selector: '[data-ui="개념노트 만들기"]', result: '[data-ui="개념노트 만들기"][aria-expanded="true"], .kh-pop', hint: t('＋ 개념노트 만들기를 눌러 보세요.', 'Press New concept note.'), done: t('직접 쓰거나 에이전트에게 초안을 맡길 수 있습니다. 메뉴를 닫고 계속하세요.', 'Write it yourself or delegate a draft. Close the menu to continue.') }
  }
}

export function AgentTour({ finish, collapse, phone, hasProject }: {
  finish(create: boolean, id?: string): Promise<void>; collapse(): void; phone: boolean; hasProject: boolean
}) {
  const client = useQueryClient()
  const prefs = useAgentPrefs()
  const agent = prefs?.agent
  const route = useRoute()
  const page = route.page === 'start' ? 'project' : route.page
  const central = useChatList().data?.chats.find(c => c.rid === CENTRAL_RID && !c.archived && !c.local)
  const [created, setCreated] = useState<string>()
  const id = created ?? central?.id
  const chat = useChat(id ?? '', !!id).data
  const [seen, setSeen] = useState(visitedScreens)
  const [waiting, setWaiting] = useState(pendingTurn)
  const [sending, setSending] = useState(false)
  const [practiced, setPracticed] = useState(false)
  const [available, setAvailable] = useState(false)
  const [settings, setSettings] = useState<Partial<Settings>>({})
  const action = exercise(page)
  const busy = sending || !!chat && isLive(chat.state)
  useEffect(() => {
    if (!waiting || !chat || busy) return
    const index = chat.items.findIndex(i => i.kind === 'user' && chat.id + ':' + i.at === waiting)
    if (index < 0) return
    const reply = chat.items.slice(index + 1)
    if (reply.some(i => i.kind === 'user')) { setWaiting(null); clearTour(false); return }
    const answer = reply.flatMap(i => i.kind === 'text' && !i.sub ? [i.text] : []).join(' ')
    const hash = answer.match(/\]\((#\/[a-z/]*)\)/)?.[1]
    setWaiting(null)
    clearTour(false)
    if (hash && isScreen(hash)) {
      const visited = [...new Set([...seen, hash])]
      setSeen(visited)
      saveTourProgress(visited)
      go(destinations[hash])
    } else flash(t('화면 링크를 받지 못했습니다. 보고 싶은 화면을 다시 물어보세요.', 'No screen link. Ask for a screen again.'))
  }, [chat, waiting, busy, seen])
  useEffect(() => setPracticed(false), [page])
  const selector = action?.selector, result = action?.result
  useEffect(() => {
    setAvailable(false)
    if (!selector || !result || practiced) return
    const check = () => {
      const el = document.querySelector<HTMLElement>(selector)
      setAvailable(!!el?.getClientRects().length && !el.matches(':disabled'))
      if (document.querySelector(result)) setPracticed(true)
    }
    check()
    const watch = new MutationObserver(check)
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded', 'disabled'] })
    document.addEventListener('focusin', check)
    return () => { watch.disconnect(); document.removeEventListener('focusin', check) }
  }, [selector, result, practiced])
  const send = async (message: ChatMessageBody) => {
    if (busy || !agent) return false
    setSending(true)
    try {
      const c = await agentChatsApi.guide({ ...message,
        ...(!id && { start: { model: settings.model, effort: settings.effort, account: settings.account } }),
        tour: { id, visited: seen.filter(isScreen), current: page, hasProject, available, practiced } })
      client.setQueryData(qk.agentChat(c.id), c)
      void client.invalidateQueries({ queryKey: qk.agentChatLists })
      setCreated(c.id)
      const user = [...c.items].reverse().find(i => i.kind === 'user')
      if (user) {
        const turn = c.id + ':' + user.at
        setWaiting(turn)
        saveTourTurn(turn)
      }
      return true
    } finally { setSending(false) }
  }
  const topics: [string, string][] = [
    ['#/start', t('연구 프로젝트가 뭐예요?', 'What is a research project?')],
    ['#/library', t('라이브러리에서 개념노트 만들기', 'Create a concept note in the library')],
    ['#/papers', t('논문 찾기', 'Find papers')],
    ['#/library/study', t('공부할 책 추가하기', 'Add a book to study')],
    ['#/agent', t('에이전트 대화 둘러보기', 'Explore agent conversations')],
    ['#/review', t('수정 검토 둘러보기', 'Explore edit reviews')],
  ]
  const remaining = topics.filter(([hash]) => !seen.includes(hash))
  const suggested = seen.length && chat && prefs?.nextActions !== false ? followUps(chat)?.options : undefined
  const options = remaining.length ? suggested ?? remaining.slice(0, 3).map(([, label]) => label)
    : [t('둘러보기를 마치고 대화 이어가기', 'Finish the tour and keep chatting')]
  return <div className="rs ac-panel agent-tour" data-ui="에이전트 둘러보기">
    <div className="rs-head rs-name ac-panel-head"><b className="rs-name-t">{t('둘러보기', 'Tour')}</b>
      <TextButton onClick={collapse}>{phone ? t('화면 보기', 'View screen') : t('접기', 'Collapse')}</TextButton>
      <TextButton disabled={sending} onClick={() => void finish(false, id)}>{t('끝내기', 'Finish')}</TextButton>
    </div>
    {!busy && action && (available || practiced) && <div className="tour-task">{practiced ? '✓ ' + action.done : action.hint}</div>}
    {!busy && selector && available && !practiced && <GuideMark selectors={[selector]} />}
    {id && <div className="tut-acts"><TextButton disabled={busy} onClick={() => void finish(true, id)}>{t('프로젝트 만들기', 'Create project')}</TextButton></div>}
    <TourActions.Provider value={{ turn: (id ?? '') + ':' + chat?.items.length, options: busy || waiting || !agent ? [] : options,
      onPick: remaining.length ? undefined : () => void finish(false, id) }}>
    {id ? <PanelChat id={id} guideSend={send} onDeleted={() => setCreated(undefined)} onSaved={flash} /> : agent && <>
      <div className="rs-scroll tour-log"><strong>{t('무엇을 해 보고 싶으세요?', 'What would you like to do?')}</strong>
        <p>{t(`${agentName(agent)}와 중앙 대화에서 시작합니다. 둘러보기를 끝내도 여기서 이어서 물어볼 수 있어요.`, `Start in Central with ${agentName(agent)}. Keep chatting after the tour.`)}</p></div>
      <div className="ac-compose"><Composer rid={CENTRAL_RID} agentFixed noTrust keep="side:central"
        settings={{ trust: 'read', agent, model: 'default', effort: 'medium', ...settings }}
        onSettings={v => setSettings(o => ({ ...o, ...v }))} onSubmit={send} placeholder={t('중앙에게 물어보기', 'Ask Central')} /></div>
    </>}
    </TourActions.Provider>
  </div>
}

export function ExampleProject() {
  const [opened, setOpened] = useState(false)
  return <main className="stage full"><section className="pane"><div className="scroll"><div className="page-body landing tour-project">
    <small>{t('예시 프로젝트 · 읽기 전용', 'Example project · Read only')}</small>
    <WidgetBox ui="예시 소개" h1 title={t('소음이 집중력에 영향을 줄까?', 'Does noise affect concentration?')}>
      <p>{t('목표 · 장소에 따라 푼 문제 수가 달라지는 이유를 알아봅니다.', 'Goal · Understand why the number of problems solved changes across locations.')}</p>
    </WidgetBox>
    <WidgetBox ui="예시 노트" title={t('노트', 'Notes')} note="1">
      <Button data-ui="예시 노트 열기" aria-expanded={opened} onClick={() => setOpened(!opened)}>{t('실험 노트', 'Lab note')}</Button>
      {opened && <p>{t('조용한 방에서 평균 8문제, 카페에서 6문제를 풀었다.', 'Participants solved 8 problems on average in a quiet room and 6 at a café.')}</p>}
    </WidgetBox>
    {opened && <WidgetBox ui="예시 기록" title={t('기록', 'Records')}>
      <p><b>{t('질문', 'Question')}</b> · {t('이 차이가 소음 때문일까?', 'Was noise responsible?')}</p>
      <p><b>{t('예시 답변', 'Example reply')}</b> · {t('장소도 달랐어요. 같은 방에서 소리만 바꿔 비교해 보세요.', 'The location also changed. Try varying only the sound in the same room.')}</p>
    </WidgetBox>}
  </div></div></section></main>
}

// 사용자 차례인 대화가 무엇을 기다리는지 한 줄 (11/30 화면 결정 5 C): 대화 목록 줄 아래 옅은 한 줄에 기다리는 카드의 첫 줄을 그대로 보인다.
// 상태 이름은 「사용자 대기」 하나이고(11/30 사용자 결정), 무엇을 기다리는지는 이 줄(화면이 「허락: · 계획: · 질문:」 머리를 붙임)이 보인다
import { askedText, LIBRARY_RID, libraryGuideOf, MY_GUIDE_NAMES, myGuideOfFile } from '@rw/core'
import { APP_RID, type ChatItem, type ChatRow } from '@rw/core/contract/agentChats'
import { COMMON_GUIDE } from '@rw/core/contract/agentGuideCard'

/** 목록 줄에는 한 줄만 보이므로 길게 보내지 않는다 (화면이 말줄임) */
export const WAITING_MAX = 160

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
const cut = (s: string) => (s.length > WAITING_MAX ? `${s.slice(0, WAITING_MAX - 1)}…` : s)
const guideName = (file: string) => { const id = myGuideOfFile(file); return id ? MY_GUIDE_NAMES[id].ko : file === COMMON_GUIDE ? '공통 규칙' : file }
/** 빈 줄 · 마크다운 머리 기호(#, -, *, 1.)를 빼고 처음 글이 있는 줄 */
const firstLine = (s: string) => s.split('\n').map((l) => l.replace(/^\s*(#{1,6}\s+|[-*]\s+|\d+[.)]\s+)/, '').trim()).find(Boolean) ?? ''

/**
 * wait = 행의 wait(보이는 허락 · 계획 카드가 있을 때), asks = 에이전트가 묻고 끝낸 대화.
 * 허락은 명령 · 요약의 첫 줄, 계획은 첫 줄, 물음은 마지막 에이전트 글에서 묻는 문단이나 줄 (core askedText)
 */
export function waitingOf(items: readonly ChatItem[], { wait, asks }: { wait?: ChatRow['wait']; asks?: boolean }): ChatRow['waiting'] {
  if (wait) {
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i]!
      // 시안 카드와 허락 · 계획 카드가 함께 열려 있으면 행의 wait가 고른 쪽 (agentChatsBase.ts rowOf)
      if (it.kind !== 'ask' || it.answer || (wait === 'mockup') !== !!it.mockup) continue
      const text = cut(oneLine(it.plan !== undefined ? firstLine(it.plan) : it.mockup ? it.mockup.files.join(' · ') : firstLine(it.summary)))
      return text ? { kind: it.mockup ? 'mockup' : it.plan !== undefined ? 'plan' : it.questions ? 'question' : 'ask', text } : undefined
    }
    return undefined
  }
  if (!asks) return undefined
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'user') return undefined
    if (it.kind !== 'text' || it.sub) continue
    // 글은 물음이 아닌데 에이전트가 답을 기다린다고 적은 대화(agentWork.ts toldAsks)는 끝 문단을 보인다
    const text = cut(oneLine(askedText(it.text) ?? it.text.trim().split(/\n\s*\n/).at(-1) ?? ''))
    return text ? { kind: 'question', text } : undefined
  }
  return undefined
}

/**
 * 답하지 않은 피드백 카드(12/1, agentFeedbackCard.ts)가 있는 대화의 한 줄: 종류는 있는 값 question을 쓴다.
 * 새 종류를 만들면 옛 버전 기기의 화면이 그 머리 이름을 찾다 깨지고, 넘겨받은 목록의 합치기(routes/chatPlace.ts의 strict 읽기)가 실패한다
 */
export function feedbackCardWaiting(items: readonly ChatItem[], rid?: string): ChatRow['waiting'] {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!
    if (it.kind === 'project' && !it.answer) return { kind: 'question', text: cut(oneLine(`프로젝트를 만들까요? · ${it.proj.title}`)) }
    if (it.kind === 'turns' && !it.answer) return { kind: 'question', text: '대화끼리 더 주고받게 할까요?' }
    if (it.kind === 'confirm' && !it.answer) return { kind: 'question', text: cut(oneLine(`${it.only ? '브랜치만 올릴까요?' : '확정할까요?'} · ${it.repo.name} · ${it.branch}`)) }
    if (it.kind === 'info' && !it.answer) return { kind: 'question', text: cut(oneLine(`프로젝트 정보를 바꿀까요? · ${it.project} · ${it.why}`)) }
    if (it.kind === 'topic' && !it.answer) return { kind: 'question', text: cut(oneLine(`주제를 바꿀까요? · ${it.project} › ${it.now.title} · ${it.why}`)) }
    if (it.kind === 'setting' && !it.answer) return { kind: 'question', text: cut(oneLine(`${it.screen ? '설정 화면을 열까요?' : '설정을 변경할까요?'} · ${it.name.ko} · ${it.why}`)) }
    if (it.kind === 'canon' && !it.answer) return { kind: 'question', text: cut(oneLine(`정본으로 옮길까요? · ${it.project} › ${it.title}`)) }
    if (it.kind === 'newtask' && !it.answer) return { kind: 'question', text: cut(oneLine(`작업을 만들까요? · ${it.project} › ${it.draft.title}`)) }
    if (it.kind === 'study' && it.note && !it.answer) return { kind: 'question', text: cut(oneLine(`지식에 넣을 노트를 읽어 주세요 · 공부 › ${it.title}`)) }
    if (it.kind === 'study' && !it.answer) return { kind: 'question', text: cut(oneLine(`${it.book ? '목차에 적용할까요?' : '이대로 만들까요?'} · 공부 › ${it.title} · ${it.why}`)) }
    if (it.kind === 'env' && !it.answer) return { kind: 'question', text: cut(oneLine(`${it.want === 'site' ? '이 사이트에 접속해도 될까요?' : it.want === 'read' ? '이 폴더를 읽어도 될까요?' : '이 폴더를 읽고 수정해도 될까요?'} · ${it.place} · ${it.why}`)) }
    if (it.kind === 'account' && !it.answer && !it.later) return { kind: 'question', text: cut(oneLine(`이 대화를 돈 드는 계정으로 바꿀까요? · ${it.to.name} · ${it.why}`)) }
    if (it.kind === 'outside' && !it.answer) return { kind: 'question', text: cut(oneLine(`앱 밖 에이전트의 말로 ${it.open ? '새 대화를 열까요?' : '다른 대화에 전할까요?'} · ${it.text}`)) }
    if (it.kind === 'propose' && !it.answer) return { kind: 'question', text: cut(oneLine(`${it.what === 'review' ? '검토할까요?' : '토론할까요?'} · ${it.q ?? it.why}`)) }
    if (it.kind === 'send' && !it.answer) return { kind: 'question', text: cut(oneLine(`프로젝트로 보낼까요? · ${it.send.title} · ${firstLine(it.send.text)}`)) }
    if (it.kind === 'guide' && !it.answer) return { kind: 'question', text: cut(oneLine(`${(rid === LIBRARY_RID && libraryGuideOf(it.guide.file)?.askKo) || (it.guide.fresh === 'decision' ? '새 결정을 남길까요?' : it.guide.fresh ? '새 규칙을 만들까요?' : rid === APP_RID ? '앱 문서를 바꿀까요?' : '지침을 바꿀까요?')} · ${(rid === LIBRARY_RID && libraryGuideOf(it.guide.file)?.ko) || guideName(it.guide.file)}`)) }
    if (it.kind === 'accept' && !it.answer) return { kind: 'question', text: cut(oneLine(`피드백으로 받을까요? · 보고 ${it.reports.length}건 · ${it.reports[0]?.what ?? ''}`)) }
    if (it.kind !== 'feedback' || it.answer) continue
    return { kind: 'question', text: cut(oneLine(`피드백으로 올릴까요? · ${it.fb.target} · ${firstLine(it.fb.text)}`)) }
  }
  return undefined
}

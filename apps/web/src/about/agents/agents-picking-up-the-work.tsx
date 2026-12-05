import { c } from '../code'
import type { AboutSection } from '../types'

// 소개 › agents › 에이전트가 이어받기. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs(이 절을 고친 PR)는 ko에만 적는다.

export const ko: AboutSection = {
  title: '에이전트가 이어받기', prs: [322, 324],
  items: [
    { text: <>앱이 각 프로젝트의 {c('workbench/STATUS.md')}에 요약(정본 위치, 작업 목록, 원고와 마지막 컴파일, 최근 7일)을 씁니다. 에이전트는 이것을 먼저 읽습니다. 정본은 아닙니다.</> },
    { text: <>종결 조건이 있는 지시의 규칙은 {c('docs/agent-delegated-work.md')} 하나이고, 각 {c('STATUS.md')} 머리의 안내 줄 하나가 그것을 가리킵니다. 결과를 만든 에이전트는 자기 결과를 승인하지 않습니다.</> },
    { text: <>앱 없이도 {c('pnpm agent:status <연구 저장소 폴더>')}로 같은 요약(할 일 · 질문 · 지시 · 검토 대기 · 최근 기록)을 봅니다.</> },
    { text: <><b>앱 소개 건네기</b>(11/27): 이 소개가 앱의 정본이라 에이전트가 기능을 고치거나 쓰기 전에 그 절을 읽게 합니다. 앱 밖 에이전트는 MCP {c('about')} 도구로, 저장소에서는 {c('pnpm agent:about <파일 · 절>')}로 고칠 파일을 구현으로 적은 절(요약 · 지금 동작 · 지킬 것 · 결정 · 구현 파일)을 받습니다. 앱 고치기 대화는 에이전트가 파일을 읽거나 고치면 앱이 그 파일의 절 요약과 지킬 것을 한 번씩 덧붙여 건넵니다. 아직 {c('.md')}로 옮긴 절만 건네고, 쓸모는 실험으로 지켜봅니다.</> },
    { text: <><b>상태 알리기</b>(10/30): 설정 › 에이전트 › 에이전트 도구와 연결에서 켜면 터미널에서 도는 Claude Code · Codex가 일하는 중 · 나를 기다림 · 차례 끝남을 앱에 알립니다. 앱 MCP를 부르지 않는 세션도 그 아래 「터미널 세션」에 프로젝트 이름과 함께 보이고(최근 12시간), 허락을 기다리면 그 말도 보입니다. 켜면 앱이 {c('~/.claude/settings.json')}의 훅과 {c('~/.codex/config.toml')}의 notify에 한 줄씩 넣고, 끄면 그 줄만 뺍니다(Codex에 원래 notify가 있으면 그것도 함께 부르고, 끄면 되돌림). 앱 안 대화는 여기에 오지 않습니다.</> },
    { text: <>폰 · iPad에서는 따로 된 앱 없이 이 웹 화면을 엽니다: 설정 › 고급 › 폰에서 보기의 주소(QR)로 연 화면을 홈 화면에 더하면 앱처럼 열리고({c('apps/web/public/manifest.webmanifest')}), 기록도 앱 서버의 API로 읽고 씁니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Agents picking up the work',
  items: [
    { text: <>The app writes a summary (where the sources of truth are, task list, manuscript and last compile, last 7 days) to each project's {c('workbench/STATUS.md')}. Agents read this first. It is not a source of truth.</> },
    { text: <>The rules for instructions with completion criteria are in one file, {c('docs/agent-delegated-work.md')}, and one of the note lines at the head of each {c('STATUS.md')} points to it. The agent that produced a result does not approve its own result.</> },
    { text: <>Without the app, {c('pnpm agent:status <research repository folder>')} shows the same summary (to-dos · questions · instructions · awaiting review · recent records).</> },
    { text: <><b>Handing agents the About pages</b> (11/27): these pages are the app's source of truth, so agents read the section of a feature before changing or using it. Agents outside the app get it from the MCP {c('about')} tool, and in the repository from {c('pnpm agent:about <file · section>')}: the sections whose implementation covers that file (summary · how it works · keep · decisions · files). In a Fix-the-app conversation, when the agent reads or edits a file, the app adds that file's section summary and keep list once. Only sections already moved to {c('.md')} are handed over, and whether it helps is watched as an experiment.</> },
    { text: <><b>Status reports</b> (10/30): turn them on in Settings › Agents › Agent tools and connections and Claude Code · Codex running in a terminal tell the app when they are working, waiting for you, or done with a turn. Sessions that never call the app MCP show under "Terminal sessions" with the project name (last 12 hours), along with what they are waiting for. Turning it on adds one line each to the hooks in {c('~/.claude/settings.json')} and the notify in {c('~/.codex/config.toml')}; turning it off removes only those lines (an existing Codex notify is still called, and restored when turned off). Conversations inside the app do not show here.</> },
    { text: <>On a phone or iPad there is no separate app; you open this web screen: open the address (QR) from Settings › Advanced › On your phone and add it to the home screen to open it like an app ({c('apps/web/public/manifest.webmanifest')}), and records are read and written through the app server's API.</> },
  ],
}

import { ExperimentsTable } from '../../ResearchTables'
import { c } from '../code'
import type { AboutSection } from '../types'

// 소개 › research › 실험과 판정. 한국어(ko)와 영어(en)는 같은 모양으로 함께 고치고, prs는 ko에만 적는다(조각 about/prs/<번호>.json).

export const ko: AboutSection = {
  title: '실험과 판정', id: 'experiments',
  figure: <ExperimentsTable />,
  items: [
    { text: <>실험마다 <b>왜 두는지 · 무엇으로 효과를 잴지 · 다시 볼 날</b>을 적습니다. 다시 볼 날이 되면 앱이 알리고, 사용자가 유지 · 보류 · 되돌림을 정합니다(2026-11-27 사용자 결정 "해 보고 좋으면 유지, 별로면 기록을 남기고 되돌린다"). 쪽 이름은 12/1에 「연구 중인 기능과 실험」에서 「실험」으로 바꿨습니다(사용자 결정: 연구 작업대에서 「연구」가 겹치고, 해 보고 안 좋으면 되돌릴 것들이라).</> },
    { text: <><b>다시 볼 날</b>(12/1 사용자 결정): 그날이 된 줄(지켜보는 실험과, 결정을 기다리는 실험 · 규칙)은 알림 종의 <b>새 소식</b>에 한 줄이 뜹니다: 곳 「앱 개발」 · 종류 「실험」(규칙이면 「규칙」) · 「다시 볼 때가 됐습니다 · 줄 이름」. 누르면 이 표의 그 줄이 펼쳐집니다. 주황 수에 들지 않고 배너도 없으며, 다른 소식처럼 읽으면(모두 읽음 포함) 빠집니다. 지켜보는 실험 줄은 펼친 자리에서 「그대로 두기」 · 「나중에 다시」(2주 뒤에 다시 알림)를 고르고, 그만두는 것은 에이전트에게 말로 정합니다(11/29). 답하면 그 날의 알림은 다시 뜨지 않고, 에이전트가 다음 규칙 점검에서 다시 볼 날을 옮깁니다. 내려받은 앱(목록 없음)과 답을 적을 피드백 폴더가 없는 앱에서는 알리지 않습니다.</> },
    { text: <><b>판정</b>: 지켜봄(쓰면서 재는 중) · 유지 · 보류(사용자가 멈춤, 알리지 않음) · 되돌림 · 결정 필요. 결정 필요이고 답이 없는 줄만 주황이며 알림 「답할 것」에도 뜹니다. 답은 알림이 아니라 이 표에서 합니다.</> },
    { text: <><b>울타리</b>: 화면 · 서버 곳곳에 걸린 실험(지금은 흐름 · 소개 건네기 · 에이전트 제안)은 그 기능이 가진 파일과, 그 파일을 불러도 되는 바깥 자리(이음매)를 목록에 적습니다. 검사({c('pnpm test')})가 새 자리에서 부르는 것을 막아, 끄거나 지울 때 고칠 곳이 늘 그 목록과 같습니다. 이 검사는 날짜를 보지 않습니다: 다시 볼 날이 지나도 PR을 막지 않고, 실험 단계는 설정 › 기능의 태그(실험 · 베타)로만 보이며 남길지는 사용자가 말로 정합니다(2026-11-29 사용자 결정, 그 전에는 지나면 실패). 실험이 아닌 기본 확장도 끌 수 있게 가를 때는 같은 울타리를 둡니다: 지금은 피드백이고, 그 줄은 에이전트 규칙 표에 있습니다(2026-11-30).</> },
    { text: <>되돌린 실험은 지우지 않고 표 아래 「되돌리거나 없앤 것」에 이유와 함께 접어 둡니다. 같은 시도를 다시 할 때 근거가 됩니다.</> },
    { text: <>목록의 정본은 앱 저장소의 {c('docs/rules/registry.json')} 하나이고(에이전트 규칙과 같은 파일, 갈래 {c('experiment')}), 더하거나 바꾸는 일은 PR로 합니다. 줄마다 영어 글({c('en')})도 함께 적어, 영어 화면에서는 이 표 · 알림 종 · 홈 달력이 그 글을 보입니다(12/2). 기능의 설명은 그 화면의 절(예: 프로젝트 화면 › 흐름)에 있습니다.</> },
  ],
}

export const en: AboutSection = {
  title: 'Experiments and verdicts', id: 'experiments',
  figure: <ExperimentsTable />,
  items: [
    { text: <>Each experiment records <b>why it exists, how its effect is gauged, and a review date</b>. On the review date the app tells you, and you decide to keep, hold or revert it (user decision 2026-11-27: "try it; keep it if it helps, otherwise write down why and revert"). On 12/1 the page was renamed from "Features under research" to "Experiments" (user decision: "research" repeats the workbench's own name, and these are things to revert if they do not work).</> },
    { text: <><b>Review dates</b> (user decision 12/1): a row whose date has come (an experiment being watched, or an experiment or rule waiting for a decision) gets one line under <b>New</b> in the bell: place "App fixes", kind "Experiment" (or "Rule"), "Time to revisit · row name". Clicking it opens that row in this table. It is not counted in the orange number and shows no banner; like other news it leaves once read (including Mark all read). On a watched experiment's row you pick "Leave as is" or "Later" (reminds you again in two weeks); stopping it is decided by telling an agent (11/29). Once you answer, that date's line does not come back, and an agent moves the review date at the next rules review. Nothing is shown in a downloaded app (no list) or when there is no feedback folder to save answers in.</> },
    { text: <><b>Verdicts</b>: Watching (being measured in use) · Keep · On hold (you paused it; no reminders) · Reverted · Needs decision. Only an unanswered Needs decision row is orange, and it also shows under "To answer" in the bell. You answer in this table, not in the bell.</> },
    { text: <><b>Fence</b>: an experiment wired into screens and the server (for now Flow, handing agents the About pages, and agent proposals) lists the files it owns and the outside spots allowed to call them (seams). A check ({c('pnpm test')}) blocks calls from any new spot, so the places to change when turning it off or removing it always match that list. The check does not look at dates: a passed review date blocks no PR, an experimental stage shows only as a tag in Settings › Features (Experiment or Beta), and you decide in words whether to keep it (user decision 2026-11-29; before that it failed once the date passed). A default extension that is not an experiment gets the same fence when it is being made switchable: for now Feedback, whose row is in the agent rules table (2026-11-30).</> },
    { text: <>A reverted experiment is not deleted: it stays folded under "Reverted or removed" below the table with its reason, as grounds if the same idea comes back.</> },
    { text: <>The single source is {c('docs/rules/registry.json')} in the app repository (the same file as the agent rules, kind {c('experiment')}); additions and changes go through a PR. Each row also carries English text ({c('en')}), which this table, the notice bell and the Home calendar show in English (12/2). Each feature is described in its screen's section (for example Project screen › Flow).</> },
  ],
}

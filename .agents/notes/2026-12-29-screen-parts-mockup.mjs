// 명세 176의 시안: 예제 앱(127.0.0.1:8199)의 실제 대화 화면에 카드 하나를 얹어 찍는다. 만든 화면은 apps/web/src/AgentScreenCard.tsx다.
// 저장소 맨 위에서: node .agents/notes/2026-12-29-screen-parts-mockup.mjs <대화 id> <그림 폴더> <예제 프로젝트의 workbench 폴더/>
import { createRequire } from 'node:module'
import fs from 'node:fs'
const { chromium } = createRequire(new URL('../../scripts/shots/x.mjs', import.meta.url))('playwright-core')
const [id, out, S] = process.argv.slice(2)
const uri = (f) => 'data:image/svg+xml;base64,' + fs.readFileSync(S + f).toString('base64')
const parts = uri('notes/kempe-recoloring/parts.svg'), swaps = uri('outputs/2026-12-01-color-swaps/색 바꾸기 횟수 그림.svg')
const T = '2026-12-02T10:00:00.000Z', M = '@@카드'
const src = '[켐페 사슬로 다시 칠하기](#/r/sample-research/notes/kempe-recoloring)'
const pages = {
  '1-설명': { ask: '켐페 사슬로 다섯 색 정리를 증명하는 방법을 화면으로 설명해 줘', say: '세 단계로 나눴습니다. 그림은 노트에 있는 것입니다.', title: '켐페 사슬로 다시 칠하기', at: '3 / 3', img: parts, note: true, w: 560,
    md: `**두 사슬은 함께 이어질 수 없다**\n\n- $v_1$에서 색 1과 3만 따라간 사슬 $K_{13}$이 $v_3$에 닿으면, 이 사슬과 $v$가 닫힌 곡선을 만든다.\n- 평면에서는 $v_2$와 $v_4$가 그 곡선의 안과 밖으로 갈린다. 그래서 $K_{24}$는 $v_2$에서 $v_4$로 이어지지 못한다.\n- $v_2$ 쪽 사슬의 색 2와 4를 바꾸면 $v$의 이웃에서 색 2가 사라지고, $v$를 색 2로 칠한다.`, foot: src },
  '2-작업물': { ask: '이번 주에 만든 작업물을 회의에서 보여 줄 차례로 넘겨 보게 해 줘', say: '작업물 세 개를 차례로 놓았습니다. 새 파일은 만들지 않았습니다.', title: '이번 주 작업물', at: '1 / 3', img: swaps, w: 480,
    md: `**차수가 커질수록 사슬을 더 자주 바꾼다**\n\n차수 4에서는 평균 8번, 차수 5에서는 평균 12번 바꿨다. 평면 그래프 318개의 평균이다.`, foot: '[색 바꾸기 횟수 그림.svg](#/r/sample-research/outputs/2026-12-01-color-swaps)' },
  '3-문제': { ask: '3장에서 배운 것을 문제로 내 줘', say: '3장의 학습 목표에서 세 문제를 냈습니다.', title: '문제 · Kempe chains and the five color theorem', at: '2 / 3', quiz: true,
    md: `**차수 5인 꼭짓점을 네 색으로 칠할 때, 다섯 색 정리의 논증은 왜 그대로 통하지 않는가?**\n\n@@답\n\n두 사슬은 서로 엇갈릴 수 있다. 하나를 바꾸면 다른 사슬의 모양이 달라져, 두 색을 함께 비운다고 말할 수 없다. 1번은 틀린 말이다. 평면 그래프에는 차수 5 이하인 꼭짓점이 늘 있다.`, foot: src },
}
const opts = ['평면 그래프에 차수 5 이하인 꼭짓점이 없을 수 있어서', '한 사슬을 바꾸면 다른 사슬이 달라질 수 있어서', '사슬 하나를 바꾸면 이웃한 두 꼭짓점의 색이 같아져서']
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
for (const [name, c] of Object.entries(pages)) {
  const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  await p.addInitScript(() => localStorage.setItem('rw-ui', JSON.stringify({ language: 'ko' })))
  await p.route((u) => u.pathname.endsWith('/agent-chats/' + id), async (r) => { const res = await r.fetch(); const j = await res.json(); await r.fulfill({ response: res, json: { ...j, chat: { ...j.chat, title: c.title, archived: false, state: 'done', wait: undefined, items: [{ kind: 'user', at: T, text: c.ask }, { kind: 'text', at: T, text: `${c.say}\n\n${M}\n\n${c.md}\n\n@@끝\n\n${c.foot}` }, { kind: 'result', at: T, ok: true, seconds: 9 }] } } }) })
  await p.goto('http://127.0.0.1:8199/#/agent/' + id); await p.waitForSelector('.ac-bubble'); await p.waitForTimeout(1500)
  await p.addStyleTag({ content: '.sandbox-bar{display:none}' })
  await p.evaluate((x) => { for (const e of document.querySelectorAll('.label')) if (e.textContent === '켐페 사슬을 그림으로 설명해 줘') e.textContent = x }, c.title)
  await p.evaluate(({ c, opts, M }) => {
    const box = document.querySelector('.ac-bubble'), memo = box.querySelector('.memo-text')
    box.style.width = '100%'
    const kids = [...memo.children], i = kids.findIndex((x) => x.textContent.trim() === M), e = kids.findIndex((x) => x.textContent.trim() === '@@끝')
    const card = document.createElement('article'); card.className = 'kcard'; card.style.cssText = 'margin-top:var(--sp-3)'
    const ic = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
    card.innerHTML = `<div class="kcard-top"><span class="kcard-label"><span class="kcard-name">${c.title}</span></span><span class="kcard-pager"><button class="icon-btn sm">‹</button><span class="mono">${c.at}</span><button class="icon-btn sm"${c.at[0] === c.at.at(-1) ? ' disabled' : ''}>›</button></span><button class="icon-btn sm" aria-label="크게 보기">${ic('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>')}</button></div><div class="kcard-body"><div class="memo-text"></div></div><div class="kcard-bot"><div style="display:flex;align-items:center;gap:var(--sp-2);width:100%"><span>${c.img && !c.note ? '작업물' : '근거'}</span><span class="src"></span></div></div>`
    const body = card.querySelector('.memo-text')
    if (c.img) { const f = document.createElement('div'); f.style.cssText = 'display:flex;justify-content:center;padding:var(--sp-3) 0'; f.innerHTML = `<img src="${c.img}" style="width:${c.w}px;max-width:100%">`; body.append(f) }
    for (const k of kids.slice(i + 1, e)) {
      if (k.textContent.trim() !== '@@답') { body.append(k); continue }
      const l = document.createElement('div'); l.className = 'ac-q'; l.innerHTML = `<div class="kcard-opts ac-choices">${opts.map((o, n) => `<button class="ac-choice ac-q-opt${n === 0 ? ' on' : ''}"><b class="mono">${n + 1}</b><span class="ac-q-opt-text"><span>${o}</span></span>${n === 0 ? '<span class="tag">내 답</span>' : n === 1 ? '<span class="tag strong">정답</span>' : ''}</button>`).join('')}</div>`
      l.style.margin = 'var(--sp-2) 0 var(--sp-3)'; body.append(l)
    }
    card.querySelector('.src').append(...kids[e + 1].childNodes)
    kids.slice(i).forEach((k) => { if (!body.contains(k)) k.remove() })
    if (c.quiz) card.querySelector('.kcard-bot > div').insertAdjacentHTML('beforeend', '<button class="btn sm" style="margin-left:auto">대화에 첨부</button>')
    memo.append(card)
  }, { c, opts, M })
  await p.waitForTimeout(400)
  await p.screenshot({ path: `${out}/${name}.png` }); await p.close()
}
await b.close()

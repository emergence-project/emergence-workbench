{
const $=s=>document.querySelector(s)
// 요약의 상태와 한 문장 · 핵심 그림. 그림은 작업마다 에이전트가 부품에서 고른다고 본다
const M={
pri:{g:'none',h:'두 주 동안 움직임 없음',s:'c = 41이 눈에 띄게 많다. 까닭은 아직 모른다.',ask:['이 작업을 계속할까요?','계속하기','미루기'],ft:'c마다 센 소수의 수',f:()=>priFig()},
math:{g:'blocked',h:'막힘',s:'보조정리 넷 가운데 셋을 확인했다. 남은 하나에서 세 번 막혔다.',ask:['다른 방법으로 계속할까요?','다른 방법으로 계속','멈추기'],ft:'증명의 줄기',f:()=>`<ol class="stem">${[['간선은 많아야 3n − 6개다','Lean 확인',''],['차수가 5 이하인 꼭짓점이 늘 있다','Lean 확인',''],['여섯 색이면 칠할 수 있다','Lean 확인',''],['두 색 사슬은 서로 가로지르지 못한다','옮기는 중 · 세 번 막힘','w'],['다섯 색으로 칠할 수 있다','위의 넷이 끝나면 시작','n']].map(([t,s,k])=>`<li class="${k}"><div><p><b>${t}</b></p><p class="muted">${s}</p></div></li>`).join('')}</ol>`},
mat:{g:'in-progress',h:'순조로움',s:'대칭을 하나씩 깨면 띠틈이 열린다. 둘을 함께 깬 경우만 남았다.',ask:['k점 수를 줄이는 일을 새 작업으로 뗄까요?','새 작업으로 떼기','여기서 계속'],ft:'대칭마다 달라진 것',f:()=>`<table><thead><tr><th>깬 대칭</th><th>띠틈</th><th>천 수의 크기</th></tr></thead><tbody><tr><td>없음</td><td>0</td><td>정할 수 없음</td></tr><tr><td>부격자</td><td>2m</td><td>0</td></tr><tr><td>시간 되돌림</td><td>6√3 t₂</td><td>1</td></tr><tr><td>둘 다</td><td>m = 3√3 t₂에서 닫힘</td><td class="muted">아직 모름</td></tr></tbody></table>`},
kp:{g:'solved',h:'목표에 닿음',s:'k점 320개로 오차 0.0001t 아래에 들었다. 목표는 1,000개였다.',ask:['점검하고 작업을 끝낼까요?','점검하기','나중에'],ft:'k점 수와 오차',f:()=>kpFig()}}
const RG={'됨':'solved','안 됨':'stopped','모름':'none'}
let ex='math',more=false
const st=(g,t)=>`<span class="st"><span class="g ${g}"></span>${t}</span>`,nt=n=>`<button class="a muted" data-t="노트가 오른쪽에 열립니다 (시안)">노트 ${n} ›</button>`
const todo=x=>`<ul class="tk-list">${x.todo.map((t,i)=>`<li><label><input type="checkbox"><span>${t} ${i?'':'<span class="tag">다음</span>'}</span></label></li>`).join('')}</ul>`
const ask=m=>`<div class="ask"><p><span class="muted">점검 제안</span> <b>${m.ask[0]}</b></p><button class="btn primary sm" data-t="${m.ask[1]} (시안)">${m.ask[1]}</button><button class="btn sm" data-t="${m.ask[2]} (시안)">${m.ask[2]}</button></div>`
const sum=m=>`<div class="sum">${st(m.g,m.h)}<p>${m.s}</p></div>`
const A=(x,m)=>{const t=more?x.tries:x.tries.slice(0,3),r=x.tries.length-t.length
return `<div class="bd"><div class="bc">${sum(m)}${ask(m)}</div><div class="bc kf"><h3>${m.ft}</h3>${m.f()}</div>
<div class="tk-two"><div class="bc"><h3>지금 하는 시도</h3>${x.cur?`<p><b>${x.cur.t}</b> ${nt(x.cur.to.length)}</p>`:'<p>하고 있는 시도가 없습니다.</p>'}<h3>풀고 있는 문제</h3>${x.open.map(p=>`<p><b>${p.q}</b></p>`).join('')}</div><div class="bc"><h3>할 일 <span class="count">${x.todo.length}</span></h3>${todo(x)}</div></div>
<div class="bc past"><h3>지난 시도 <span class="count">${x.tries.length}</span></h3><ul class="tr">${t.map(t=>`<li>${st(RG[t.r],t.r)}<div><b>${t.t}</b><p>${t.why} ${nt(t.to.length)}</p></div><span class="d">${t.d}</span></li>`).join('')}</ul>${r?`<div><button class="a muted" data-more>${r}개 더 보기</button></div>`:''}</div></div>`}
const B=(x,m)=>`<div class="bc" style="padding:0 0 var(--sp-3);font-size:var(--fs-sm)">${sum(m)}${ask(m)}</div><div class="kb"><div><h3>할 일 <span class="count">${x.todo.length}</span></h3>${x.todo.map(t=>`<div class="kc">${t}</div>`).join('')}</div>
<div><h3>하는 중 <span class="count">${x.cur?1:0}</span></h3>${x.cur?`<div class="kc"><b>${x.cur.t}</b><p>${nt(x.cur.to.length)}</p></div>`:'<p class="muted" style="margin:0">하고 있는 시도가 없습니다.</p>'}<h3>풀고 있는 문제 <span class="count">${x.open.length}</span></h3>${x.open.map(p=>`<div class="kc">${p.q}</div>`).join('')}</div>
<div><h3>끝난 시도 <span class="count">${x.tries.length}</span></h3>${x.tries.map(t=>`<div class="kc">${st(RG[t.r],t.r)}<div><b>${t.t}</b></div><p>${t.why}</p></div>`).join('')}</div></div>`
const C=(x,m)=>`<ol class="tl"><li><span class="d">다음</span><span class="g none"></span><div><b>${x.todo[0]}</b>${x.todo.length>1?`<p>그 뒤에 할 일 ${x.todo.length-1}개</p>`:''}</div></li>
<li><span class="d">지금</span><span class="g ${m.g}"></span><div class="now"><b>${x.cur?x.cur.t:'하고 있는 시도가 없습니다'}</b><p>${m.h}. ${m.s}</p>${ask(m)}</div></li>
${x.tries.map(t=>`<li><span class="d">${t.d}</span><span class="g ${RG[t.r]}"></span><div><b>${t.t}</b> <span class="tag">${t.r}</span><p>${t.why} ${nt(t.to.length)}</p></div></li>`).join('')}</ol>`
const D=(x,m)=>`<div class="bc" style="padding:0 0 var(--sp-3);font-size:var(--fs-sm)">${sum(m)}${ask(m)}</div><table class="bt"><thead><tr><th>결과</th><th>시도</th><th class="n">이유</th><th class="r">날짜</th></tr></thead><tbody>
${x.cur?`<tr class="on"><td>${st('in-progress','하는 중')}</td><td><b>${x.cur.t}</b></td><td class="n">${x.open[0].q}</td><td class="r muted">지금</td></tr>`:''}${x.tries.map(t=>`<tr><td>${st(RG[t.r],t.r)}</td><td><b>${t.t}</b><p class="m">${t.why}</p><p>${nt(t.to.length)}</p></td><td class="n">${t.why}</td><td class="r muted">${t.d}</td></tr>`).join('')}${x.todo.map(t=>`<tr><td>${st('none','할 일')}</td><td>${t}</td><td class="n"></td><td></td></tr>`).join('')}</tbody></table>`
const L=[['A안. 요약과 핵심 그림',A,'결론 한 문장과 그림이 먼저 보입니다. 그림 한 칸은 에이전트가 작업에 맞춰 고릅니다. 대신 판이 가장 깁니다.'],['B안. 세 칸 게시판',B,'할 일이 어디까지 갔는지 익숙한 모양으로 보입니다. 대신 칸이 좁아 이유가 길어지고, 결론이 덜 드러납니다.'],['C안. 시간 줄기',C,'무엇을 해 보고 왜 다음으로 갔는지 순서대로 읽힙니다. 대신 할 일과 문제를 한눈에 보기 어렵습니다.'],['D안. 결과표',D,'가장 짧고, 됨과 안 됨을 견주기 쉽습니다. 대신 그림이 없고, 할 일이 맨 아래로 내려갑니다.']]
const draw=()=>{const x=EX[ex],m=M[ex];document.querySelectorAll('[data-ex]').forEach(b=>{b.classList.toggle('on',b.dataset.ex==ex);b.setAttribute('aria-pressed',b.dataset.ex==ex)})
$('#cs').innerHTML=`<p class="lead">예시 작업: <b>${x.title}</b></p>`+L.map(([t,f,w])=>`<section class="cand"><h2>${t}</h2><p class="why">${w}</p>${f(x,m)}</section>`).join('')}
let tm
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset
if(d.ex){ex=d.ex;more=false;draw()}else if('more' in d){more=true;draw()}else if(d.t){const t=$('#toast');t.textContent=d.t;t.classList.add('show');clearTimeout(tm);tm=setTimeout(()=>t.classList.remove('show'),1800)}})
draw()
}

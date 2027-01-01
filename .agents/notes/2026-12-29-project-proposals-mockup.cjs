// 명세 164 PR 2의 시안(승인 전): 예제 앱의 실제 화면에 앱의 클래스로 「제안」을 넣고 전체 화면을 찍는다.
// 쓰는 법: 예제 앱을 8199에 켜고 scripts/shots/task-list.mjs의 seedTaskList로 작업을 넣은 뒤, node <이 파일> <그림 폴더>
const {chromium}=require('playwright');const OUT=process.argv[2]
const CSS=`
.doc-card .kcard-pv{height:auto;max-height:none}
.tpx>.sec-head{padding-inline:var(--sp-4);margin:var(--sp-4) 0 var(--sp-3)}
.td-sec.tpx{margin:0}.td-sec.tpx>.sec-head{padding:0;margin:0}
.tpx-pv{height:184px;box-sizing:border-box;padding:var(--sp-3);display:flex;flex-direction:column;gap:var(--sp-2);font-size:var(--fs-sm);line-height:1.5}
.tpx-pv p{margin:0}.tpx-pv .tpx-n{margin-top:auto;font-size:var(--fs-xs)}
.tpx .kcard-top>.kcard-m{flex:0 1 auto}
@media(max-width:760px){.tpx>.sec-head{padding-inline:0}.tpx .kcard-m{display:none}}

.tpx-c{margin-left:auto;font-size:var(--fs-sm);color:var(--text-3)}.ph-tasks>.segmented{align-self:flex-start;margin-bottom:var(--sp-3)}.tpx-ph{margin-bottom:var(--sp-3)}

.tpx{margin:var(--sp-3) 0 var(--sp-1)}
.tpx .kcard:not(.is-open) .pb-facts{gap:2px var(--sp-4)}
.tpx-out .tag{flex:none}
.tpx .tpx-list>.record-done-fold>summary{padding-inline:0}
.tpx>summary{font-size:var(--fs-sm);color:var(--text-2)}
.tpx-list{display:flex;flex-direction:column;gap:var(--sp-2);padding-inline:var(--sp-4)}
.tpx .kcard{padding:var(--sp-3) var(--sp-4)}
.tpx .kcard-title{font-size:var(--fs-md);font-weight:var(--fw-medium);white-space:normal;flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.tpx-chev{color:var(--text-3);transition:none}
.tpx .is-open .tpx-chev{transform:rotate(90deg)}
.tpx .pb-facts{grid-template-columns:5.5em minmax(0,1fr);line-height:1.6}
.tpx .is-open .pb-facts{gap:var(--sp-3) var(--sp-4);margin-top:var(--sp-1)}
.tpx .pb-facts dt{color:var(--text-3)}
.tpx-bot{margin-top:var(--sp-3);padding-top:var(--sp-3);border-top:1px solid var(--line)}
.tpx-more{align-self:flex-start;padding:var(--sp-1) 0}
.tpx-no{flex:1 1 16em;min-width:0}
.tpx .kcard-top{align-items:flex-start}
.tpx-no input{font-size:var(--fs-sm);width:100%;box-sizing:border-box}
.tpx-out{display:flex;flex-direction:column}
.tpx-out .record-item{align-items:center;height:auto;padding-block:var(--sp-2)}
.tpx-out .tpx-t{flex:0 1 auto;min-width:0}
.tpx-out .tpx-why{flex:1 1 0;min-width:0;color:var(--text-3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tpx-menu{position:absolute;z-index:30}
@media(max-width:760px){.tpx{margin-top:0}.tpx>summary,.tpx-list{padding-inline:0}.tpx .pb-facts{grid-template-columns:minmax(0,1fr)}.tpx-bot .sp{flex-basis:100%;height:0}.tpx-bot .td-acts{margin-left:auto}.tpx-out .record-item{flex-wrap:wrap}.tpx-out .tpx-why{flex-basis:100%;order:9;white-space:normal}}
`
const P=[
 {t:'이웃 다섯이 두 색을 나눠 가질 때도 사슬 논증이 되는지 가르기',e:'빠진 경우 하나가 채워지거나, 논증이 깨지는 그래프 하나를 얻는다.',f:'꼭짓점 9개 이하에서 그런 이웃을 가진 그래프를 세어 본다. 몇 분이면 끝난다.',
  ev:[['노트','Kempe 사슬의 바꾸기 순서','3절이 이 경우를 「비슷하다」고만 적고 넘어간다'],['작업','차수 5 꼭짓점의 경우 나누기','다섯 색이 모두 다를 때만 확인했다'],['문헌','Heawood 1890','두 사슬이 만나는 예를 준다']],
  d:'나눈 경우의 표에 빈 칸이 없고, 경우마다 예나 증명이 있다.'},
 {t:'바꾸기 횟수의 한계를 차수로 다시 적기',e:'지금 한계보다 네 배쯤 작은 한계가 나올 수 있다.',f:'이미 있는 그래프 1,000개의 결과를 가장 큰 차수로 묶어 본다.'},
 {t:'다섯 색 확인을 꼭짓점 13개까지 넓힐지 비용부터 재기',e:'넓힐 값이 있는지, 계산이 하루 안에 끝나는지 안다.',f:'꼭짓점 13개 그래프의 1%만 돌려 시간을 잰다.'},
]
const HOME=['차수 5 꼭짓점의 경우 나누기','Kempe 바꾸기 횟수 수치 확인',null,'네 색 Kempe 논증의 반례 찾기']
const facts=(p)=>`<dt>기대하는 것</dt><dd>${p.e}</dd><dt>첫 확인</dt><dd>${p.f}</dd>`
const card=(p,mode,home)=>{const H=home?`<span class="kcard-m">${home}</span>`:''
 if(!mode) return `<article class="kcard is-link" role="button"><div class="kcard-top"><span class="kcard-title">${p.t}</span>${H}<span class="tpx-chev">›</span></div><dl class="pb-facts">${facts(p)}</dl></article>`
 const acts=mode==='no'?`<span class="tpx-no"><input class="td-in" placeholder="쓰지 않는 까닭 (비워도 됩니다)" value="지금 방법으로도 이 경우는 다룰 수 있다"></span><span class="td-acts"><button class="btn ghost">취소</button><button class="btn">쓰지 않기</button></span>`
  :`<span class="muted">__LOGO__</span><span class="muted">12/29</span><button class="a">나온 대화 ›</button><span class="sp"></span><span class="td-acts"><button class="btn ghost">쓰지 않기</button><button class="btn ghost${mode==='later'?' on':''}" data-later>나중에</button><button class="btn">작업으로 만들기</button></span>`
 return `<article class="kcard is-open"><div class="kcard-top"><span class="kcard-title">${p.t}</span>${H}<span class="tpx-chev">›</span></div>
 <dl class="pb-facts"><dt>근거</dt><dd><ul class="ev-list">${p.ev.map(x=>`<li class="ev-row"><span class="tag line">${x[0]}</span><button class="a">${x[1]}</button><span class="muted">${x[2]}</span></li>`).join('')}</ul></dd>${facts(p)}<dt>끝난 상태</dt><dd>${p.d}</dd><dt>검수</dt><dd>남김 · 근거 셋을 모두 열어 확인했다. 같은 일을 하는 작업이 없다.</dd></dl>
 <div class="td-line tpx-bot">${acts}</div></article>`}
const out=`<details class="record-done-fold" open><summary>쓰지 않은 제안 <span class="n">3</span></summary><div class="tpx-out">${[['거름','네 색 정리의 역사를 정리하기','이 프로젝트의 질문에 답하지 않는다'],['합침','그래프 만드는 순서를 바꿔 다시 세기','「꼭짓점 12개까지의 다섯 색 확인」 작업이 이미 한다'],['쓰지 않기','증명을 Lean으로 옮기기','지금은 글로 된 증명이 먼저다']].map(x=>`<div class="record-item"><span class="tag line">${x[0]}</span><span class="tpx-t">${x[1]}</span><span class="tpx-why">${x[2]}</span><button class="a">되살리기</button></div>`).join('')}</div></details>`
const P4={t:'네 색 논증이 깨지는 가장 작은 그래프를 하나 더 찾기',e:'반례가 하나뿐인지, 같은 꼴이 되풀이되는지 안다.',f:'이미 찾은 반례에서 꼭짓점 하나를 바꾼 그래프를 모두 본다.'}
const group=(o)=>`<section class="tpx"><div class="tpx-list">${[...P,P4].map((p,i)=>card(p,i===(o.at||0)?o.mode:null,HOME[i])).join('')}<details class="record-done-fold"><summary>쓰지 않은 제안 <span class="n">3</span></summary></details></div></section>`
const inTask=(o)=>`<section class="td-sec tpx"><div class="sec-head"><h2>제안</h2><span class="count">1</span></div>${card(P[0],o.mode)}</section>`
const read=`<section class="td-sec"><div class="sec-head"><h2>읽을 글</h2><span class="count">3</span></div><ul class="td-read"><li class="td-line"><button class="a td-read-title" style="color:var(--text)">다섯 색이 모두 다르면 사슬 하나로 풀린다</button><span class="tag">보고</span><span class="muted">12/29</span></li><li class="td-line"><button class="a td-read-title" style="color:var(--text)">두 사슬이 만나지 않는 까닭</button><span class="tag">보고</span><span class="muted">12/28</span></li><li class="td-line muted">› 보고에 쓴 노트 1</li></ul></section>`
const SEG='<div role="radiogroup" class="segmented small"><button role="radio" aria-checked="false">작업 11</button><button class="on" role="radio" aria-checked="true">제안 4</button></div>'
const field=(n,h,b)=>`<label class="field"><span>${n}${h?` <em>${h}</em>`:''}</span>${b}</label>`
const dialog=`<div class="dialog wide" role="dialog"><div class="dialog-head">작업으로 만들기</div><div class="dialog-body"><div class="tk-form">
${field('제목','작업 문서의 제목이 됩니다','<input value="두 색을 나눠 가진 이웃에서 사슬 논증 가르기">')}
${field('주제','선택','<select class="rs-select"><option>Kempe 사슬</option></select>')}
${field('목표','','<textarea rows="4">이웃 다섯이 두 색을 나눠 가질 때도 사슬 논증이 되는지 가른다.\n첫 확인: 꼭짓점 9개 이하에서 그런 이웃을 가진 그래프를 세어 본다.</textarea>')}
${field('완료 조건','선택','<textarea rows="2">나눈 경우의 표에 빈 칸이 없고, 경우마다 예나 증명이 있다.</textarea>')}
<div class="field"><span>참고 자료 <em>제안의 근거를 넣어 두었습니다</em></span><div class="rf-refs rf-box"><span class="td-line"><span class="tag line">Kempe 사슬의 바꾸기 순서</span><span class="tag line">차수 5 꼭짓점의 경우 나누기</span><span class="tag line">Heawood 1890</span></span><input placeholder="@ 또는 [[ 로 추가"></div></div></div></div>
<div class="dialog-foot"><span class="muted">만들기만 하고 일은 시작하지 않습니다</span><span class="sp"></span><button class="btn">취소</button><button class="btn primary">작업 만들기</button></div></div>`
const DOTS='<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor"></circle><circle cx="12" cy="12" r="1.4" fill="currentColor"></circle><circle cx="18" cy="12" r="1.4" fill="currentColor"></circle></svg>'
const menu=(p,sel,rows)=>p.evaluate(([sel,rows])=>{const a=document.querySelector(sel).getBoundingClientRect();const m=document.createElement('div');m.className='menu popover more-menu-pop';m.style.cssText=`position:fixed;inset:${a.bottom+4}px ${innerWidth-a.right}px auto auto`;m.innerHTML=rows.map(([n,c,d])=>`<button type="button" class="${d?'divided':''}">${c===undefined?'':`<span class="more-menu-check">${c?'<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>':''}</span>`}<span class="more-menu-label">${n}</span></button>`).join('');document.body.append(m)},[sel,rows])
;(async()=>{const b=await chromium.launch()
const shot=async(file,o)=>{const ph=o.phone;const c=await b.newContext({viewport:ph?{width:390,height:o.h||1180}:{width:1440,height:o.h||870},deviceScaleFactor:2,colorScheme:o.dark?'dark':'light',isMobile:!!ph,hasTouch:!!ph});const p=await c.newPage()
await p.addInitScript(d=>localStorage.setItem('rw-ui',JSON.stringify({language:'ko',...(d?{theme:'dark'}:{})})),o.dark)
await p.goto('http://127.0.0.1:8199/#/'+(ph?'projects':'r')+'/sample-research/'+(o.task?'k/2026-10-08-degree-five-cases':'tasks'));await p.waitForTimeout(2500)
await p.addStyleTag({content:CSS})
const logo=await p.evaluate(()=>document.querySelector('.ag-tag,.agent-tag')?.outerHTML||'')
await p.evaluate(([h,rd,logo,ph,task,sub,seg])=>{h=h.replace('__LOGO__',logo||'Claude Code')
const nav=document.querySelector('.side-quick [data-ui="작업 블록"]');if(nav){nav.insertAdjacentHTML('afterend','<div class="tree-notes side-sub"><button class="nav tree-note'+(sub?' on':'')+'"><span class="label">제안</span><span class="n tpx-c">4</span></button></div>');nav.setAttribute('aria-expanded','true');if(sub)nav.classList.remove('on')}
if(task){const q=n=>document.querySelector('.td-body > [data-ui="'+n+'"]');for(const n of ['과정','남은 문제 · 다음 일','사용자 의견','실행 기록'])q(n)?.remove();document.querySelectorAll('.td-top>.kcard,.td-top>.banner').forEach(e=>e.remove());for(const n of ['요청','결론']){q(n).querySelector('h2').textContent=n;q(n).querySelector('.count')?.remove()}
q('요청').insertAdjacentHTML('afterend',rd);document.querySelector('.td-body').insertAdjacentHTML('beforeend',h);[...document.querySelectorAll('.td-top *')].filter(e=>e.children.length===0&&/읽기만/.test(e.textContent)).forEach(e=>(e.closest('.kcard,[class*=banner]')||e).remove());return}
const D={'차수 5 꼭짓점의 경우 나누기':['차수 5 꼭짓점에서 사슬 논증이 어디까지 성립하는지 가른다.','다섯 색이 모두 다르면 사슬 하나로 풀린다','보고 2 · 노트 1 · 제안 1'],'Kempe 바꾸기 횟수 수치 확인':['바꾸기 횟수의 한계가 실제와 얼마나 다른지 잰다.','한계는 실제보다 네 배 크다','보고 1 · 작업물 1 · 제안 1'],'사슬 표기 맞추기':['2장과 부록의 사슬 표기를 하나로 맞춘다.','','노트 2'],'5색 정리 증명 초안 대조':['증명 초안의 모든 줄을 논문과 대조한다.','3절까지 대조한 결과','보고 1 · 노트 3'],'원환면 색칠 문헌 찾기':['원환면 일곱 색 정리의 증명을 다룬 문헌을 찾는다.','',''],'Kempe 바꾸기 계산 스크립트 정리':['계산 스크립트를 하나로 모은다.','','노트 1'],'네 색 Kempe 논증의 반례 찾기':['네 색에서 논증이 깨지는 그래프를 찾는다.','반례 하나와 찾은 방법','보고 1 · 작업물 2 · 제안 1']}
document.querySelectorAll('.doc-card').forEach(c=>{const d=D[c.querySelector('.kcard-title').textContent.trim()];if(!d)return;const pv=c.querySelector('.kcard-pv');pv.innerHTML='<div class="tpx-pv"><p>'+d[0]+'</p>'+(d[1]?'<p class="muted">최근 보고<br><span style="color:var(--text)">'+d[1]+'</span></p>':'')+'<p class="muted tpx-n">'+d[2]+'</p></div>'})
const at=document.querySelector('.task-list-scroll')||document.querySelector('.ph-tasks')
if(sub){at.innerHTML=(ph?seg:'')+h;const hd=document.querySelector('.lib-head');if(hd){hd.querySelector('.lib-head-left').innerHTML='<span class="muted">제안 4</span>';hd.querySelector('.lib-head-mid').style.visibility='hidden';hd.querySelector('.lib-head-right').innerHTML='<button class="icon-btn sm">⋯</button>'}
document.querySelectorAll('body *').forEach(e=>{if(e.children.length===0&&e.textContent.trim()==='작업'&&e.getBoundingClientRect().y<130&&e.getBoundingClientRect().x>300)e.textContent=e.getBoundingClientRect().y<70?'작업 › 제안':'제안'})}
else{document.querySelector('.lib-head-right')?.insertAdjacentHTML('beforeend','<button class="icon-btn sm">⋯</button>')}
},[o.task?inTask(o):group(o),read,logo,ph,o.task,o.sub,SEG]);
if(o.act)await o.act(p);await p.mouse.move(5,5);await p.waitForTimeout(300)
console.log(file,await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.tpx *')].filter(e=>e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.matches('.tpx-why,input')).map(e=>e.className)].join(' ')))
await p.screenshot({path:OUT+'/'+file});await c.close()}
const S={
'1-작업.png':{},
'2-제안.png':{sub:1},
'3-제안-열기.png':{sub:1,mode:'open',h:1100},
'4-작업-안의-제안.png':{task:1,mode:'open',h:1340},
'5-폰.png':{sub:1,phone:1},
}
for(const [k,v] of Object.entries(S)) if(!process.argv[3]||k.startsWith(process.argv[3])) await shot(k,v)
await b.close()})()

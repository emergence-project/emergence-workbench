{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)]
const svg=(d,x='')=>`<svg viewBox="0 0 24 24"${x}>${d}</svg>`
const I={check:svg('<path d="M5 12.5l4.5 4.5L19 7.5"></path>'),pencil:svg('<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"></path><path d="M13.5 7.5l3 3"></path>'),play:svg('<path d="M8 5.5v13l10-6.5z"></path>'),plus:svg('<path d="M12 5v14M5 12h14"></path>'),list:svg('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"></path>'),dia:svg('<path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z"></path>'),study:$('#desk .side-quick .q-ico')?.innerHTML??''}
const book=$('#t-book').content,ses=$$('.st-ses',book)
const detail=i=>[...ses[i].children].slice(1).map(e=>e.outerHTML).join('').replaceAll('>개념노트<','>노트<')
const long='무작위 그래프의 색칠수와 임계 확률에 관한 아주 긴 이름의 주제, 그리고 그 응용'
const plain=(g)=>`<div class="st-lists mk-none"><span class="st-none">${g?'':'아직 계획이 없습니다. 연필로 학습 목표 · 읽을 것 · 노트 · 할 일을 적습니다.'}</span></div>`
const det=o=>`${o.g?`<div class="st-goals"><span class="st-cap">학습 목표</span><ul>${o.g.map(x=>`<li>${h(x)}</li>`).join('')}</ul></div>`:''}<div class="st-lists">${[['읽을 것',(o.r??[]).map(([t,at,on])=>[`<span><button class="a">${h(t)}</button>${at?`<span class="st-at">${h(at)}</span>`:''}</span>`,on])],['노트',(o.n??[]).map(([st,t,on])=>[chip([st,t]),on])],['할 일',(o.t??[]).map(([t,on])=>[`<span>${h(t)}</span>`,on])]].map(([k,L])=>`<div class="st-list"><span class="st-cap">${k}</span>${L.map(([x,on])=>`<div class="st-check${on?' on':''}"><input type="checkbox" aria-label="${k}"${on?' checked':''}>${x}</div>`).join('')||'<span class="st-none">—</span>'}</div>`).join('')}</div>`
const S={
 exam:{name:'정보처리기사 필기',one:'2027년부터 쓰는 출제기준의 네 과목을 봄 시험까지 한 번씩 끝낸다',desc:'2027년부터 쓰는 출제기준의 네 과목을 봄 시험까지 한 번씩 끝낸다. 과목마다 기본서를 읽고 기출문제를 푼 뒤, 틀린 것만 노트로 남긴다. 과목마다 40점, 평균 60점을 넘기는 것이 목표다.',last:'어제',due:'2027-05-16',dueName:'시험일',
  books:[{t:'소프트웨어 개발',k:'20문항',ch:[['요구사항 확인','done','12/12'],['화면 설계','done','12/16'],['애플리케이션 설계','done','12/22'],['인터페이스 설계','done','12/26'],['소프트웨어개발 방법론 활용','reading','','생명주기 모형의 차이를 말한다',{g:['생명주기 모형의 차이를 말한다','비용 산정 문제를 손으로 푼다'],r:[['정보처리기사 기본서','1과목 5장',1],['기출문제 모음','2026년 1회 1–20번',0]],n:[['ok','소프트웨어 생명주기',1],['miss','비용 산정',0]],t:[['비용 산정 기출 다섯 문제 풀기',0]]}],['통합 구현',''],['제품소프트웨어 패키징',''],['애플리케이션 테스트 관리',''],['인터페이스 구현','']]},
   {t:'데이터베이스 구축',k:'20문항',ch:['SQL 응용','SQL 활용','논리 데이터베이스 설계','물리 데이터베이스 설계','데이터 전환'].map(x=>[x,''])},
   {t:'프로그래밍 언어 활용',k:'20문항',ch:['서버프로그램 구현','프로그래밍 언어 활용','응용 SW 기초 기술 활용'].map(x=>[x,''])},
   {t:'정보시스템 구축관리',k:'20문항',ch:['IT프로젝트 정보시스템 구축관리','소프트웨어 개발 보안 구축','시스템 보안 구축'].map(x=>[x,''])}],
  refs:[['정보처리기사 기본서','책','모든 장'],['기출문제 모음','PDF 6개','과목마다'],['출제기준 2027–2029','PDF','목차의 근거']],
  notes:[['ok','소프트웨어 생명주기','1과목 5장'],['ok','UML 다이어그램','1과목 1장'],['study','디자인 패턴 정리','1과목 3장'],['miss','비용 산정','1과목 5장']],outs:2,todo:['비용 산정 기출 다섯 문제 풀기']},
 course:{name:'선형대수',one:'한 학기 강좌를 강의계획서의 주차대로 따라간다',desc:'한 학기 강좌를 강의계획서의 주차대로 따라간다. 벡터공간에서 시작해 스펙트럼 정리까지 간다.',last:'12/26',due:'2027-02-19',dueName:'기말시험',
  books:[{t:'선형대수',k:'',ch:[['1주. 벡터공간과 부분공간','done','12/11'],['2주. 선형사상과 행렬','done','12/16'],['3주. 고유값과 대각화','done','12/23'],['4주. 내적공간','reading','','그람–슈미트 과정을 직접 계산한다',{g:['그람–슈미트 과정을 직접 계산한다'],r:[['강의노트 4주','',1],['교재','6장',0]],n:[['','내적공간',0]],t:[['과제 4 풀기',0]]}],['5주. 스펙트럼 정리',''],['6주. 특잇값 분해','']]}],
  refs:[['강의계획서','PDF','목차의 근거'],['교재','책','모든 장'],['강의노트','PDF 4개','1–4주']],notes:[['ok','고유값','3주'],['','내적공간','4주']],outs:1,todo:['과제 4 풀기']},
 concept:{name:'트랜스포머',one:'지금 읽는 논문의 모형 설명을 혼자 따라갈 수 있을 만큼 배운다',desc:'지금 읽는 논문의 모형 설명을 혼자 따라갈 수 있을 만큼만 배운다. 학습 기법과 큰 모형은 다루지 않는다.',last:'12/27',from:'예제 연구 1',
  books:[{t:'트랜스포머',k:'',ch:[['어텐션','done','12/25'],['멀티헤드 어텐션','done','12/27'],['위치 인코딩','reading','','순서 정보가 왜 따로 필요한지 말한다',{g:['순서 정보가 왜 따로 필요한지 말한다'],r:[['Vaswani 외 2017','§3.5',0]],n:[['miss','위치 인코딩',0]],t:[['작은 예로 어텐션 값을 손으로 계산하기',1]]}],['인코더와 디코더','']]}],
  refs:[['Vaswani 외 2017','Attention Is All You Need','1–4장'],['The Annotated Transformer','nlp.seas.harvard.edu','2 · 4장']],notes:[['ok','어텐션','1장'],['study','멀티헤드 어텐션','2장'],['miss','위치 인코딩','3장']],outs:1,todo:[]},
 gre:{name:'GRE Physics',one:'시험 범위 아홉 영역을 비중이 큰 것부터 본다',desc:'시험 범위 아홉 영역을 비중이 큰 것부터 본다.',last:'',books:[{t:'GRE Physics',k:'',ch:[['Classical Mechanics',20],['Electromagnetism',18],['Quantum Mechanics',13],['Thermodynamics and Statistical Mechanics',10],['Atomic Physics',10],['Specialized Topics',9],['Optics and Wave Phenomena',8],['Special Relativity',6],['Laboratory Methods',6]].map(([t,p])=>[t,'',p+'%'])}],refs:[['Practice Book','ETS','목차의 근거']],notes:[],outs:0,todo:[]},
 many:{name:long,desc:'그래프의 꼭짓점과 변을 확률로 고를 때 색칠수가 어떻게 정해지는지를 배운다. 첫째와 둘째 모멘트 방법으로 임계 확률을 잡고, 거대 성분이 생기는 순간의 구조를 본다. 그다음 색칠수의 집중 현상을 마팅게일 부등식으로 증명하고, 마지막에는 무작위 정규 그래프와 희소한 그래프로 넓힌다. 실제 연구에서 쓰는 조합론의 확률론적 방법을 손에 익히는 것이 목표다. 선형대수와 기초 확률을 먼저 공부하면 좋다.',last:'오늘',
  books:[{t:long,k:'책',ch:Array.from({length:40},(_,i)=>[i<20?'Very long chapter title about the emergence of giant components in sparse random graphs '+(i+1):i==20?'Very long chapter title about what follows from it in the supercritical regime and beyond':'Chapter '+(i+1),i<20?'done':i==20?'reading':'',i<20?'11/'+(10+i%18):'',i==20?long:'',i==20?2:undefined])},{t:'둘째 책',k:'책',ch:Array.from({length:30},(_,i)=>['Chapter '+(i+1),''])}],
  refs:Array.from({length:14},(_,i)=>['Author '+(i+1)+' 외 '+(2001+i),'A rather long paper title about colorings of sparse random graphs, part '+(i+1),(i+1)+'장']),
  notes:Array.from({length:23},(_,i)=>[i<8?'ok':i<14?'study':'miss',(i%3?'Concept ':'A concept note with a very long descriptive title ')+(i+1),(i+1)+'장']),outs:12,todo:['바퀴 그래프 W5에서 Kempe 사슬 바꾸기를 손으로 해 보기']},
 empty:{name:'Knot Theory',desc:'',last:'',books:[],refs:[],notes:[],outs:0,todo:[]}}
const NAMES='Linear Algebra|Topology|Probability|Number Theory|Category Theory|Real Analysis|Complex Analysis|Functional Analysis|Measure Theory|Group Theory|Galois Theory|Ring Theory|Commutative Algebra|Homological Algebra|Algebraic Geometry|Differential Geometry|Riemannian Geometry|Symplectic Geometry|Lie Groups|Representation Theory|Combinatorics|Extremal Graph Theory|Ramsey Theory|Matroid Theory|Polyhedral Combinatorics|Integer Programming|Convex Optimization|Graph Algorithms|Complexity Theory|Computability|Mathematical Logic|Set Theory|Model Theory|Proof Assistants|Information Theory|Coding Theory|Cryptography|Stochastic Processes|Martingales|Random Matrices|Statistical Mechanics|Quantum Mechanics|Quantum Information|Fourier Analysis|Harmonic Analysis|Partial Differential Equations|Ordinary Differential Equations|Dynamical Systems|Ergodic Theory|Numerical Analysis|Knot Invariants|Low-dimensional Topology|Geometric Group Theory|Spectral Graph Theory|Topological Data Analysis|Bayesian Statistics|Machine Learning Theory|Game Theory|Discrete Geometry'.split('|')
const GR=['공부 중','시작 전','멈춤','끝냄']
let topics=25,edit=false,adding=false,W=['refs','notes','outs'],cur='exam',nw=null,grp={},tab='nav',open={},more={},view='list',unf=true,q='',st=-1,sort=['last',-1],pick=null,blk=true
const day=n=>{const x=new Date(2026,11,30-n);return n==1?'어제':n==0?'오늘':x.getMonth()+1+'/'+x.getDate()}
const known={[S.exam.name]:[4,20,1],[S.concept.name]:[2,4,3],[S.course.name]:[3,6,4],[S.gre.name]:[0,9,null]}
const list=()=>{const d=S[cur],own=Object.entries(known).map(([n,[o,t,a]])=>[n,o,t,a]),gre=own.pop()
 const L=topics==6?[...own,['Graph Theory',2,8,6],['Topology',1,4,22],gre]:[...own,...NAMES.slice(1,topics-3).map((n,i)=>{const t=3+(i*7)%9,a=topics==25?5:8;if(i>=topics*.7)return [n,0,t,null];if(n=='Topology')return [n,1,4,6];const fin=i>a&&i%3==0;return [n,fin?t:1+i%(t-1),t,i<a?i+6:14+i*4]}),gre]
 if(cur=='many')L[0]=[d.name,20,70,0];if(cur=='empty')L[L.length-1]=[d.name,0,0,null]
 if(nw?.s=='made'){const x=L.find(x=>x[0]==S[kd()].name);if(x){x[1]=0;x[3]=null}}
 const drop=nw&&(['ask','draft'].includes(nw.s)||['ask','draft'].includes(nw.back))?S[kd()].name:''
 return L.filter(x=>x[0]!=drop).map(([n,o,t,ago])=>({n,o,t,ago,b:[Object.values(S).find(x=>x.name==n)?.one??''],g:ago==null?1:o==t?3:ago>14?2:0}))}
const h=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const ib=(ic,tip,x='')=>`<button class="icon-btn" data-tip="${tip}" aria-label="${tip}" ${x}>${ic}</button>`
const wg=(t,n,body,act='')=>`<section class="wg-box" id="s-${t.replace(' ','')}"><header class="pane-head wg-head"><h2 class="wg-title">${t}</h2>${n?`<span class="wg-note">${n}</span>`:''}<span class="sp"></span>${act}</header>${body}</section>`
const mb=(k,n)=>`<button class="a sm muted mk-more" data-more="${k}">${more[k]?'접기':n+'개 더 보기'}</button>`
const cut=(k,a,n,f)=>(more[k]?a:a.slice(0,n)).map(f).join('')+(a.length>n?mb(k,a.length-n):'')
const mark=s=>`<i class="st-mark ${s}">${s=='done'?I.check:''}</i>`
function row(b,c,i,bi){const key=bi+'-'+i,on=open[key]??(c[1]=='reading')
 return `<div class="mk-ch${on?' open':''}"><button class="st-part-row" data-ch="${key}" aria-expanded="${on}">${mark(c[1])}<span class="st-title">${/^\d+주/.test(c[0])?'':i+1+'. '}${h(c[0])}</span><span class="st-kind">${c[1]=='reading'?'읽는 중':c[2]??''}</span><span class="tree-chev"><span>›</span></span>${c[3]&&!on?`<span class="st-part-g">${h(c[3])}</span>`:''}</button>${on?`<div class="mk-det">${c[4]!=null?(typeof c[4]=='number'?detail(c[4]):det(c[4])):plain()}</div>`:''}</div>`}
const gopen=(d,bi)=>grp[bi]??(d.books[bi].ch.some(c=>c[1]=='reading')||(bi==0&&!d.books.some(b=>b.ch.some(c=>c[1]=='reading'))))
function toc(d){const multi=d.books.length>1;return d.books.map((b,bi)=>{const n=b.ch.length,done=b.ch.filter(c=>c[1]=='done').length,on=!multi||gopen(d,bi);let a=b.ch.map((c,i)=>[c,i]),pre='',post=''
 if(n>12&&!more['b'+bi]){const now=Math.max(0,b.ch.findIndex(c=>c[1]!='done')),s=Math.max(0,now-1);if(s)pre=`<button class="a sm muted mk-more" data-more="b${bi}">앞의 ${s}장 보기</button>`;a=a.slice(s,s+6);if(n>s+6)post=mb('b'+bi,n-s-6)}else if(n>12)post=mb('b'+bi,0)
 return `<div class="mk-book${multi?' multi':''}">${multi?`<button class="mk-book-h" data-grp="${bi}" aria-expanded="${on}"><b title="${h(b.t)}">${bi+1}. ${h(b.t)}</b>${b.k?`<span>${b.k}</span>`:''}<span class="mk-gn">${done}/${n}장</span><span class="tree-chev"><span>›</span></span></button>`:''}${on?pre+a.map(([c,i])=>row(b,c,i,bi)).join('')+post:''}</div>`}).join('')}
const chip=([s,t])=>s=='study'?`<button class="doc-chip link-chip lc-plain st-tag"><span class="ico link-mark">${I.pencil}</span><span class="doc-chip-t">${h(t)}</span></button>`:`<button class="doc-chip link-chip lc-research${s=='miss'?' missing':''} st-tag"><span class="ico link-mark">${I.dia}</span><span class="doc-chip-t">${s=='ok'?`<span class="st-ok">${I.check}</span>`:''}${h(t)}</span></button>`
const stt={ok:'확인함','':'개념노트',study:'다듬는 중',miss:'아직 없음'}
const WD={refs:['참고 자료','2 × 3','장의 읽을 것을 모아 봅니다'],notes:['노트','2 × 3','이 주제의 노트와 상태'],outs:['작업물','4 × 3','이 주제에 이은 작업물'],todo:['할 일','2 × 2','남은 할 일을 모아 봅니다'],week:['최근 7일','2 × 2','이 주제를 공부한 날']}
function widgets(d,phone,none,outs){
 const B={refs:()=>wg('참고 자료',d.refs.length||'',d.refs.length?`<div class="mk-rows">${cut('refs',d.refs,5,r=>`<button class="mk-row"><span class="mk-l"><span class="st-title">${h(r[0])}</span>${r[1]?`<small>${h(r[1])}</small>`:''}</span><em>${r[2]}</em></button>`)}</div>`:none('장의 「읽을 것」에 더한 문헌이 모입니다.'),ib(I.plus,'참고 자료 추가')),
 notes:()=>wg('노트',d.notes.length||'',d.notes.length?`<div class="mk-rows">${cut('notes',d.notes,6,r=>`<div class="mk-row">${chip(r)}<em>${[stt[r[0]],r[2]].filter(Boolean).join(' · ')}</em></div>`)}</div>`:none('공부하며 쓴 노트가 모입니다.'),ib(I.plus,'노트 추가')),
 outs:()=>wg('작업물',d.outs||'',d.outs?`<div class="mk-cards">${cut('outs',outs,phone?2:4,x=>x).replace('<button class="a sm muted mk-more"','<button class="a sm muted mk-more flat wide"')}</div>`:none('이 주제에 이은 작업물이 모입니다.'),ib(I.plus,'작업물 추가')),
 todo:()=>wg('할 일',d.todo?.length||'',d.todo?.length?`<div class="mk-rows">${d.todo.map(x=>`<label class="mk-row"><input type="checkbox"><span class="st-title">${x}</span></label>`).join('')}</div>`:none('할 일이 없습니다.')),
 week:()=>wg('최근 7일','',`<div class="st-week mk-week">${[...'수목금토일월화'].map((x,i)=>`<span class="${d.last&&[0,2,5].includes(i)?'on':''}"><i></i>${x}</span>`).join('')}</div>`)}
 const ed=edit&&!phone,hid=Object.keys(WD).filter(k=>!W.includes(k))
 return `${ed?`<div class="wg is-editing"><div class="wg-bar"><b class="wg-state">배치 고치는 중</b><span class="wg-hint">제목 · 설명 · 진도 · 목차는 늘 위에 있습니다. 위젯만 옮기고 뺍니다.</span><button class="btn" data-act="reset">기본 배치로</button><span class="wg-add"><button class="btn" data-act="add">+ 위젯 추가</button>${adding?`<div class="wg-add-panel"><p class="wg-add-head">이 화면에 없는 위젯</p>${hid.map(k=>`<div class="wg-add-row"><span class="wg-add-text"><b>${WD[k][0]}</b><span>${WD[k][2]}</span></span><button class="btn" data-put="${k}">추가</button></div>`).join('')||'<span class="st-none">모두 넣었습니다.</span>'}</div>`:''}</span><button class="btn primary" data-act="done">완료</button></div>`:''}
 <div class="mk-two">${W.map(k=>`<div class="mk-w${k=='outs'?' full':''}${ed?' wg-item':''}" ${ed?`draggable="true"`:''} data-w="${k}">${ed?`<div class="wg-edit"><span class="icon-btn sm wg-handle">⋮⋮</span><b class="wg-name">${WD[k][0]}</b><span class="tag plain wg-size">${WD[k][1]}</span><button class="icon-btn sm muted" aria-label="제거" data-cutw="${k}">✕</button></div>`:''}<div class="wg-body">${B[k]()}</div></div>`).join('')}</div>${ed?'</div>':''}`}
function main(d,phone){const all=d.books.flatMap(b=>b.ch),done=all.filter(c=>c[1]=='done').length
 const cards=$$('.ocard',$('#t-cards').content).map(e=>e.outerHTML),outs=Array.from({length:d.outs},(_,i)=>cards[i%cards.length])
 const none=t=>`<div class="empty">${t}</div>`
 const left=d.due&&Math.round((new Date(d.due)-new Date('2026-12-30'))/864e5),dt=d.due&&d.due.slice(5).split('-').map(Number).join('/'),dr=!!d.draft
 return `<section class="st-sec mk">${dr?draftBar():''}
 ${phone?'':`<h2 class="st-h st-book-h"><span class="mk-name">${h(d.name)}</span><span class="sp"></span>${all.length&&!dr?`<button class="btn mk-go">${I.play}${done||d.last?'이어서 하기':'시작하기'}</button>`:''}${ib(I.pencil,'주제 수정','data-act="editt"')}</h2>`}
 ${d.desc?`<p class="mk-desc${more.desc||d.desc.length<=160?'':' cut'}">${h(d.desc)}</p>${d.desc.length>160?`<button class="a sm muted mk-more flat" data-more="desc">${more.desc?'접기':'더 보기'}</button>`:''}`:dr?'':`<button class="a sm muted mk-more flat">＋ 설명 적기</button>`.replace('<button','<button data-act="editt"')}
 ${all.length?`<div class="st-meta"><span class="st-prog"><span class="st-bar"><i style="width:${100*done/all.length}%"></i></span>${done}/${all.length}장</span>${d.due?`<span>${d.dueName} ${dt} · ${left}일 남음</span>`:''}${d.last?`<span>마지막 공부 ${d.last}</span>`:''}${d.from?`<span class="mk-from">시작한 곳 <button class="a">${h(d.from)}</button></span>`:''}</div>`:''}
 ${phone&&all.length&&!dr?`<button class="btn mk-go wide">${I.play}${done||d.last?'이어서 하기':'시작하기'}</button>`:''}
 ${wg('목차',all.length?`${all.length}장`:'',all.length?`<div class="mk-toc">${toc(d)}</div>`:dr?none('물음에 답하면 목차의 초안이 여기에 보입니다.'):`<div class="empty mk-e">아직 장이 없습니다. 공부할 범위를 적으면 목차가 됩니다.<span><button class="btn sm" data-act="ask">에이전트와 정하기</button><button class="btn sm" data-act="form">직접 적기</button></span></div>`,ib(I.plus,'장 추가'))}
 ${dr&&!all.length?'':widgets(d,phone,none,outs)}
 </section>`}
const col=n=>({'정보처리기사 필기':'#0f766e','트랜스포머':'#7c3aed','선형대수':'#475569','GRE Physics':'#be185d','Graph Theory':'#7c3aed','Linear Algebra':'#475569',Topology:'#4f46e5',Probability:'#0f766e','Number Theory':'#be185d','Category Theory':'#9333ea'})[n]??['#7c3aed','#475569','#4f46e5','#0f766e','#be185d','#9333ea'][n.charCodeAt(0)%6]
function home(d,phone){const t=document.createElement('div');t.innerHTML=$(phone?'#t-homep':'#t-home').innerHTML;const L=list(),rest=L.slice(3),box=$('.st-minis',t),tpl=$('.st-mini',box),cs=$$('.st-topic',t)
 cs.forEach((c,i)=>{const x=L[i],d=Object.values(S).find(z=>z.name==x.n)??S.exam,all=d.books.flatMap(b=>b.ch),now=all.find(z=>z[1]=='reading'),k=all.indexOf(now),cell=$$('.st-cell',c)
  const nm=$('.st-name',c);nm.textContent=nm.title=x.n;c.dataset.t=x.n;const m=$('.st-mono',c);m.textContent=x.n[0];m.style.setProperty('--pc',col(x.n));$('.st-sub',c).textContent=day(x.ago)+(d.due?` · ${d.dueName} ${d.due.slice(5).split('-').map(Number).join('/')}`:'')
  $('.st-steps-row',c).innerHTML=seg(x)+`<span>${x.o}/${x.t}장</span>`;$('.st-now',c).textContent=now?.[0]??''
  cell[2].innerHTML='<span class="st-cap">다음에 공부할 것</span>'+all.slice(k+1,k+3).map(z=>`<span class="st-item">${mark('')}<span class="st-title">${h(z[0])}</span></span>`).join('')
  cell[3].innerHTML='<span class="st-cap">공부한 것</span>'+all.slice(Math.max(0,k-2),k).reverse().map(z=>`<span class="st-item done">${mark('done')}<span class="st-title">${h(z[0])}</span><em>${z[2]}</em></span>`).join('')})
 const ad=$('[data-ui="책 · 강의 더하기"]',t);if(ad){if(/책 · 강의/.test(ad.textContent))ad.innerHTML=ad.innerHTML.replace('책 · 강의','주제');ad.dataset.act='new';ad.dataset.tip='주제 추가';ad.setAttribute('aria-label','주제 추가')}
 $('.st-over-h span',t).textContent=rest.length;$$('.st-minis-more,.st-board-more',t).forEach(e=>e.remove())
 box.innerHTML=rest.slice(0,6).map(x=>{const c=tpl.cloneNode(true);c.dataset.t=x.n;const m=$('.st-mono',c);m.textContent=x.n[0];m.style.setProperty('--pc',col(x.n));$('.st-name',c).textContent=x.n;$('.st-sub',c).innerHTML=`<span class="st-steps">${Array.from({length:Math.min(x.t,12)},(_,i)=>`<i class="${i<x.o?'done':i==x.o&&x.o?'reading':''}"></i>`).join('')}</span>${x.t?`${x.o}/${x.t}장 · `:''}${x.ago==null?'시작 전':day(x.ago)}`;return c.outerHTML}).join('')
 if(rest.length>6||phone)box.insertAdjacentHTML('afterend',`<button class="a sm muted mk-more flat mk-tolist" data-v="list">${rest.length>6?rest.length-6+'개 더 보기':'목록 보기'}</button>`)
 return t.innerHTML}
const prog=x=>x.t?`<span class="mk-pg"><span class="st-bar"><i style="width:${100*x.o/x.t}%"></i></span>${x.o}/${x.t}장</span>`:'<span class="muted">장 없음</span>'
const stx=x=>x.g==0?GR[0]:x.g==3?'✓ 끝냄':`<span class="muted">${GR[x.g]}</span>`
const COLS=[['n','주제'],['g','상태'],['p','진도'],['b','책 · 강의'],['last','마지막 공부']]
const DS=Object.fromEntries(Object.values(S).filter(x=>x.one).map(x=>[x.name,x.one])),NW=Object.fromEntries(Object.values(S).filter(x=>x.one).map(x=>{const a=x.books.flatMap(b=>b.ch);return [x.name,(a.find(c=>c[1]=='reading')??a[0])[0]]}))
const seg=x=>x.t<=12?`<span class="st-steps">${Array.from({length:x.t},(_,i)=>`<i class="${i<x.o?'done':i==x.o&&x.o?'reading':''}"></i>`).join('')}</span>`:`<span class="st-bar"><i style="width:${100*x.o/x.t}%"></i></span>`
function block(x){const long=x.n==S.many.name,ds=long?S.many.desc:DS[x.n],nw=x.g==3||!x.t?'':long?S.many.books[0].ch[20][0]:NW[x.n]??'Chapter '+(x.o+1)
 return `<article class="kcard is-link mk-blk" data-t="${h(x.n)}" tabindex="0"><span class="st-mono" style="--pc:${col(x.n)}">${h(x.n[0])}</span>
 <span class="mk-b1"><b title="${h(x.n)}">${h(x.n)}</b>${ds?`<small>${h(ds)}</small>`:''}</span>
 <span class="mk-b2">${nw?`<span class="st-cap">${x.o?'지금':'첫 장'}</span><span title="${h(nw)}">${h(nw)}</span>`:''}</span>
 <span class="mk-b3">${x.t?`${seg(x)}<span>${x.o}/${x.t}장</span>`:'<span class="muted">장 없음</span>'}</span>
 <span class="mk-b4">${x.g==0?day(x.ago):x.g==1?'시작 전':x.g==3?'✓ 끝냄':`<span class="tag">멈춤</span>${day(x.ago)}`}</span>
 ${x.g==3||!x.t?'<span class="mk-b5"></span>':`<button class="icon-btn st-go mk-b5" data-t="${h(x.n)}" data-tip="이어서 하기" aria-label="${h(x.n)} 이어서 하기">${I.play}</button>`}</article>`}
function rows(phone){const K={n:x=>x.n,g:x=>x.g,p:x=>x.t?x.o/x.t:-1,b:x=>x.b.join(),last:x=>x.ago==null?-1e6:-x.ago}[sort[0]]
 const f=q.trim().toLowerCase(),A=list().filter(x=>(st<0||x.g==st)&&(!f||(x.n+' '+x.b.join(' ')).toLowerCase().includes(f))),L=A.map((x,i)=>[x,i]).sort(([a,i],[b,j])=>{const u=K(a),v=K(b);return (u<v?-1:u>v?1:0)*sort[1]||i-j}).map(x=>x[0])
 if(blk)return {n:L.length,html:L.map(block).join('')||'<div class="empty">찾는 주제가 없습니다.</div>'}
 const body=L.map(x=>phone?`<div role="row" class="lt-tr" data-t="${h(x.n)}" tabindex="0"><div class="lt-cell lt-stack"><span class="lt-stack-top"><b class="lt-stack-title">${h(x.n)}</b><span class="lt-stack-sub">${x.ago==null?'':day(x.ago)}</span></span><span class="mk-sk">${stx(x)}${prog(x)}</span></div></div>`
  :`<div role="row" class="lt-tr" data-t="${h(x.n)}" tabindex="0">${[h(x.n),stx(x),prog(x),h(x.b.join(' · '))||'',x.ago==null?'':day(x.ago)].map((v,i)=>`<div role="cell" class="lt-cell mk-c${i}"${i==0||i==3?` title="${i?h(x.b.join(' · ')):h(x.n)}"`:''}>${v}</div>`).join('')}</div>`).join('')
 return {n:L.length,html:(phone?'':`<div class="lt-tr lt-th" role="row">${COLS.map(([k,t],i)=>`<div role="columnheader" class="lt-cell mk-c${i}"><button class="lt-sort" data-sort="${k}"><span class="lt-label">${t}</span><span class="lt-dir">${sort[0]==k?(sort[1]>0?'↑':'↓'):''}</span></button></div>`).join('')}</div>`)+(body||'<div class="empty">찾는 주제가 없습니다.</div>')}}
function listv(phone){const r=rows(phone);return `<div class="mk-list"><div class="page-find"><div class="pf"><label class="pf-box"><span class="pf-icon">${svg('<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4 4"></path>')}</span><input class="mk-q" type="search" placeholder="주제 이름 · 설명" aria-label="주제 찾기" value="${h(q)}">${phone?'':'<kbd class="kbd pf-kbd">/</kbd>'}</label></div></div>
 <div class="pane-head bar3 lib-head"><span class="lib-head-left">주제 <span class="mk-cnt">${r.n}</span></span><div role="group" aria-label="상태" class="lib-head-mid mk-pills">${['모두',...GR].map((g,i)=>`<button type="button" aria-pressed="${st==i-1}" class="pop-chip pick${st==i-1?' on':''}" data-st="${i-1}"><span class="pop-chip-t">${g}</span></button>`).join('')}</div><div class="lib-head-right">${blk?`<select class="mk-sort btn sm" aria-label="정렬">${[["last","최근 공부"],["n","이름"],["p","진도"]].map(([k,t])=>`<option value="${k}"${sort[0]==k?" selected":""}>${t}</option>`).join("")}</select>`:""}<button class="btn sm" data-act="new">+ 주제 추가</button></div></div>
 <div class="${blk?'mk-blks':'lt-table kl-table'}" aria-label="주제 목록">${r.html}</div></div>`}
function side(d){const box=$('#desk .cn-side');$$(':scope>:not(.side-tabbar)',box).forEach(e=>e.remove())
 const [a,b]=$$('.side-head-views button',box);if(view!='topic')tab='nav';b.disabled=view!='topic';a.classList.toggle('on',tab=='nav');b.classList.toggle('on',tab=='toc');b.dataset.tip=view=='topic'?'목차':'이 화면에는 목차가 없습니다';a.onclick=()=>{tab='nav';draw()};b.onclick=()=>{tab='toc';draw()}
 let s=''
 if(tab=='nav'){const L=list(),R=L.filter(x=>x.ago!=null).slice(0,5),me=view=='topic'?d.name:'';if(me&&!R.some(x=>x.n==me))R.push(L.find(x=>x.n==me)??{n:me,o:0,t:0})
 s=`<div class="set-side"><div class="side-quick"><button class="nav${view=='home'?' on':''}" data-v="home"><span class="q-ico">${I.study}</span><span class="label">공부</span></button><button class="nav mk-lrow${view=='list'?' on':''}" data-v="list" aria-expanded="${unf}"><span class="q-ico">${I.list}</span><span class="label">목록</span><span class="n">${L.length}</span><span class="chev${unf?' open':''}" data-fold="1" title="${unf?'최근 주제 접기':'최근 주제 펴기'}">›</span></button>${unf?`<div class="tree-notes side-sub">${R.map(x=>`<button class="nav tree-note${x.n==me?' on':''}" data-t="${h(x.n)}" title="${h(x.n)}"><span class="label">${h(x.n)}</span><span class="n">${x.t?x.o+'/'+x.t:''}</span></button>`).join('')}</div>`:''}</div></div>`
 }else s=`<div class="side-toc sec-toc side-toc-full">${d.books.map((b,bi)=>(d.books.length<2?'':`<button class="toc-row" data-to="${bi}"><span class="label">${h(b.t)}</span></button>`)+b.ch.map((c,i)=>`<button class="toc-row sub${c[1]=='reading'?' on':''}" data-go="${bi}-${i}">${mark(c[1])}<span class="label">${/^\d+주/.test(c[0])?'':i+1+'. '}${h(c[0])}</span></button>`).join('')).join('')}${['참고 자료','노트','작업물'].map(x=>`<button class="toc-row" data-sec="${x.replace(' ','')}"><span class="label">${x}</span></button>`).join('')}</div>`
 box.insertAdjacentHTML('beforeend',s)}
const ASK={exam:[['언제까지 끝내고 싶나요?',['시험 날짜에 맞춰서','석 달 안에','정하지 않음']],['지금 어디까지 아나요?',['처음 배운다','일부는 안다','복습만 하면 된다']],['무엇으로 공부하나요?',['가진 책이 있다','강의를 듣는다','찾아 주면 좋겠다']]],
 course:[['강의계획서가 있나요?',['파일을 붙인다','주소가 있다','없다']],['언제 끝나나요?',['기말시험에 맞춰서','한 학기 안에','정하지 않음']],['어디까지 들었나요?',['아직 시작하지 않았다','듣고 있다','다 들었고 복습한다']]],
 concept:[['무엇을 할 수 있으면 충분한가요?',['읽던 논문을 따라간다','직접 구현한다','이론까지 깊이 안다']],['미리 아는 것은 무엇인가요?',['신경망의 기본','순환 신경망까지','거의 처음이다']],['무엇으로 공부하나요?',['논문을 읽는다','강의를 듣는다','찾아 주면 좋겠다']]]}
const SAY={exam:'2027년부터 쓰는 출제기준으로 목차의 초안을 만들었습니다. 과목은 넷이고 장은 스무 개입니다. 뺄 것이나 바꿀 것을 말해 주세요.',course:'강의계획서의 주차를 그대로 장으로 옮겼습니다. 뺄 것이나 바꿀 것을 말해 주세요.',concept:'논문을 따라가는 데 필요한 것만 장 넷으로 잡았습니다. 학습 기법과 큰 모형은 뺐습니다. 더 필요하면 말해 주세요.'}
const kd=()=>ASK[cur]?cur:'exam'
const draftBar=()=>`<div class="mk-draft"><span class="tag">초안</span><span>${nw?.s=='ask'?'물음에 답하면 아래가 채워집니다.':'대화나 연필로 고칠 수 있습니다.'}</span><span class="sp"></span><button class="btn" data-act="drop">버리기</button><button class="btn primary" data-act="make"${nw?.s=='ask'?' disabled':''}>이대로 만들기</button></div>`
function draftOf(){const d=S[kd()];const mk=nw.s=='made'?0:1;return nw.s=='ask'?{name:d.name,desc:'',books:[],refs:[],notes:[],outs:0,todo:[],last:'',draft:1}:{...d,draft:mk,last:'',notes:[],outs:0,todo:[],books:d.books.map(b=>({...b,ch:b.ch.map(c=>[c[0],'','',c[3]])}))}}
function chat(phone){const q=ASK[kd()],i=nw.q,d=S[kd()]
 const past=q.slice(0,i).map(([t],k)=>`<div class="mk-qa"><span class="muted">${h(t)}</span><b>${h(nw.a[k])}</b></div>`).join('')
 return `<aside class="mk-chat"><header class="pane-head"><b>주제 정하기</b><span class="sp"></span><span class="muted">${nw.s=='ask'?`${i+1}/${q.length}`:''}</span></header><div class="mk-log">
 <p class="mk-me">${h(d.name)}${kd()=='concept'?'를 공부하고 싶어요. 예제 연구 1의 논문을 읽다가 막혔어요.':'를 공부하고 싶어요.'}</p>${past}
 ${nw.s=='ask'?`<section class="kcard ac-card ac-question"><div class="ac-q-title">${h(q[i][0])}</div><div class="ac-choices">${q[i][1].map((o,k)=>`<button class="ac-choice ac-q-opt" data-ans="${h(o)}"><b class="mono">${k+1}</b><span class="ac-q-opt-text"><span>${h(o)}</span></span></button>`).join('')}<button class="ac-choice ac-q-opt" data-ans="직접 쓴 답"><b class="mono">4</b><span class="ac-q-opt-text">직접 쓰기</span></button></div><div class="mk-skip"><button class="btn sm" data-ans="건너뜀">건너뛰기</button></div></section>`:`<p class="mk-ai">${SAY[kd()]}</p>`}
 </div><div class="mk-in"><input placeholder="메시지" aria-label="메시지"></div></aside>`}
function dialog(){$$('.mk-ov').forEach(e=>e.remove());if(!nw||!['name','form','editt'].includes(nw.s))return
 const d=S[cur]??S.exam,ed=nw.s=='editt',lines=ed?'':S[kd()].books.map((b,_,a)=>(a.length>1?'# '+b.t+'\n':'')+b.ch.map(c=>c[0]).join('\n')).join('\n'),e=ed?d:S[kd()]
 const b=nw.s=='name'?`<label class="field"><span>무엇을 공부하나요?</span><input class="mk-nm" value="${h(e.name)}"></label><p class="muted mk-hint">시험 하나, 강좌 하나, 연구하다 막힌 개념 하나가 주제 하나입니다.</p>`
 :`<label class="field"><span>이름</span><input value="${h(e.name)}"></label><label class="field"><span>설명 (선택)</span><textarea rows="3">${h(e.desc)}</textarea></label><div class="mk-2f"><label class="field"><span>끝낼 날 (선택)</span><input type="date" value="${e.due??''}"></label><label class="field"><span>그날의 이름 (선택)</span><input value="${e.dueName??''}" placeholder="시험일"></label></div>${ed?'':`<label class="field"><span>목차 (한 줄에 장 하나, #으로 시작하면 과목)</span><textarea rows="9">${h(lines)}</textarea></label>`}`
 const f=nw.s=='name'?'<button class="btn" data-act="shut">취소</button><button class="btn" data-act="form">직접 적기</button><button class="btn primary" data-act="ask">에이전트와 정하기</button>':`<button class="btn" data-act="shut">취소</button><button class="btn primary" data-act="${ed?'shut':'make'}">${ed?'저장':'만들기'}</button>`
 document.body.insertAdjacentHTML('beforeend',`<div class="mk-ov"><div class="dialog${nw.s=='name'?'':' wide'}" role="dialog" aria-modal="true" aria-label="주제"><div class="dialog-head">${ed?'주제 수정':'주제 추가'}</div><div class="dialog-body">${b}</div><div class="dialog-foot">${f}</div></div></div>`)}
function D0(){if(nw&&['ask','draft','made'].includes(nw.s))return draftOf();if(!pick)return S[cur];const x=list().find(x=>x.n==pick);return {name:x.n,desc:'',last:x.ago==null?'없음':day(x.ago),refs:[],notes:[],outs:0,todo:[],books:x.t?[{t:x.n,k:'',ch:Array.from({length:x.t},(_,i)=>['Chapter '+(i+1),i<x.o?'done':i==x.o&&x.o?'reading':''])}]:[]}}
function draw(){const d=D0();for(const [q,p] of [['#desk',0],['#phone',1]]){const m=$(q+' .st-main'),y=m.scrollTop;m.innerHTML=view=='home'?home(d,p):view=='list'?listv(p):main(d,p);m.classList.toggle('mk-flush',view=='list');m.scrollTop=y}
 $$('.mk-chat').forEach(e=>e.remove());$('#desk .body').classList.remove('mk-ag');if(nw&&['ask','draft'].includes(nw.s)){$('#desk .body').classList.add('mk-ag');$('#desk .rail-r').insertAdjacentHTML('beforebegin',chat(0));const pm=$('#phone .st-main');if(nw.s=='ask')pm.innerHTML=chat(1);pm.classList.toggle('mk-flush',nw.s=='ask'||view=='list')}
 dialog()
 $('#phone .ph-bar-name').textContent=view=='topic'?d.name:view=='list'?'주제 목록':'공부';side(d)
 for(const b of $$('.sandbox-bar'))b.innerHTML='<span>화면</span>'+[['home','공부'],['list','목록'],['topic','주제']].map(([k,t])=>`<button data-v="${k}" class="${k==view?'on':''}">${t}</button>`).join('')+'<span class="mk-gap">내용</span>'+[['exam','시험'],['course','강좌'],['concept','개념'],['many','많을 때'],['empty','빈 주제']].map(([k,t])=>`<button data-s="${k}" class="${k==cur?'on':''}">${t}</button>`).join('')+'<span class="mk-dt">주제 수</span>'+[6,25,60].map(n=>`<button data-n="${n}" class="mk-dt ${n==topics?'on':''}">${n}</button>`).join('')+`<button data-act="new" class="mk-gap">주제 추가</button><button data-act="edit" class="mk-dt ${edit?'on':''}">배치 고치기</button>`
 $('.mk-layout')?.classList.toggle('on',edit);$('.mk-layout')?.toggleAttribute('hidden',view!='topic')}
document.addEventListener('input',e=>{if(e.target.closest('.mk-q')){q=e.target.value;const b=e.target.closest('.mk-list'),r=rows(!!b.closest('#phone'));$('.lt-table,.mk-blks',b).innerHTML=r.html;$('.mk-cnt',b).textContent=r.n}})
document.addEventListener('change',e=>{if(e.target.matches('.mk-sort')){sort=[e.target.value,e.target.value=='n'?1:-1];draw()}})
let dg=null;document.addEventListener('dragstart',e=>{const w=e.target.closest?.('[data-w]');if(w&&edit){dg=w.dataset.w;e.dataTransfer.setData('text',dg)}})
document.addEventListener('dragover',e=>{if(dg&&e.target.closest('[data-w]'))e.preventDefault()})
document.addEventListener('drop',e=>{const w=e.target.closest('[data-w]');if(!dg||!w)return;e.preventDefault();const to=W.indexOf(w.dataset.w);W=W.filter(k=>k!=dg);W.splice(to,0,dg);dg=null;draw()})
document.addEventListener('click',e=>{const t=e.target.closest('[data-blk],[data-grp],[data-ans],[data-fold],[data-v],[data-t],[data-st],[data-sort],[data-n],[data-act],[data-put],[data-cutw],[data-s],[data-more],[data-ch],[data-to],[data-go],[data-sec],.mk-go');if(!t)return
 const D=t.dataset,m=[...$$('.st-main')].find(x=>x.offsetParent)
 const top=()=>{draw();m.scrollTop=0}
 if(D.grp){grp[D.grp]=t.getAttribute('aria-expanded')!='true';draw()}
 else if(D.ans){nw.a.push(D.ans);nw.q++;if(nw.q>=3)nw.s='draft';top()}
 else if(['new','form','ask','editt','shut','drop','make'].includes(D.act)){const k=D.act;edit=false;if(k=='shut'){nw=nw.back?{...nw,s:nw.back,back:null}:null;dialog();return}if(k=='drop'){nw=null;view='list';return top()}if(k=='make'){const c=kd();cur=c;nw={s:'made',q:0,a:[]};pick=null;view='topic';grp={};open={};return top()}
  if(k=='editt'){nw={...(nw??{}),s:'editt',back:nw&&nw.s!='editt'?nw.s:null};dialog();return}nw={s:k=='new'?'name':k,q:0,a:[]};if(k=='ask'){view='topic';pick=null;grp={};open={};return top()}draw();$('.mk-nm')?.focus()}
 else if(D.blk){blk=D.blk=='1';view='list';sort=['last',-1];top()}
 else if(D.fold){unf=!unf;draw()}
 else if(D.v){nw=null;if(D.v=='list'&&t.closest('.side'))unf=view=='list'?!unf:true;view=D.v;if(view=='topic')pick=null;edit=false;top()}
 else if(D.t){{const k=Object.keys(S).find(k=>S[k].name==D.t);if(k){cur=k;pick=null}else pick=D.t}nw=null;grp={};view='topic';open={};more={};edit=false;top()}
 else if(D.st){st=st==+D.st?-1:+D.st;draw()}
 else if(D.sort){sort=sort[0]==D.sort?[D.sort,-sort[1]]:[D.sort,D.sort=='last'?-1:1];draw()}
 else if(D.n){topics=+D.n;q='';st=-1;pick=null;draw()}
 else if(D.act){const k=D.act;if(k=='edit'){edit=!edit;view='topic'};if(k=='done')edit=false;if(k=='reset')W=['refs','notes','outs'];adding=k=='add'?!adding:false;draw();if(k=='edit'&&edit)$('.wg-bar',m)?.scrollIntoView({block:'center'})}
 else if(D.put){W.push(D.put);draw()}
 else if(D.cutw){W=W.filter(k=>k!=D.cutw);draw()}
 else if(D.s){nw=null;grp={};cur=D.s;pick=null;open={};more={};draw();m.scrollTop=0}
 else if(D.more){more[D.more]=!more[D.more];draw()}
 else if(D.ch){open[D.ch]=t.getAttribute('aria-expanded')!='true';draw()}
 else if(D.go){const [b]=D.go.split('-');more['b'+b]=1;grp[b]=true;open[D.go]=true;draw();$(`[data-ch="${D.go}"]`,m)?.scrollIntoView({block:'start'})}
 else if(D.to)(grp[D.to]=true,draw(),$$('.mk-book',m)[D.to])?.scrollIntoView({block:'start'})
 else if(D.sec)$('#s-'+D.sec,m)?.scrollIntoView({block:'start'})
 else {const r=$('.st-mark.reading',m);r?.closest('.mk-ch')?.scrollIntoView({block:'start'})}})
$('#desk .rail-r').insertAdjacentHTML('beforeend',`<span class="sp"></span><button class="rail-btn mk-layout" data-act="edit" title="배치 고치기" aria-label="배치 고치기"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"></rect><rect x="13" y="4" width="7" height="7" rx="1.5"></rect><rect x="4" y="13" width="7" height="7" rx="1.5"></rect><rect x="13" y="13" width="7" height="7" rx="1.5"></rect></svg></button>`)
draw()
}

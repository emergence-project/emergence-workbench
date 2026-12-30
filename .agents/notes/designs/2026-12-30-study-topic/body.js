{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)]
const svg=(d,x='')=>`<svg viewBox="0 0 24 24"${x}>${d}</svg>`
const I={check:svg('<path d="M5 12.5l4.5 4.5L19 7.5"></path>'),pencil:svg('<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"></path><path d="M13.5 7.5l3 3"></path>'),play:svg('<path d="M8 5.5v13l10-6.5z"></path>'),plus:svg('<path d="M12 5v14M5 12h14"></path>'),list:svg('<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"></path>'),dia:svg('<path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z"></path>'),study:$('#desk .side-quick .q-ico')?.innerHTML??''}
const book=$('#t-book').content,ses=$$('.st-ses',book)
const detail=i=>[...ses[i].children].slice(1).map(e=>e.outerHTML).join('').replaceAll('>개념노트<','>노트<')
const long='무작위 그래프의 색칠수와 임계 확률에 관한 아주 긴 이름의 주제, 그리고 그 응용'
const plain=(g)=>`<div class="st-lists mk-none"><span class="st-none">${g?'':'아직 계획이 없습니다. 연필로 학습 목표 · 읽을 것 · 노트 · 할 일을 적습니다.'}</span></div>`
const S={
 normal:{name:'Graph Theory',desc:'평면 그래프를 몇 가지 색으로 칠할 수 있는지를 중심으로 그래프 이론의 기본을 배운다. 다섯 색 정리를 증명하고, 네 색에서 같은 논증이 막히는 곳까지 간다.',last:'어제',
  books:[{t:'Graph Theory',k:'강의',ch:[['Graphs and planar embeddings','done','12/18','평면 그래프와 그 임베딩을 정의한다',0],["Euler's formula",'done','12/25'],['Kempe chains and the five color theorem','reading','','Kempe 사슬로 다섯 색 정리를 증명한다',2],['Discharging','','','',3],['List coloring','']]},
         {t:'Random Graphs',k:'책',ch:[['Models of random graphs','','','두 모형 G(n,p)와 G(n,m)을 견준다'],['The evolution of random graphs',''],['Chromatic number','']]}],
  refs:[['Doe 외 2004','Structure of Planar Graphs Whose Kempe Chains Are Short','1 · 3장'],['Lecture notes, week 3','example.org','3장'],['Ipsum–Dolor 2015','','4장']],
  notes:[['ok','Planar graph','1장'],['','Graph coloring','1장'],['','Discharging method','3 · 4장'],['study','Kempe swap',''],['miss','Kempe chain','3장'],['miss','Four color theorem','3장']],outs:3,
  side:[['Graph Theory','2/8',['Graph Theory','Random Graphs']],['Linear Algebra','3/4'],['Topology','1/4'],['Probability','1/3'],['Number Theory','2/3'],['Category Theory','0/2']]},
 many:{name:long,desc:'그래프의 꼭짓점과 변을 확률로 고를 때 색칠수가 어떻게 정해지는지를 배운다. 첫째와 둘째 모멘트 방법으로 임계 확률을 잡고, 거대 성분이 생기는 순간의 구조를 본다. 그다음 색칠수의 집중 현상을 마팅게일 부등식으로 증명하고, 마지막에는 무작위 정규 그래프와 희소한 그래프로 넓힌다. 실제 연구에서 쓰는 조합론의 확률론적 방법을 손에 익히는 것이 목표다. 선형대수와 기초 확률을 먼저 공부하면 좋다.',last:'오늘',
  books:[{t:long,k:'책',ch:Array.from({length:40},(_,i)=>[i<20?'Very long chapter title about the emergence of giant components in sparse random graphs '+(i+1):i==20?'Very long chapter title about what follows from it in the supercritical regime and beyond':'Chapter '+(i+1),i<20?'done':i==20?'reading':'',i<20?'11/'+(10+i%18):'',i==20?long:'',i==20?2:undefined])},{t:'둘째 책',k:'책',ch:Array.from({length:30},(_,i)=>['Chapter '+(i+1),''])}],
  refs:Array.from({length:14},(_,i)=>['Author '+(i+1)+' 외 '+(2001+i),'A rather long paper title about colorings of sparse random graphs, part '+(i+1),(i+1)+'장']),
  notes:Array.from({length:23},(_,i)=>[i<8?'ok':i<14?'study':'miss',(i%3?'Concept ':'A concept note with a very long descriptive title ')+(i+1),(i+1)+'장']),outs:12,
  side:[[long,'20/70',[long,'둘째 책']],...Array.from({length:24},(_,i)=>['Topic '+(i+1),`${i%4}/${i+4}`])]},
 empty:{name:'Knot Theory',desc:'',last:'',books:[],refs:[],notes:[],outs:0,side:[['Knot Theory','0장'],['Graph Theory','2/8',['Graph Theory','Random Graphs']],['Linear Algebra','3/4'],['Topology','1/4']]}}
const NAMES='Linear Algebra|Topology|Probability|Number Theory|Category Theory|Real Analysis|Complex Analysis|Functional Analysis|Measure Theory|Group Theory|Galois Theory|Ring Theory|Commutative Algebra|Homological Algebra|Algebraic Geometry|Differential Geometry|Riemannian Geometry|Symplectic Geometry|Lie Groups|Representation Theory|Combinatorics|Extremal Graph Theory|Ramsey Theory|Matroid Theory|Polyhedral Combinatorics|Integer Programming|Convex Optimization|Graph Algorithms|Complexity Theory|Computability|Mathematical Logic|Set Theory|Model Theory|Proof Assistants|Information Theory|Coding Theory|Cryptography|Stochastic Processes|Martingales|Random Matrices|Statistical Mechanics|Quantum Mechanics|Quantum Information|Fourier Analysis|Harmonic Analysis|Partial Differential Equations|Ordinary Differential Equations|Dynamical Systems|Ergodic Theory|Numerical Analysis|Knot Invariants|Low-dimensional Topology|Geometric Group Theory|Spectral Graph Theory|Topological Data Analysis|Bayesian Statistics|Machine Learning Theory|Game Theory|Discrete Geometry'.split('|')
const GR=['공부 중','시작 전','멈춤','끝냄']
let topics=25,edit=false,adding=false,W=['refs','notes','outs'],cur='normal',tab='nav',open={},more={},view='list',unf=true,q='',st=-1,sort=['last',-1],pick=null,blk=true
const day=n=>{const x=new Date(2026,11,30-n);return n==1?'어제':n==0?'오늘':x.getMonth()+1+'/'+x.getDate()}
const list=()=>{const d=S[cur],six=[['Graph Theory',2,8,1,['Graph Theory','Random Graphs']],['Linear Algebra',3,4,3],['Topology',1,4,22,['Algebraic Topology']],['Probability',1,3,27],['Number Theory',2,3,45],['Category Theory',0,2,null]]
 const L=topics==6?six:[six[0],...NAMES.slice(0,topics-1).map((n,i)=>{const t=3+(i*7)%9,a=topics==25?5:8;if(i>=topics*.75)return [n,0,t,null];if(n=='Topology')return [n,1,4,4,['Algebraic Topology']];const fin=i>a&&i%3==0;return [n,fin?t:n=='Linear Algebra'?3:1+i%(t-1),n=='Linear Algebra'?4:t,i<a?i+3:14+i*4]})]
 if(cur=='many')L[0]=[d.name,20,70,0,[d.name,'둘째 책']];if(cur=='empty')L[L.length-1]=[d.name,0,0,null,[]]
 return L.map(([n,o,t,ago,b])=>({n,o,t,ago,b:b??[n],g:ago==null?1:o==t?3:ago>14?2:0}))}
const h=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const ib=(ic,tip,x='')=>`<button class="icon-btn" data-tip="${tip}" aria-label="${tip}" ${x}>${ic}</button>`
const wg=(t,n,body,act='')=>`<section class="wg-box" id="s-${t.replace(' ','')}"><header class="pane-head wg-head"><h2 class="wg-title">${t}</h2>${n?`<span class="wg-note">${n}</span>`:''}<span class="sp"></span>${act}</header>${body}</section>`
const mb=(k,n)=>`<button class="a sm muted mk-more" data-more="${k}">${more[k]?'접기':n+'개 더 보기'}</button>`
const cut=(k,a,n,f)=>(more[k]?a:a.slice(0,n)).map(f).join('')+(a.length>n?mb(k,a.length-n):'')
const mark=s=>`<i class="st-mark ${s}">${s=='done'?I.check:''}</i>`
function row(b,c,i,bi){const key=bi+'-'+i,on=open[key]??(c[1]=='reading')
 return `<div class="mk-ch${on?' open':''}"><button class="st-part-row" data-ch="${key}" aria-expanded="${on}">${mark(c[1])}<span class="st-title">${i+1}. ${h(c[0])}</span><span class="st-kind">${c[1]=='reading'?'읽는 중':c[2]??''}</span><span class="tree-chev"><span>›</span></span>${c[3]&&!on?`<span class="st-part-g">${h(c[3])}</span>`:''}</button>${on?`<div class="mk-det">${c[4]!=null?detail(c[4]):plain()}</div>`:''}</div>`}
function toc(d){return d.books.map((b,bi)=>{const n=b.ch.length,done=b.ch.filter(c=>c[1]=='done').length;let a=b.ch.map((c,i)=>[c,i]),pre='',post=''
 if(n>8&&!more['b'+bi]){const now=Math.max(0,b.ch.findIndex(c=>c[1]!='done')),s=Math.max(0,now-1);if(s)pre=`<button class="a sm muted mk-more" data-more="b${bi}">앞의 ${s}장 보기</button>`;a=a.slice(s,s+6);if(n>s+6)post=mb('b'+bi,n-s-6)}else if(n>8)post=mb('b'+bi,0)
 return `<div class="mk-book"><div class="mk-book-h"><b title="${h(b.t)}">${h(b.t)}</b><span>${b.k}</span><span>${done}/${n}장</span></div>${pre}${a.map(([c,i])=>row(b,c,i,bi)).join('')}${post}</div>`}).join('')}
const chip=([s,t])=>s=='study'?`<button class="doc-chip link-chip lc-plain st-tag"><span class="ico link-mark">${I.pencil}</span><span class="doc-chip-t">${h(t)}</span></button>`:`<button class="doc-chip link-chip lc-research${s=='miss'?' missing':''} st-tag"><span class="ico link-mark">${I.dia}</span><span class="doc-chip-t">${s=='ok'?`<span class="st-ok">${I.check}</span>`:''}${h(t)}</span></button>`
const stt={ok:'확인함','':'개념노트',study:'다듬는 중',miss:'아직 없음'}
const WD={refs:['참고 자료','2 × 3','장의 읽을 것을 모아 봅니다'],notes:['노트','2 × 3','이 주제의 노트와 상태'],outs:['작업물','4 × 3','이 주제에 이은 작업물'],todo:['할 일','2 × 2','남은 할 일을 모아 봅니다'],week:['최근 7일','2 × 2','이 주제를 공부한 날']}
function widgets(d,phone,none,outs){
 const B={refs:()=>wg('참고 자료',d.refs.length||'',d.refs.length?`<div class="mk-rows">${cut('refs',d.refs,5,r=>`<button class="mk-row"><span class="mk-l"><span class="st-title">${h(r[0])}</span>${r[1]?`<small>${h(r[1])}</small>`:''}</span><em>${r[2]}</em></button>`)}</div>`:none('장의 「읽을 것」에 더한 문헌이 모입니다.'),ib(I.plus,'참고 자료 추가')),
 notes:()=>wg('노트',d.notes.length||'',d.notes.length?`<div class="mk-rows">${cut('notes',d.notes,6,r=>`<div class="mk-row">${chip(r)}<em>${[stt[r[0]],r[2]].filter(Boolean).join(' · ')}</em></div>`)}</div>`:none('공부하며 쓴 노트가 모입니다.'),ib(I.plus,'노트 추가')),
 outs:()=>wg('작업물',d.outs||'',d.outs?`<div class="mk-cards">${cut('outs',outs,phone?2:4,x=>x).replace('<button class="a sm muted mk-more"','<button class="a sm muted mk-more flat wide"')}</div>`:none('이 주제에 이은 작업물이 모입니다.'),ib(I.plus,'작업물 추가')),
 todo:()=>wg('할 일',d.refs.length?2:'',d.refs.length?`<div class="mk-rows">${['바퀴 그래프 W5에서 Kempe 사슬 바꾸기를 손으로 해 보기','목록 색칠의 예를 하나 만들기'].map(x=>`<label class="mk-row"><input type="checkbox"><span class="st-title">${x}</span><em>3장</em></label>`).join('')}</div>`:none('할 일이 없습니다.')),
 week:()=>wg('최근 7일','',`<div class="st-week mk-week">${[...'수목금토일월화'].map((x,i)=>`<span class="${d.last&&[0,2,5].includes(i)?'on':''}"><i></i>${x}</span>`).join('')}</div>`)}
 const ed=edit&&!phone,hid=Object.keys(WD).filter(k=>!W.includes(k))
 return `${ed?`<div class="wg is-editing"><div class="wg-bar"><b class="wg-state">배치 고치는 중</b><span class="wg-hint">제목 · 설명 · 진도 · 목차는 늘 위에 있습니다. 위젯만 옮기고 뺍니다.</span><button class="btn" data-act="reset">기본 배치로</button><span class="wg-add"><button class="btn" data-act="add">+ 위젯 추가</button>${adding?`<div class="wg-add-panel"><p class="wg-add-head">이 화면에 없는 위젯</p>${hid.map(k=>`<div class="wg-add-row"><span class="wg-add-text"><b>${WD[k][0]}</b><span>${WD[k][2]}</span></span><button class="btn" data-put="${k}">추가</button></div>`).join('')||'<span class="st-none">모두 넣었습니다.</span>'}</div>`:''}</span><button class="btn primary" data-act="done">완료</button></div>`:''}
 <div class="mk-two">${W.map(k=>`<div class="mk-w${k=='outs'?' full':''}${ed?' wg-item':''}" ${ed?`draggable="true"`:''} data-w="${k}">${ed?`<div class="wg-edit"><span class="icon-btn sm wg-handle">⋮⋮</span><b class="wg-name">${WD[k][0]}</b><span class="tag plain wg-size">${WD[k][1]}</span><button class="icon-btn sm muted" aria-label="제거" data-cutw="${k}">✕</button></div>`:''}<div class="wg-body">${B[k]()}</div></div>`).join('')}</div>${ed?'</div>':''}`}
function main(d,phone){const all=d.books.flatMap(b=>b.ch),done=all.filter(c=>c[1]=='done').length
 const cards=$$('.ocard',$('#t-cards').content).map(e=>e.outerHTML),outs=Array.from({length:d.outs},(_,i)=>cards[i%cards.length])
 const none=t=>`<div class="empty">${t}</div>`
 return `<section class="st-sec mk">
 ${phone?'':`<h2 class="st-h st-book-h"><span class="mk-name">${h(d.name)}</span><span class="sp"></span>${all.length?`<button class="btn mk-go">${I.play}이어서 하기</button>`:''}${ib(I.pencil,'수정')}</h2>`}
 ${d.desc?`<p class="mk-desc${more.desc||d.desc.length<=160?'':' cut'}">${h(d.desc)}</p>${d.desc.length>160?`<button class="a sm muted mk-more flat" data-more="desc">${more.desc?'접기':'더 보기'}</button>`:''}`:`<button class="a sm muted mk-more flat">＋ 설명 적기</button>`}
 ${all.length?`<div class="st-meta"><span class="st-prog"><span class="st-bar"><i style="width:${100*done/all.length}%"></i></span>${done}/${all.length}장</span><span>마지막 공부 ${d.last}</span></div>`:''}
 ${phone&&all.length?`<button class="btn mk-go wide">${I.play}이어서 하기</button>`:''}
 ${wg('목차',all.length?`책 · 강의 ${d.books.length}`:'',all.length?`<div class="mk-toc">${toc(d)}</div>`:none('책 · 강의가 없습니다. 오른쪽 ＋로 더합니다.'),ib(I.plus,'책 · 강의 추가'))}
 ${widgets(d,phone,none,outs)}
 </section>`}
const col=n=>({'Graph Theory':'#7c3aed','Linear Algebra':'#475569',Topology:'#4f46e5',Probability:'#0f766e','Number Theory':'#be185d','Category Theory':'#9333ea'})[n]??['#7c3aed','#475569','#4f46e5','#0f766e','#be185d','#9333ea'][n.charCodeAt(0)%6]
function home(d,phone){const t=document.createElement('div');t.innerHTML=$(phone?'#t-homep':'#t-home').innerHTML;const L=list(),rest=L.slice(3),box=$('.st-minis',t),tpl=$('.st-mini',box),cs=$$('.st-topic',t)
 cs.forEach((c,i)=>{const x=L[i];$('.st-name',c).textContent=x.n;c.dataset.t=x.n;$('.st-mono',c).textContent=x.n[0];if(topics>6||cur=='many')$('.st-sub',c).textContent=day(x.ago);if(i==0&&cur=='many')$('.st-steps-row span:last-child',c).textContent='20/70장'})
 $('.st-over-h span',t).textContent=rest.length;$$('.st-minis-more,.st-board-more',t).forEach(e=>e.remove())
 box.innerHTML=rest.slice(0,6).map(x=>{const c=tpl.cloneNode(true);c.dataset.t=x.n;const m=$('.st-mono',c);m.textContent=x.n[0];m.style.setProperty('--pc',col(x.n));$('.st-name',c).textContent=x.n;$('.st-sub',c).innerHTML=`<span class="st-steps">${Array.from({length:Math.min(x.t,12)},(_,i)=>`<i class="${i<x.o?'done':i==x.o&&x.o?'reading':''}"></i>`).join('')}</span>${x.t?`${x.o}/${x.t}장 · `:''}${x.ago==null?'시작 전':day(x.ago)}`;return c.outerHTML}).join('')
 if(rest.length>6||phone)box.insertAdjacentHTML('afterend',`<button class="a sm muted mk-more flat mk-tolist" data-v="list">${rest.length>6?rest.length-6+'개 더 보기':'목록 보기'}</button>`)
 return t.innerHTML}
const prog=x=>x.t?`<span class="mk-pg"><span class="st-bar"><i style="width:${100*x.o/x.t}%"></i></span>${x.o}/${x.t}장</span>`:'<span class="muted">장 없음</span>'
const stx=x=>x.g==0?GR[0]:x.g==3?'✓ 끝냄':`<span class="muted">${GR[x.g]}</span>`
const COLS=[['n','주제'],['g','상태'],['p','진도'],['b','책 · 강의'],['last','마지막 공부']]
const DS={'Graph Theory':'평면 그래프의 색칠을 중심으로 그래프 이론의 기본을 배운다','Linear Algebra':'내적 공간과 스펙트럼 정리까지 다시 정리한다','Topology':'기본군에서 호몰로지까지 대수적 위상수학의 기초를 배운다','Probability':'집중 부등식을 익혀 확률론적 방법에 쓴다'},NW={'Graph Theory':'Kempe chains and the five color theorem','Linear Algebra':'Spectral theorem','Topology':'Covering spaces'}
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
function listv(phone){const r=rows(phone);return `<div class="mk-list"><div class="page-find"><div class="pf"><label class="pf-box"><span class="pf-icon">${svg('<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16l4 4"></path>')}</span><input class="mk-q" type="search" placeholder="주제 · 책 이름" aria-label="주제 찾기" value="${h(q)}">${phone?'':'<kbd class="kbd pf-kbd">/</kbd>'}</label></div></div>
 <div class="pane-head bar3 lib-head"><span class="lib-head-left">주제 <span class="mk-cnt">${r.n}</span></span><div role="group" aria-label="상태" class="lib-head-mid mk-pills">${['모두',...GR].map((g,i)=>`<button type="button" aria-pressed="${st==i-1}" class="pop-chip pick${st==i-1?' on':''}" data-st="${i-1}"><span class="pop-chip-t">${g}</span></button>`).join('')}</div><div class="lib-head-right">${blk?`<select class="mk-sort btn sm" aria-label="정렬">${[["last","최근 공부"],["n","이름"],["p","진도"]].map(([k,t])=>`<option value="${k}"${sort[0]==k?" selected":""}>${t}</option>`).join("")}</select>`:""}<button class="btn sm">+ 주제 추가</button></div></div>
 <div class="${blk?'mk-blks':'lt-table kl-table'}" aria-label="주제 목록">${r.html}</div></div>`}
function side(d){const box=$('#desk .cn-side');$$(':scope>:not(.side-tabbar)',box).forEach(e=>e.remove())
 const [a,b]=$$('.side-head-views button',box);if(view!='topic')tab='nav';b.disabled=view!='topic';a.classList.toggle('on',tab=='nav');b.classList.toggle('on',tab=='toc');b.dataset.tip=view=='topic'?'목차':'이 화면에는 목차가 없습니다';a.onclick=()=>{tab='nav';draw()};b.onclick=()=>{tab='toc';draw()}
 let s=''
 if(tab=='nav'){const L=list(),R=L.filter(x=>x.ago!=null).slice(0,5),me=view=='topic'?d.name:'';if(me&&!R.some(x=>x.n==me))R.push(L.find(x=>x.n==me)??{n:me,o:0,t:0})
 s=`<div class="set-side"><div class="side-quick"><button class="nav${view=='home'?' on':''}" data-v="home"><span class="q-ico">${I.study}</span><span class="label">공부</span></button><button class="nav mk-lrow${view=='list'?' on':''}" data-v="list" aria-expanded="${unf}"><span class="q-ico">${I.list}</span><span class="label">목록</span><span class="n">${L.length}</span><span class="chev${unf?' open':''}" data-fold="1" title="${unf?'최근 주제 접기':'최근 주제 펴기'}">›</span></button>${unf?`<div class="tree-notes side-sub">${R.map(x=>`<button class="nav tree-note${x.n==me?' on':''}" data-t="${h(x.n)}" title="${h(x.n)}"><span class="label">${h(x.n)}</span><span class="n">${x.t?x.o+'/'+x.t:''}</span></button>`).join('')}</div>`:''}</div></div>`
 }else s=`<div class="side-toc sec-toc side-toc-full">${d.books.map((b,bi)=>`<button class="toc-row" data-to="${bi}"><span class="label">${h(b.t)}</span></button>`+b.ch.map((c,i)=>`<button class="toc-row sub${c[1]=='reading'?' on':''}" data-go="${bi}-${i}">${mark(c[1])}<span class="label">${i+1}. ${h(c[0])}</span></button>`).join('')).join('')}${['참고 자료','노트','작업물'].map(x=>`<button class="toc-row" data-sec="${x.replace(' ','')}"><span class="label">${x}</span></button>`).join('')}</div>`
 box.insertAdjacentHTML('beforeend',s)}
function D0(){if(!pick)return S[cur];const x=list().find(x=>x.n==pick);return {name:x.n,desc:'',last:x.ago==null?'없음':day(x.ago),refs:[],notes:[],outs:0,books:x.t?[{t:x.b[0],k:'책',ch:Array.from({length:x.t},(_,i)=>['Chapter '+(i+1),i<x.o?'done':i==x.o&&x.o?'reading':''])}]:[]}}
function draw(){const d=D0();for(const [q,p] of [['#desk',0],['#phone',1]]){const m=$(q+' .st-main'),y=m.scrollTop;m.innerHTML=view=='home'?home(d,p):view=='list'?listv(p):main(d,p);m.classList.toggle('mk-flush',view=='list');m.scrollTop=y}
 $('#phone .ph-bar-name').textContent=view=='topic'?d.name:view=='list'?'주제 목록':'공부';side(d)
 for(const b of $$('.sandbox-bar'))b.innerHTML='<span>화면</span>'+[['home','공부'],['list','목록'],['topic','주제']].map(([k,t])=>`<button data-v="${k}" class="${k==view?'on':''}">${t}</button>`).join('')+'<span class="mk-gap">목록</span>'+[['1','블럭'],['0','표']].map(([k,t])=>`<button data-blk="${k}" class="${(k=='1')==blk?'on':''}">${t}</button>`).join('')+'<span class="mk-gap">내용</span>'+[['normal','보통'],['many','많을 때'],['empty','새 주제']].map(([k,t])=>`<button data-s="${k}" class="${k==cur?'on':''}">${t}</button>`).join('')+'<span class="mk-dt">주제 수</span>'+[6,25,60].map(n=>`<button data-n="${n}" class="mk-dt ${n==topics?'on':''}">${n}</button>`).join('')+`<button data-act="edit" class="mk-dt ${edit?'on':''}">배치 고치기</button>`
 $('.mk-layout')?.classList.toggle('on',edit);$('.mk-layout')?.toggleAttribute('hidden',view!='topic')}
document.addEventListener('input',e=>{if(e.target.closest('.mk-q')){q=e.target.value;const b=e.target.closest('.mk-list'),r=rows(!!b.closest('#phone'));$('.lt-table,.mk-blks',b).innerHTML=r.html;$('.mk-cnt',b).textContent=r.n}})
document.addEventListener('change',e=>{if(e.target.matches('.mk-sort')){sort=[e.target.value,e.target.value=='n'?1:-1];draw()}})
let dg=null;document.addEventListener('dragstart',e=>{const w=e.target.closest?.('[data-w]');if(w&&edit){dg=w.dataset.w;e.dataTransfer.setData('text',dg)}})
document.addEventListener('dragover',e=>{if(dg&&e.target.closest('[data-w]'))e.preventDefault()})
document.addEventListener('drop',e=>{const w=e.target.closest('[data-w]');if(!dg||!w)return;e.preventDefault();const to=W.indexOf(w.dataset.w);W=W.filter(k=>k!=dg);W.splice(to,0,dg);dg=null;draw()})
document.addEventListener('click',e=>{const t=e.target.closest('[data-blk],[data-fold],[data-v],[data-t],[data-st],[data-sort],[data-n],[data-act],[data-put],[data-cutw],[data-s],[data-more],[data-ch],[data-to],[data-go],[data-sec],.mk-go');if(!t)return
 const D=t.dataset,m=[...$$('.st-main')].find(x=>x.offsetParent)
 const top=()=>{draw();m.scrollTop=0}
 if(D.blk){blk=D.blk=='1';view='list';sort=['last',-1];top()}
 else if(D.fold){unf=!unf;draw()}
 else if(D.v){if(D.v=='list'&&t.closest('.side'))unf=view=='list'?!unf:true;view=D.v;if(view=='topic')pick=null;edit=false;top()}
 else if(D.t){pick=D.t==S[cur].name?null:D.t;view='topic';open={};more={};edit=false;top()}
 else if(D.st){st=st==+D.st?-1:+D.st;draw()}
 else if(D.sort){sort=sort[0]==D.sort?[D.sort,-sort[1]]:[D.sort,D.sort=='last'?-1:1];draw()}
 else if(D.n){topics=+D.n;q='';st=-1;pick=null;draw()}
 else if(D.act){const k=D.act;if(k=='edit'){edit=!edit;view='topic'};if(k=='done')edit=false;if(k=='reset')W=['refs','notes','outs'];adding=k=='add'?!adding:false;draw();if(k=='edit'&&edit)$('.wg-bar',m)?.scrollIntoView({block:'center'})}
 else if(D.put){W.push(D.put);draw()}
 else if(D.cutw){W=W.filter(k=>k!=D.cutw);draw()}
 else if(D.s){cur=D.s;pick=null;open={};more={};draw();m.scrollTop=0}
 else if(D.more){more[D.more]=!more[D.more];draw()}
 else if(D.ch){open[D.ch]=t.getAttribute('aria-expanded')!='true';draw()}
 else if(D.go){const [b]=D.go.split('-');more['b'+b]=1;open[D.go]=true;draw();$(`[data-ch="${D.go}"]`,m)?.scrollIntoView({block:'start'})}
 else if(D.to)$$('.mk-book',m)[D.to]?.scrollIntoView({block:'start'})
 else if(D.sec)$('#s-'+D.sec,m)?.scrollIntoView({block:'start'})
 else {const r=$('.st-mark.reading',m);r?.closest('.mk-ch')?.scrollIntoView({block:'start'})}})
$('#desk .rail-r').insertAdjacentHTML('beforeend',`<span class="sp"></span><button class="rail-btn mk-layout" data-act="edit" title="배치 고치기" aria-label="배치 고치기"><svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"></rect><rect x="13" y="4" width="7" height="7" rx="1.5"></rect><rect x="4" y="13" width="7" height="7" rx="1.5"></rect><rect x="13" y="13" width="7" height="7" rx="1.5"></rect></svg></button>`)
draw()
}

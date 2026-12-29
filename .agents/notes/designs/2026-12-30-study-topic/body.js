{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)]
const svg=(d,x='')=>`<svg viewBox="0 0 24 24"${x}>${d}</svg>`
const I={check:svg('<path d="M5 12.5l4.5 4.5L19 7.5"></path>'),pencil:svg('<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"></path><path d="M13.5 7.5l3 3"></path>'),play:svg('<path d="M8 5.5v13l10-6.5z"></path>'),plus:svg('<path d="M12 5v14M5 12h14"></path>'),dia:svg('<path d="M12 3.5l8.5 8.5-8.5 8.5L3.5 12z"></path>'),study:$('#desk .side-quick .q-ico')?.innerHTML??''}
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
let cur='normal',tab='nav',open={},more={}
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
function main(d,phone){const all=d.books.flatMap(b=>b.ch),done=all.filter(c=>c[1]=='done').length
 const cards=$$('.ocard',$('#t-cards').content).map(e=>e.outerHTML),outs=Array.from({length:d.outs},(_,i)=>cards[i%cards.length])
 const none=t=>`<div class="empty">${t}</div>`
 return `<section class="st-sec mk">
 ${phone?'':`<h2 class="st-h st-book-h"><span class="mk-name">${h(d.name)}</span><span class="sp"></span>${all.length?`<button class="btn mk-go">${I.play}이어서 하기</button>`:''}${ib(I.pencil,'수정')}</h2>`}
 ${d.desc?`<p class="mk-desc${more.desc||d.desc.length<=160?'':' cut'}">${h(d.desc)}</p>${d.desc.length>160?`<button class="a sm muted mk-more flat" data-more="desc">${more.desc?'접기':'더 보기'}</button>`:''}`:`<button class="a sm muted mk-more flat">＋ 설명 적기</button>`}
 ${all.length?`<div class="st-meta"><span class="st-prog"><span class="st-bar"><i style="width:${100*done/all.length}%"></i></span>${done}/${all.length}장</span><span>마지막 공부 ${d.last}</span></div>`:''}
 ${phone&&all.length?`<button class="btn mk-go wide">${I.play}이어서 하기</button>`:''}
 ${wg('목차',all.length?`책 · 강의 ${d.books.length}`:'',all.length?`<div class="mk-toc">${toc(d)}</div>`:none('책 · 강의가 없습니다. 오른쪽 ＋로 더합니다.'),ib(I.plus,'책 · 강의 추가'))}
 <div class="mk-two">${wg('참고 자료',d.refs.length||'',d.refs.length?`<div class="mk-rows">${cut('refs',d.refs,5,r=>`<button class="mk-row"><span class="mk-l"><span class="st-title">${h(r[0])}</span>${r[1]?`<small>${h(r[1])}</small>`:''}</span><em>${r[2]}</em></button>`)}</div>`:none('장의 「읽을 것」에 더한 문헌이 모입니다.'),ib(I.plus,'참고 자료 추가'))}
 ${wg('노트',d.notes.length||'',d.notes.length?`<div class="mk-rows">${cut('notes',d.notes,6,r=>`<div class="mk-row">${chip(r)}<em>${[stt[r[0]],r[2]].filter(Boolean).join(' · ')}</em></div>`)}</div>`:none('공부하며 쓴 노트가 모입니다.'),ib(I.plus,'노트 추가'))}</div>
 ${wg('작업물',d.outs||'',d.outs?`<div class="mk-cards">${cut('outs',outs,phone?2:4,x=>x).replace(/<button class="a sm muted mk-more"/,'<button class="a sm muted mk-more flat wide"')}</div>`:none('이 주제에 이은 작업물이 모입니다.'),ib(I.plus,'작업물 추가'))}
 </section>`}
function side(d){const box=$('#desk .cn-side');$$(':scope>:not(.side-tabbar)',box).forEach(e=>e.remove())
 const [a,b]=$$('.side-head-views button',box);b.disabled=false;a.classList.toggle('on',tab=='nav');b.classList.toggle('on',tab=='toc');b.dataset.tip='목차';a.onclick=()=>{tab='nav';draw()};b.onclick=()=>{tab='toc';draw()}
 let s=''
 if(tab=='nav'){const L=10,rows=more.side?d.side:d.side.slice(0,L)
  s=`<div class="side-quick"><button class="nav"><span class="q-ico">${I.study}</span><span class="label">공부</span></button></div><div class="side-name">주제<span class="side-name-act">${ib(I.plus,'주제 추가').replace('icon-btn','icon-btn sm muted')}</span></div><div class="side-tree">${rows.map(([n,c,k])=>{const on=n==d.name;return `<div class="tree-head${on?' on':''}${on&&k?' open':''}"><span class="tree-chev">${k?'<span>›</span>':''}</span><button class="tree-name" title="${h(n)}">${h(n)}</button><span class="n">${c}</span></div>${on&&k?`<div class="tree-notes">${k.map((x,i)=>`<button class="nav tree-note" data-to="${i}" title="${h(x)}"><span class="label">${h(x)}</span><span class="n">${d.books[i].k}</span></button>`).join('')}</div>`:''}`}).join('')}${d.side.length>L?`<button class="a sm muted mk-more" data-more="side">${more.side?'접기':`주제 ${d.side.length-L}개 더 보기`}</button>`:''}</div>`
 }else s=`<div class="side-toc sec-toc side-toc-full">${d.books.map((b,bi)=>`<button class="toc-row" data-to="${bi}"><span class="label">${h(b.t)}</span></button>`+b.ch.map((c,i)=>`<button class="toc-row sub${c[1]=='reading'?' on':''}" data-go="${bi}-${i}">${mark(c[1])}<span class="label">${i+1}. ${h(c[0])}</span></button>`).join('')).join('')}${['참고 자료','노트','작업물'].map(x=>`<button class="toc-row" data-sec="${x.replace(' ','')}"><span class="label">${x}</span></button>`).join('')}</div>`
 box.insertAdjacentHTML('beforeend',s)}
function draw(){const d=S[cur];for(const [q,p] of [['#desk',0],['#phone',1]]){const m=$(q+' .st-main'),y=m.scrollTop;m.innerHTML=main(d,p);m.scrollTop=y}
 $('#phone .ph-bar-name').textContent=d.name;side(d)
 for(const b of $$('.sandbox-bar'))b.innerHTML='시안(예제 자료) '+[['normal','보통'],['many','내용이 많을 때'],['empty','새 주제']].map(([k,t])=>`<button data-s="${k}" class="${k==cur?'on':''}">${t}</button>`).join('')}
document.addEventListener('click',e=>{const t=e.target.closest('[data-s],[data-more],[data-ch],[data-to],[data-go],[data-sec],.mk-go');if(!t)return
 const D=t.dataset,m=[...$$('.st-main')].find(x=>x.offsetParent)
 if(D.s){cur=D.s;open={};more={};draw();m.scrollTop=0}
 else if(D.more){more[D.more]=!more[D.more];draw()}
 else if(D.ch){open[D.ch]=t.getAttribute('aria-expanded')!='true';draw()}
 else if(D.go){const [b]=D.go.split('-');more['b'+b]=1;open[D.go]=true;draw();$(`[data-ch="${D.go}"]`,m)?.scrollIntoView({block:'start'})}
 else if(D.to)$$('.mk-book',m)[D.to]?.scrollIntoView({block:'start'})
 else if(D.sec)$('#s-'+D.sec,m)?.scrollIntoView({block:'start'})
 else {const r=$('.st-mark.reading',m);r?.closest('.mk-ch')?.scrollIntoView({block:'start'})}})
draw()
}

{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const V={승인:'승인',기각:'기각 (안 됨)','의견 보내기':'의견 보냄','미정으로 두기':'미정',폐기:'폐기'}
const DOT={'진행 중':'in-progress',완료:'solved','일시 정지':'blocked',중단:'stopped'}
const fresh=()=>({state:'진행 중',verdict:'미정',canon:[],seen:false,next:null,after:[],reason:'',edit:null})
let st={sc:'a',w:'mac',pin:'pin',life:0,t:{a:fresh(),b:fresh(),c:fresh()}},ui={sel:{},open:{},cand:false,q:'',hist:{},notes:false,chg:false},dlg=null,last=null
const id=()=>st.sc=='f'?'a':st.sc,X=()=>TASKS[id()],S=()=>st.t[id()]
const frozen=()=>st.sc=='f'||S().state=='완료'
const at=n=>`<button class="a ref" data-at="${n}">#${n}</button>`
const tag=(t,c='')=>`<span class="tag ${c}">${esc(t)}</span>`
const wg=(t,note,right,body,cls='')=>`<section class="wg-box ${cls}" aria-label="${t}"><header class="pane-head wg-head"><h2 class="wg-title">${t}</h2>${note?`<span class="wg-note">${note}</span>`:''}<span class="sp"></span>${right||''}</header>${body}</section>`
const nexts=()=>S().next??=X().next.map(n=>({s:'제안',...n}))
// 작업 요약
const summary=()=>{const x=X(),s=S(),stop=s.state!='진행 중'
return wg('작업 요약','','',`<dl class="sum"><dt>지금까지의 답</dt><dd><p class="ans">${esc(x.ans)}</p><p class="muted">근거 ${x.ansRef.map(at).join(' ')} · 판정 ${V[s.verdict]??'미정'}</p></dd>
${s.seen?'':`<dt>달라진 것</dt><dd><ul class="chg">${x.chg.map(c=>`<li>${esc(c)}</li>`).join('')}</ul><p class="muted">${x.since} · <button class="a" data-act="seen">확인함</button></p></dd>`}
${stop?`<dt>${s.state}</dt><dd><p>${s.state=='중단'?'이유':'다시 볼 조건'}: ${esc(s.reason)}</p><p><button class="btn sm" data-act="resume">${s.state=='중단'?'중단 취소':'다시 시작'}</button></p></dd>`:s.asked?'':`<dt>정할 것</dt><dd class="dec"><p><b>${esc(x.dec)}</b></p><button class="btn primary" data-act="check">점검하기</button></dd>`}</dl>`)}
// 비교: 줄을 고르면 옆(넓은 칸) 또는 바로 아래(좁은 칸)
const detail=k=>{const x=X(),d=x.det[k],isN=/^\d+$/.test(k),a=isN&&x.at(+k),cur=!frozen()&&k==String(x.now.n)
return `<div class="det"><p class="dh">${isN?(cur?'현재 시도':'선택한 시도')+` #${k}`:x.type=='검증'?'선택한 조건':'기준'}</p><h3>${esc(d.t??a.t)}</h3>
<dl class="kv"><dt>확인</dt><dd>${esc(d.f)}</dd><dt>해석</dt><dd>${esc(d.m)}</dd>${d.l?`<dt>한계</dt><dd>${esc(d.l)}</dd>`:''}${d.a?`<dt>시도</dt><dd>${d.a.map(at).join(' ')}</dd>`:''}${d.ref?.length?`<dt>근거</dt><dd>${refs(d.ref)}</dd>`:''}</dl></div>`}
const refs=r=>r.map(q=>Array.isArray(q)?`<button class="a" data-sc="f">${q[1]}</button>`:`<button class="a" data-say="${esc(q)}">${esc(q)}</button>`).join(' · ')
const selOf=()=>{const x=X(),v=ui.sel[id()];return x.cmp.rows.some(r=>r[0]==v)?v:x.sel}
const compare=()=>{const x=X(),c=x.cmp,k=selOf()
return `<div class="md"><div class="ls"><p class="lh"><b>${c.t}</b><span>${c.u}</span></p>${c.rows.map(([i,l,s,v,vt,m])=>`<button class="rw ${i==k?'on':''}" data-sel="${i}" aria-pressed="${i==k}"><span class="nm"><b>${/^\d+$/.test(i)?`<i>#${i}</i> `:''}${esc(l)}</b><small>${esc(s)}${m?` · ${m}`:''}</small></span><span class="br" aria-hidden="true">${v==null?'':`<i class="${v>c.lim?'over':''}" style="width:${Math.min(100,v/c.max*100)}%"></i>`}<u style="left:${c.lim/c.max*100}%"></u></span><span class="vl">${vt}</span></button>${i==k?`<div class="in">${detail(k)}</div>`:''}`).join('')}</div><div class="sd">${detail(k)}</div></div>`}
// 공통 영역: 고른 대상과 관계없이 그대로다
const stateTag=n=>n.s=='확정'?tag('확정 · 사용자','strong'):n.s=='보류'?tag('보류','line dim'):tag('제안 · '+n.by,'line')
const common=()=>{const x=X(),n=x.now,s=S(),hold=s.state!='진행 중',ns=nexts(),top=ns.find(q=>q.s=='확정')??ns.find(q=>q.rec)??ns[0],list=ui.cand?ns:top?[top]:[]
return `<div class="cm" data-common><div class="cw"><p class="dh">${n.n?`현재 시도 #${n.n}`:'현재 시도 없음'} <span>${hold?s.state:n.s}</span></p><p><b>${hold&&!n.n?'새 시도를 시작하지 않습니다':esc(n.t)}</b></p>${hold&&!n.n?'':`<p class="muted">까닭: ${esc(n.why)}</p>`}</div>
<div class="cw"><p class="dh">다음 단계 <span>${ns.length?`후보 ${ns.length}`:''}</span></p>${ns.length?'':`<p class="muted">다음 단계가 없습니다. ${s.asked?'':'점검 결과에 따라 정합니다.'}</p>`}
${list.map(q=>{const i=ns.indexOf(q);return `<div class="cd"><p><b>${esc(q.t)}</b> ${q.rec?tag('추천'):''}${hold&&q.s!='보류'?tag('보류','line dim'):stateTag(q)}</p>${s.edit===i?`<form class="add" data-edit="${i}"><input id="ed" value="${esc(q.t)}" aria-label="다음 단계 고치기"><button class="btn sm">저장</button></form>`:`<p class="muted">${esc(q.why||'이유를 아직 적지 않았습니다.')}</p>${hold?'':`<p class="ac">${q.s=='확정'?`<button class="a" data-un="${i}">확정 취소</button>`:`<button class="a" data-fix="${i}">확정하기</button>`} · <button class="a" data-ed="${i}">고치기</button></p>`}`}</div>`}).join('')}
${hold?'':`<p class="ac">${ns.length>1?`<button class="a" data-act="cand">${ui.cand?'접기':`다른 후보 ${ns.length-1}개 보기`}</button> · `:''}<button class="a" data-act="new">후보 내기</button></p>${ui.neu?`<form class="add" data-new><input id="nw" placeholder="다음에 시도할 것" aria-label="다음에 시도할 것"><button class="btn sm">더하기</button></form>`:''}`}</div></div>`}
const band=()=>{const x=X(),ns=nexts(),n=ns.find(q=>q.s=='확정')??ns.find(q=>q.rec)??ns[0];return `<div class="bandx" data-band hidden><p><b>현재${x.now.n?' #'+x.now.n:''}</b> ${esc(x.now.t)}</p><p><b>다음</b> ${n?`${esc(n.t)} <span class="muted">${n.s}</span>`:'없음'}</p><button class="btn sm" data-act="tocommon">보기</button></div>`}
// 지난 시도: 줄을 누르면 그 자리에서 펼친다. 위의 고르기는 그대로다
const past=n=>{const x=X(),d=x.det[n]
if(!d)return `<div class="pd muted">이 시도의 자세한 글은 시안에서 줄였습니다.</div>`
return `<div class="pd"><dl class="kv"><dt>결과</dt><dd>${esc(d.f)}</dd><dt>당시 판단</dt><dd>${esc(d.j??'아직 없습니다.')}</dd>${d.go?`<dt>다음으로</dt><dd>${at(d.go)} ${esc(d.why)}</dd>`:''}${d.ref?.length?`<dt>근거</dt><dd>${refs(d.ref)}</dd>`:''}</dl></div>`}
const hrow=n=>{const a=X().at(n),o=ui.open[id()]==n;return `<li><button class="hr" data-open="${n}" aria-expanded="${o}"><i>#${n}</i><b>${esc(a.t)}</b><span>${a.r}</span><em class="${a.run?'run':a.ok?'ok':''}">${a.lab??(a.run?(frozen()?'멈춤':'진행 중'):a.ok?'기준 안':'기준 밖')}</em></button>${o?past(n):''}</li>`}
const history=()=>{const x=X(),q=ui.q.trim(),all=Array.from({length:x.no},(_,i)=>x.no-i),hit=q?all.filter(n=>`#${n} ${x.at(n).t} ${x.at(n).r}`.includes(q)):[]
const g=ui.hist[id()]??0
return wg('지난 시도',`${x.no}건`,x.no>10?`<input class="find" id="find" type="search" value="${esc(ui.q)}" placeholder="이름, 번호, 점 수" aria-label="시도 찾기">`:'',q?`<ul class="hl">${hit.slice(0,12).map(hrow).join('')}</ul>${hit.length?`<p class="more muted">${hit.length}건 찾음${hit.length>12?', 앞의 12건을 보입니다':''}</p>`:`<p class="more">「${esc(q)}」에 맞는 시도가 없습니다. <button class="a" data-act="clear">찾기 지우기</button></p>`}`
:x.no<=10?`<ul class="hl">${all.map(hrow).join('')}</ul>`:x.groups.map(([n,f,t,s],i)=>`<div class="gp"><button class="gh" data-gp="${i}" aria-expanded="${g===i}"><span class="ch">›</span><span><b>${n}</b> <small>${t-f+1}건 · #${f}~#${t}</small><br><span class="gs">${esc(s)}</span></span></button>${g===i?`<ul class="hl">${all.filter(k=>k>=f&&k<=t).slice(0,ui.all?99:5).map(hrow).join('')}</ul>${t-f>4?`<p class="more"><button class="a" data-act="all">${ui.all?'최근 5건만 보기':`${t-f-4}건 더 보기`}</button></p>`:''}`:''}</div>`).join(''))}
const notes=()=>{const x=X(),c=st.sc=='f'?[x.notes[0][0]]:S().canon
return wg('노트와 작업물',`${x.notes.length}개`,'',`<ul class="nl">${x.notes.map(([k,t,s])=>`<li><button class="a strong" data-say="${esc(t)}">${esc(t)}</button> ${c.includes(k)?tag('정본','strong'):''}${c.includes(k)&&st.sc=='f'&&st.life?tag('다시 확인','caution'):''}<p class="muted">${esc(s)}</p></li>`).join('')}</ul>`)}
// 동결한 작업
const freeze=()=>{const x=X(),r=x.rec,s=S(),L=st.sc=='f'?st.life:0,v=st.sc=='f'?'승인':V[s.verdict]
const after=st.sc=='f'?[['이어서','k점을 256개까지 줄이기','진행 중','b'],...(L?[[L==2?'정정':'재검증','기준값을 더 촘촘한 격자로 다시 계산하기',L==2?'완료':'진행 중']]:[])]:s.after.map(t=>['이어서',t[1],'방금 만듦',t[0]])
return `${L?`<div class="al"><p><b>${L==1?'이 결론을 다시 확인하고 있습니다.':'이 결론은 정정되었습니다.'}</b> ${L==1?'새 증거: 기준값을 구한 격자가 거칠었을 수 있습니다.':'기준값을 다시 계산하니 320점의 최대 오차가 0.000102t였습니다. 다섯 조건 중 네 조건만 맞춥니다.'}</p><button class="a" data-say="재검증 작업">재검증 작업 열기</button></div>`:''}
${wg('연구 결론','동결한 기록 · 읽기만 합니다',tag('판정 '+v,'line')+(L?tag(L==1?'다시 확인':'정정됨','caution'):''),`<p class="ans fz">${esc(r.결론)}</p><dl class="kv rec"><dt>목표</dt><dd>${r.목표}</dd><dt>조건</dt><dd>${r.조건}</dd><dt>근거</dt><dd>${x.ansRef.map(at).join(' ')} · ${refs([x.notes[0][1]])}</dd><dt>한계</dt><dd>${r.한계}</dd><dt>시도 이력</dt><dd>${x.no}건을 아래에 그대로 보존합니다.</dd></dl>`)}
${wg('뒤에 이어진 기록',after.length?`${after.length}개`:'','',after.length?`<ul class="nl">${after.map(([k,t,z,g])=>`<li>${tag(k,'line')}<button class="a strong" ${g&&TASKS[g]?`data-sc="${g}"`:`data-say="${esc(t)}"`}>${esc(t)}</button> <span class="muted">${z}</span></li>`).join('')}</ul>`:'<p class="more muted">아직 없습니다. 후속 작업이나 정정이 생기면 여기에 이어집니다.</p>')}
${wg('후속 물음','추진하기로 정하면 새 작업이 됩니다','',(l=>l.length?`<ul class="nl">${l.map(([k,t,y,w])=>`<li class="fq"><div>${tag(y,'line')}<b>${esc(t)}</b><p class="muted">${esc(w)}</p></div><button class="btn sm" data-go="${k}">새 작업으로 시작</button></li>`).join('')}</ul>`:'<p class="more muted">남은 후속 물음이 없습니다.</p>')(x.fq.filter(q=>!(st.sc=='f'&&q[0]=='b')&&!s.after.some(a=>a[0]==q[0]))))}
${wg('비교','','',compare())}${history()}${notes()}`}
const page=()=>{const x=X(),z=st.sc=='f'?'완료':S().state
return `<div class="pg"><header class="hd"><button class="a" data-say="작업 목록">← 작업</button><h1>${esc(x.title)}</h1><p class="meta"><span class="stt"><i class="d ${DOT[z]}"></i>${z}${frozen()?' · 동결':''}</span>${tag(x.type,'strong')}</p><p class="aim">${esc(x.aim)}</p>${x.prev?`<p class="prev">앞 작업: <button class="a" data-sc="f">${x.prev[2]}</button> <span class="muted">완료 · 320점</span>${st.life?` ${tag(st.life==1?'앞 작업의 결론 다시 확인 중':'앞 작업의 결론이 정정됨 · 다시 확인','caution')}`:''}</p>`:''}</header>
${frozen()?freeze():`${summary()}${wg('현재 연구','','',compare()+common())}${history()}${notes()}`}</div>`}
// 점검 창
const chkOpen=()=>{const c=X().chk;dlg={v:c.v,s:c.st,n:c.v=='미정'?[]:c.st=='완료'?X().notes.filter(n=>n[3]).map(n=>n[0]):[],r:'',f:[]};draw();$('.dialog')?.focus()}
const chk=()=>{const x=X(),c=x.chk,d=dlg,cut=c.v=='기각',end=d.s=='완료',ask=d.s=='중단'||d.s=='일시 정지'
const seg=(k,vs)=>`<div class="opt" role="group">${vs.map(v=>`<button data-d="${k}" data-v="${v}" class="${d[k]==v?'on':''}" aria-pressed="${d[k]==v}">${v}</button>`).join('')}</div>`
const noV=end&&(d.v=='미정으로 두기'||d.v=='의견 보내기'),bad=noV||(ask&&!d.r.trim())
const diff=[['연구 판정','미정',V[d.v]],['작업 상태','진행 중',end?'완료 · 동결':d.s],['정본',S().canon.length+'개',(S().canon.length+d.n.length)+'개']]
return `<div class="overlay"><div class="dialog wide ck" role="dialog" aria-modal="true" aria-label="점검" tabindex="-1"><div class="dialog-head">점검</div><div class="dialog-body">
<div class="gl"><p><b>연구 목적: ${c.goal[0]}</b></p><p>${c.goal[1]}</p></div>
<section><h3>연구 판정</h3><p>「${esc(c.claim)}」</p>${seg('v',c.vs)}<p class="muted">${{승인:'이 결론을 확인한 것으로 남깁니다.',기각:'반례로 아니라고 확인한 결론을 남깁니다.','의견 보내기':'에이전트가 고쳐 다시 보고합니다.','미정으로 두기':'판정하지 않아도 에이전트는 이어서 연구합니다.',폐기:'이 주장을 쓰지 않습니다. 틀렸다고 확인한 것은 아닙니다.'}[d.v]}</p></section>
<section><h3>작업 상태</h3>${seg('s',['진행 중','완료','일시 정지','중단'])}<p class="muted">${{'진행 중':'에이전트가 다음 단계를 이어 갑니다.',완료:'결론을 동결합니다. 추가 연구는 새 작업으로 잇습니다.','일시 정지':'나중에 이 작업을 이어 갑니다. 다음 단계는 보류합니다.',중단:'목적을 달성하지 못한 채 끝냅니다.'}[d.s]}</p>
${ask?`<label class="field"><span>${d.s=='중단'?'중단하는 이유':'다시 볼 조건'}</span><input id="why" value="${esc(d.r)}" placeholder="${d.s=='중단'?'예: 더 줄여도 쓸 곳이 없음':'예: 새 배치 방법이 나오면'}"></label>`:''}
${noV?'<p class="warn">완료하려면 연구 판정을 먼저 정해야 합니다.</p>':''}</section>
<section><h3>정본으로 올릴 노트</h3>${x.notes.filter(n=>!S().canon.includes(n[0])).map(([k,t])=>`<label class="ckb"><input type="checkbox" data-n="${k}" ${d.n.includes(k)?'checked':''}> ${esc(t)}</label>`).join('')}</section>
${end?`<section><h3>동결할 내용</h3><dl class="kv">${Object.entries(x.rec).map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}<dt>근거와 이력</dt><dd>근거 ${x.ansRef.map(n=>'#'+n).join(', ')}, 시도 ${x.no}건</dd></dl>${x.now.n?`<p>진행 중인 #${x.now.n}은 멈추고, 지금까지의 기록을 남깁니다.</p>`:''}</section>
<section><h3>후속 물음</h3><p class="muted">고르지 않으면 물음으로만 남고, 새 작업은 만들지 않습니다.</p>${x.fq.map(([k,t,y])=>`<label class="ckb"><input type="checkbox" data-f="${k}" ${d.f.includes(k)?'checked':''}> 지금 새 작업으로 시작: ${esc(t)} ${tag(y,'line')}</label>`).join('')}</section>`:''}
</div><div class="df"><ul>${diff.map(([k,a,b])=>`<li class="${a==b?'':'ch'}"><span>${k}</span>${a==b?`${a} 유지`:`${a} → <b>${b}</b>`}</li>`).join('')}</ul></div><div class="dialog-foot"><button class="btn" data-act="dno">취소</button><button class="btn primary" data-act="dok" ${bad?'disabled':''}>${end?'확정하고 동결':'확정'}</button></div></div></div>`}
let ob=null
const frame=pin=>`<div class="fr ${st.w}" data-pin="${pin}"><div class="scr" tabindex="0" aria-label="작업 화면">${page()}</div>${pin=='pin'&&!frozen()?band():''}</div>`
const draw=keep=>{const pos=$$('.scr').map(e=>e.scrollTop),f=document.activeElement?.id,cp=document.activeElement?.selectionStart,dp=$('.dialog-body')?.scrollTop
const pins=st.pin=='both'?['pin','flow']:[st.pin]
$('#stage').innerHTML=pins.map(p=>`<div class="col">${pins.length>1?`<p class="cap">${p=='pin'?'고정':'본문과 함께'}</p>`:''}${frame(p)}</div>`).join('');$('#dlg').innerHTML=dlg?chk():''
if(keep!='top')$$('.scr').forEach((e,i)=>e.scrollTop=pos[i]??pos[0]??0);if(dp)$('.dialog-body')&&($('.dialog-body').scrollTop=dp)
if(f){const e=document.getElementById(f);if(e){e.focus({preventScroll:true});try{e.setSelectionRange(cp,cp)}catch{}}}
$$('.mk [data-sc]').forEach(b=>b.classList.toggle('on',b.dataset.sc==st.sc));$$('[data-w]').forEach(b=>b.classList.toggle('on',b.dataset.w==st.w));$$('[data-p]').forEach(b=>b.classList.toggle('on',b.dataset.p==st.pin));$$('[data-l]').forEach(b=>b.classList.toggle('on',+b.dataset.l==st.life))
$('#life').hidden=st.sc!='f';$('#pins').hidden=frozen();$('#when').textContent=st.sc=='f'?['8월 14일에 동결한 작업을 다시 연 화면입니다.','결론과 어긋나는 증거가 나온 뒤의 화면입니다.','재검증에서 결론이 바뀐 뒤의 화면입니다.'][st.life]:`${X().day}에 다시 연 화면입니다.`;$('#when').textContent+=' 값은 모두 예시입니다.'
ob?.disconnect();ob=new IntersectionObserver(es=>es.forEach(e=>{const b=$('[data-band]',e.target.closest('.fr'));if(b)b.hidden=e.isIntersecting}),{threshold:.15});$$('[data-common]').forEach(e=>ob.observe(e))}
let tm;const say=(t,undo)=>{const e=$('#toast');e.innerHTML=esc(t)+(undo?' <button class="a toast-action" data-act="undo">되돌리기</button>':'');e.classList.add('show');clearTimeout(tm);tm=setTimeout(()=>e.classList.remove('show'),undo?9000:2600)}
const jump=(s,b)=>{const e=$(s,b?.closest('.fr')??$('.fr'));e?.scrollIntoView({block:'center'})}
const act={seen(){S().seen=true;say('확인한 것으로 적었습니다. 판정은 바뀌지 않았습니다')},check:chkOpen,resume(){Object.assign(S(),{state:'진행 중',reason:'',asked:false})},cand(){ui.cand=!ui.cand},new(){ui.neu=!ui.neu},all(){ui.all=!ui.all},clear(){ui.q=''},dno(){dlg=null},
undo(){if(last){st.t=JSON.parse(last);last=null;$('#toast').classList.remove('show')}},
dok(){last=JSON.stringify(st.t);const s=S(),x=X();Object.assign(s,{state:dlg.s,verdict:dlg.v,canon:[...s.canon,...dlg.n],reason:dlg.r,asked:true,seen:true});if(dlg.s=='완료')s.after=x.fq.filter(q=>dlg.f.includes(q[0]));const k=dlg.s;dlg=null;draw('top');say(k=='완료'?'결론을 동결했습니다':k=='진행 중'?'점검한 결과를 적었습니다. 작업은 계속됩니다':`작업 상태를 「${k}」로 바꿨습니다`,1);return 1}}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b){if(e.target.classList.contains('overlay')){dlg=null;draw()}return}const d=b.dataset
if(d.act=='tocommon')return jump('[data-common]',b)
if(d.act){if(!act[d.act]?.())draw();if(d.act=='new'&&ui.neu)$('#nw')?.focus();return}
if(d.sc){st.sc=d.sc;dlg=null;ui.q='';ui.cand=ui.neu=ui.all=false;if(d.sc!='f'&&S().state=='완료')st.t[d.sc]=fresh();return draw('top')}
if(d.w){st.w=d.w;return draw('top')}if(d.p){st.pin=d.p;return draw()}if(d.l){st.life=+d.l;return draw('top')}
if(d.sel){ui.sel[id()]=d.sel;return draw()}
if(d.at){ui.q='';const g=X().groups.findIndex(q=>+d.at>=q[1]&&+d.at<=q[2]);ui.hist[id()]=g;const q=X().groups[g];if(q[2]-d.at>4)ui.all=true;ui.open[id()]=+d.at;const i=$$('.fr').indexOf(b.closest('.fr'));draw();return jump(`[data-open="${d.at}"]`,$$('.fr')[i]?.querySelector('.pg'))}
if(d.open){ui.open[id()]=ui.open[id()]==d.open?null:+d.open;return draw()}
if(d.gp){const g=ui.hist[id()]??0;ui.hist[id()]=g===+d.gp?-1:+d.gp;ui.all=false;return draw()}
if(d.fix){nexts().forEach(n=>n.s=='확정'&&(n.s='제안'));nexts()[d.fix].s='확정';draw();return say('다음 단계로 확정했습니다. 현재 시도가 끝나면 시작합니다')}
if(d.un){nexts()[d.un].s='제안';return draw()}if(d.ed){S().edit=+d.ed;draw();return $('#ed')?.focus()}
if(d.go){const q=X().fq.find(q=>q[0]==d.go);if(st.sc=='f')return say('새 작업을 만들고 앞 작업으로 이었습니다 (시안)');S().after.push(q);draw();return say('새 작업을 만들고 앞 작업으로 이었습니다')}
if(d.d){dlg[d.d]=d.v;return draw()}
if(d.say)say(`「${d.say}」을(를) 엽니다 (시안에는 없음)`)})
document.addEventListener('change',e=>{const d=e.target.dataset;for(const k of['n','f'])if(d[k]){const l=dlg[k],i=l.indexOf(d[k]);i<0?l.push(d[k]):l.splice(i,1);draw()}})
document.addEventListener('input',e=>{if(e.target.id=='find'){ui.q=e.target.value;draw()}if(e.target.id=='why'){dlg.r=e.target.value;$('[data-act=dok]').disabled=!dlg.r.trim()}})
document.addEventListener('submit',e=>{e.preventDefault();const f=e.target,v=$('input',f).value.trim();if(!v)return;if('edit' in f.dataset){Object.assign(nexts()[f.dataset.edit],{t:v,by:'사용자'});S().edit=null}else{nexts().push({t:v,why:'',by:'사용자',s:'제안'});ui.neu=false;ui.cand=true}draw()})
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&dlg){dlg=null;draw()}})
const hot=window.claude?.hot;hot?.snapshot?.(()=>st)
const start=d=>{if(d?.sc)st={...st,...d};if(innerWidth<700&&!d?.sc)st.w='mob';draw('top')}
hot?.ready?hot.ready(start):start(hot?.data)
}

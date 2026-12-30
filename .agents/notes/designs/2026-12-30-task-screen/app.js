{
const $=s=>document.querySelector(s),esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const I={pencil:'<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/>',task:'<rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M15.5 4.5h2A1.5 1.5 0 0 1 19 6v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V6a1.5 1.5 0 0 1 1.5-1.5h2"/><path d="M9 14l2 2 4-4"/>',check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',note:'<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>',chev:'<path d="M9 5l7 7-7 7"/>'},ico=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`
const FIG={five:fiveFig,pri:priFig,mesh:meshFig,gap:gapFig,band0:()=>bandFig(0,0),bandT:()=>bandFig(0,.05),both:bothFig,hex:hexFig,rib:ribFig}
// 유형: 고르기 창의 문장 · 정하는 것 · 끝. 어느 화면이든 여기 글을 그대로 쓴다
const T={탐색:{s:'방향 하나를 정해 대상과 그 특성을 알아봅니다.',f:'방향',g:'방향',end:'파고들 것을 고르면'},검증:{s:'주장 하나를 정해 주장이 맞는지 알아봅니다.',f:'주장',g:'주장',end:'맞는지 아닌지 정하면'},규명:{s:'현상 하나를 정해 원리와 원인을 파악합니다.',f:'현상',g:'현상',end:'원리나 원인을 찾으면'},개선:{s:'지표 하나를 정해 전보다 지표를 개선합니다.',f:'지표',g:'지표',end:'목표에 닿으면'}}
const ga=w=>w+((w.charCodeAt(w.length-1)-44032)%28?'이':'가'),endOf=k=>`${T[k].end} 끝냅니다. 더 시도할 것이 없으면 멈춥니다.`
const S={진행:'in-progress',완료:'solved',멈춤:'stopped',미룸:'none'},V={계속:'진행',끝내기:'완료',멈추기:'멈춤',미루기:'미룸'}
let st={ex:'math',done:{},added:{},canon:[],text:{},types:{},focus:{},state:{},last:{},links:{},cut:[]},open=null,check=false,pick=new Set,edit=false,slide=0,vd='계속',dlg=null
const typesOf=()=>st.types[st.ex]??X().types,first=()=>typesOf()[0]??'탐색',focusOf=k=>st.focus[st.ex+k]??X().focus[k]??'',stateOf=()=>st.state[st.ex]??'진행'
const X=()=>EX[st.ex],key=id=>st.ex+'/'+id,isCanon=id=>st.canon.includes(key(id))
const link=(id,t,c='')=>`<button class="a ${c}" data-note="${id}">${esc(t)}</button>`
const tex=(s,d)=>window.katex?katex.renderToString(s,{displayMode:d,throwOnError:false}):esc(s)
const inl=s=>s.split(/(\$[^$]+\$|\[\[[^\]]+\]\])/).map(p=>p[0]=='$'&&p.length>1?tex(p.slice(1,-1)):p.startsWith('[[')?(([a,b])=>link(a,b,'in-text'))(p.slice(2,-2).split('|')):esc(p)).join('')
const STEM=[['edge','꼭짓점이 3개 이상이면 간선은 많아야 3n − 6개다','Lean 확인 · 차수의 보조정리에 쓰인다',''],['deg','차수가 5 이하인 꼭짓점이 늘 있다','Lean 확인 · 여섯 색과 다섯 색에 쓰인다',''],['six','여섯 색이면 칠할 수 있다','Lean 확인 · 다섯 색이 같은 귀납법을 쓴다',''],['chain','두 색 사슬은 서로 가로지르지 못한다','Lean으로 옮기는 중 · 다섯 색의 마지막 단계에 쓰인다','w'],['','평면 그래프는 다섯 색으로 칠할 수 있다','위의 넷이 끝나면 시작','n']]
const fig=(n,c)=>n=='stem'?`<ol class="stem">${STEM.map(([id,t,s,k])=>`<li class="${k}"><div><p>${id?link(id,t,'strong'):`<b>${t}</b>`}</p><p class="muted">${s}</p></div></li>`).join('')}</ol>`:`<figure>${FIG[n]()}${c?`<figcaption>${esc(c)}</figcaption>`:''}</figure>`
const md=src=>{let out='',list=0,rows=[];const flush=()=>{if(list)out+='</ul>';list=0;if(rows.length){const [h,,...r]=rows.map(l=>l.split('|').slice(1,-1).map(c=>inl(c.trim())));out+=`<table><thead><tr>${h.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${r.map(q=>`<tr>${q.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;rows=[]}}
for(const l of src.split('\n')){if(l.startsWith('- ')){if(!list)out+='<ul>';list=1;out+=`<li>${inl(l.slice(2))}</li>`;continue}if(l.startsWith('|')){rows.push(l);continue}flush()
out+=l.startsWith('## ')?`<h3>${inl(l.slice(3))}</h3>`:l.startsWith('$$')?tex(l.slice(2,-2),true):l.startsWith('{{')?fig(...l.slice(2,-2).split('|')):`<p>${inl(l)}</p>`}flush();return out}
const head=(t,n,end='')=>`<div class="sec-head"><h2>${t}</h2>${n===''?'':`<span class="count">${n}</span>`}<span class="sp"></span>${end}</div>`
const fold=(t,b)=>`<details class="td-plan"><summary class="muted">${t}</summary>${b}</details>`
const row=id=>{const x=X(),n=x.n[id],c=isCanon(id),name=link(id,n.t,'strong')
return `<li class="${open==id?'on':''}"><div class="hd">${check&&!c?`<input type="checkbox" data-pick="${id}" ${pick.has(id)?'checked':''} aria-label="정본으로 고르기: ${esc(n.t)}">`:''}${name}<span class="tag">${n.k}</span>${c?'<span class="tag strong">정본</span>':''}<span class="d">${n.d}</span></div><p class="sub">${esc(n.s)}</p>${check&&!c?`<dl class="chk"><dt>확인한 것</dt><dd>${n.ok||'없음'}</dd>${n.left?`<dt>걸리는 것</dt><dd>${n.left}</dd>`:''}</dl>`:''}</li>`}
const typeTags=ks=>ks.length?ks.map((k,i)=>`<span class="tag ${i?'line':'strong'}">${k}</span>`).join(''):'<span class="tag line dim">탐색으로 봄</span>'
const sig=()=>{const g=X().sig;if(!g||st.last[st.ex]||check)return''
return `<section class="sg" aria-label="에이전트의 점검 제안"><p class="muted">에이전트의 점검 제안 · ${g.kind}</p><p><b>${g.t}</b></p><p>${g.why} ${g.to?link(g.to,'노트 ›','muted'):''}</p><div class="acts">${g.acts.map(([t,v],i)=>`<button class="btn ${i?'':'primary'}" data-sig="${v}">${t}</button>`).join('')}</div></section>`}
const linkList=()=>{const l=[...(X().links??[]),...(st.links[st.ex]??[])];return l.length?`<section class="td-sec">${head('이어진 작업',l.length)}<ul class="tk-list">${l.map(k=>`<li><span class="ln">${typeTags(k.types)}${k.go?`<button class="a strong" data-ex="${k.go}">${esc(k.t)}</button>`:`<b>${esc(k.t)}</b>`}</span><p>${k.how}</p></li>`).join('')}</ul></section>`:''}
const dialog=()=>{if(!dlg)return'';const k=dlg.types[0]??'탐색',t=T[k],o=t.g
return `<div class="overlay" data-act="dno"><div class="dialog wide" role="dialog" aria-modal="true" aria-label="${dlg.name}"><div class="dialog-head">${dlg.name}</div><div class="dialog-body">${dlg.from?`<p class="muted" style="margin:0">「${esc(X().title)}」에서 떼어 냅니다. 두 작업은 서로 이어집니다.</p>`:''}
${dlg.mode=='type'?'':`<label class="field"><span>제목</span><input id="d-title" value="${esc(dlg.title)}" placeholder="무엇을 시도하나요?"></label>`}
<div class="field"><span>유형 <span class="muted">· 여러 개를 붙일 수 있고, 1번이 지금 하는 것입니다</span></span><div class="pick-list">${Object.keys(T).map(n=>{const i=dlg.types.indexOf(n);return `<label class="pick-row tyr"><input type="checkbox" data-type="${n}" ${i<0?'':'checked'}><span class="pick-body"><span class="pick-title">${n}</span><span class="pick-desc">${T[n].s}</span></span>${i<0?'<span></span>':i?`<button class="a muted" data-first="${n}">1번으로</button>`:`<span class="pick-num">1</span>`}</label>`}).join('')}</div></div>
<label class="field"><span>${t.f}${k=='탐색'?' <span class="muted">· 비워 두어도 됩니다</span>':''}</span><input id="d-focus" value="${esc(dlg.focus[k]??'')}"></label>
<dl class="chk"><dt>범위</dt><dd>같은 ${o}에 대한 시도를 한 작업에 모읍니다.</dd><dt>떼기</dt><dd>다른 ${ga(o)} 나오면 새 작업으로 뗍니다.</dd><dt>끝</dt><dd>${endOf(k)}</dd></dl></div>
<div class="dialog-foot"><button class="btn" data-act="dno">취소</button><button class="btn primary" data-act="dok">${dlg.mode=='type'?'저장':'만들기'}</button></div></div></div>`}
const RG={'됨':'solved','안 됨':'stopped','모름':'none'},refs=ids=>`<span class="refs">${ids.map(i=>link(i,X().n[i].t,'muted')).join('')}</span>`
// 현황: 지금 하는 시도와 막힌 문제 · 할 일 · 지난 시도를 한 판에
const board=(x,left,d,opn)=>`<section class="td-sec">${head('현황','')}<div class="bd"><div class="tk-two"><div class="bc"><h3>지금 하는 시도</h3>${stateOf()!='진행'?`<p class="muted">${{완료:'작업을 끝냈습니다.',멈춤:'작업을 멈췄습니다.',미룸:'작업을 미뤘습니다.'}[stateOf()]}</p>`:x.cur?`<p><b>${x.cur.t}</b></p><p>${x.now}</p>${refs(x.cur.to)}`:`<p class="muted">하고 있는 시도가 없습니다.</p><p>${x.now}</p>`}
${opn.length?`<h3>풀고 있는 문제 <span class="count">${opn.length}</span></h3><ul class="tk-list">${opn.map(p=>`<li><b>${p.q}</b><p>${p.why}${p.to?' '+link(p.to,'노트 ›','muted'):''} <button class="a muted" data-split="${esc(p.q)}">새 작업으로 떼기</button></p></li>`).join('')}</ul>`:''}</div>
<div class="bc"><h3>할 일 <span class="count">${left.length}</span></h3><ul class="tk-list">${left.map((t,i)=>`<li><label><input type="checkbox" data-do="${esc(t)}"><span>${esc(t)} ${i?'':'<span class="tag">다음</span>'}</span></label></li>`).join('')}</ul><form class="add" id="add"><input id="todo-new" aria-label="새 할 일" placeholder="할 일 더하기"><button class="btn">더하기</button></form>${d.length?fold(`끝낸 일 ${d.length}`,`<ul class="tk-list" style="margin-top:var(--sp-3)">${d.map(t=>`<li><label><input type="checkbox" checked data-undo="${esc(t)}"><span class="off">${esc(t)}</span></label></li>`).join('')}</ul>`):''}</div></div>
<div class="bc past"><h3>지난 시도 <span class="count">${x.tries.length}</span></h3><ul class="tr">${x.tries.map(t=>`<li><span class="res"><span class="g ${RG[t.r]}"></span>${t.r}</span><div><b>${t.t}</b><p>${t.why}</p>${refs(t.to)}</div><span class="d">${t.d}</span></li>`).join('')}</ul></div></div></section>`
const task=()=>{const x=X(),all=[...x.todo,...(st.added[st.ex]??[])],d=st.done[st.ex]??[],left=all.filter(t=>!d.includes(t)),opn=x.open.filter(p=>!st.cut.includes(p.q))
return `<section class="pane L"><div class="pane-head td-bar"><div class="note-status"><span class="note-status-control"><span class="g ${S[stateOf()]}"></span><span class="g-name">${stateOf()}</span></span></div>${x.live&&stateOf()=='진행'?'<span class="tag line"><span class="g in-progress"></span>일하는 중</span>':''}<span class="sp"></span>${st.last[st.ex]?`<span class="muted lastc">마지막 점검 12/30 · ${st.last[st.ex]}</span>`:''}</div>
<div class="scroll" id="ls"><div class="page-body cn-body td-body"><header class="td-top"><span class="a muted">← 작업</span><div class="note-head td-title"><h1 class="note-title">${x.title}</h1></div><p class="tg-line">${x.line}</p>
<dl class="tp"><dt>유형</dt><dd class="ty">${typeTags(typesOf())}<button class="a muted" data-act="types">바꾸기</button></dd><dt>${T[first()].f}</dt><dd><span class="tp-one">${esc(focusOf(first()))||'<span class="tp-none">아직 정하지 않음</span>'}</span></dd><dt>범위</dt><dd class="ty">${x.scope.map(s=>`<span class="tag label">${s}</span>`).join('')}${x.not.map(s=>`<span class="tag label line">제외 ${s}</span>`).join('')}</dd><dt>끝</dt><dd><span class="tp-one">${endOf(first())}</span></dd></dl></header>
${sig()}
${board(x,left,d,opn)}
<section class="td-sec">${head('노트와 작업물',x.notes.length,check?'':'<button class="btn sm" data-act="check">점검</button>')}${check?`<p class="muted" style="margin:0">확실하거나 정리된 노트를 골라 정본으로 옮기고, 이 작업을 어떻게 할지 정합니다. 고르지 않은 노트는 그대로 남습니다.</p>`:''}<ul class="tk-list rp">${x.notes.map(row).join('')}</ul>${check?`<div class="pickbar"><span>이 작업은</span><span class="segmented" role="group" aria-label="이 작업은">${Object.keys(V).map(v=>`<button data-vd="${v}" class="${v==vd?'on':''}" aria-pressed="${v==vd}">${v}</button>`).join('')}</span><span class="sp"></span><span class="muted">정본으로 ${pick.size}개</span><button class="btn" data-act="cancel">취소</button><button class="btn primary" data-act="canon">점검 마치기</button><p class="muted endl">${first()} 작업은 ${endOf(first())}</p></div>`:''}</section>
${linkList()}<div class="old">${fold('계획 · 주장과 판정 · 실행 기록 · 사용자 의견','<p class="muted">지금 앱에 있는 절입니다. 시안에서는 접은 자리만 보입니다.</p>')}</div>
</div></div></section>`}
const note=()=>{const x=X(),n=x.n[open]
return `<div class="bar"></div><section class="pane R"><div class="ws-tabs-wrap"><div class="ws-tabs"><div class="ws-tab on"><i>${ico('note')}</i><span title="${esc(n.t)}">${n.t}</span><button class="x" data-act="close" aria-label="노트 닫기">×</button></div></div></div>
<div class="scroll" id="rs"><div class="page-body cn-body nt"><header class="td-top"><button class="a muted back" data-act="close">← ${x.title}</button><div class="note-head td-title"><h1 class="note-title">${n.t}</h1></div><div class="meta"><span class="tag">${n.k}</span>${isCanon(open)?'<span class="tag strong">정본</span>':''}<span>${n.d}</span><button class="a" data-act="edit">${edit?'저장':'수정'}</button>${edit?'<button class="a muted" data-act="noedit">취소</button>':''}</div></header>
${n.slides?`<div class="sl"><div class="pg"><h3>${n.slides[slide][0]}</h3><p style="margin:0">${n.slides[slide][1]}</p>${fig(n.slides[slide][2])}</div><div class="nav"><button class="icon-btn" data-sl="-1" ${slide?'':'disabled'} aria-label="앞 장">‹</button><span>${slide+1} / ${n.slides.length}</span><button class="icon-btn" data-sl="1" ${slide<n.slides.length-1?'':'disabled'} aria-label="다음 장">›</button></div></div>`:''}
<div class="ob-md" id="nb" ${edit?'contenteditable="true"':''}>${st.text[key(open)]??md(n.b)}</div>
${n.use?`<section class="td-sec">${head('이 노트에 쓴 노트',n.use.length)}<ul class="tk-list">${n.use.map(u=>`<li>${link(u,x.n[u].t)}</li>`).join('')}</ul></section>`:''}</div></div></section>`}
const draw=(top)=>{const l=$('#ls')?.scrollTop??0,r=$('#rs')?.scrollTop??0,folds=[...document.querySelectorAll('.L details')].map(d=>d.open)
document.querySelectorAll('[data-ex]').forEach(b=>{b.classList.toggle('on',b.dataset.ex==st.ex);b.setAttribute('aria-pressed',b.dataset.ex==st.ex)})
const w=$('#win');w.className='win'+(open?' two':'');w.innerHTML=task()+(open?note():'')+dialog()
if(top!='all'){$('#ls').scrollTop=l;const D=document.querySelectorAll('.L details');if(D.length==folds.length)D.forEach((d,i)=>d.open=folds[i]);if($('#rs')&&top!='note')$('#rs').scrollTop=r}}
let tm;const say=t=>{const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(tm);tm=setTimeout(()=>e.classList.remove('show'),2200)}
const keep=()=>{if(!dlg)return;dlg.title=$('#d-title')?.value??'';dlg.focus[dlg.types[0]??'탐색']=$('#d-focus').value}
const make=o=>{dlg={mode:'new',name:'새 작업',title:'',types:[],focus:{},...o};draw();($('#d-title')??$('#d-focus')).focus()}
const goCheck=v=>{check=true;pick=new Set;vd=v;open=null;draw();$('.pickbar').scrollIntoView({block:'end'})}
document.addEventListener('click',e=>{const b=e.target.closest('button')??(e.target.classList.contains('overlay')?e.target:null);if(!b)return;const d=b.dataset
if(d.act=='new')make({})
else if(d.act=='types')make({mode:'type',name:'작업 유형',types:[...typesOf()],focus:Object.fromEntries(Object.keys(T).map(k=>[k,focusOf(k)]))})
else if(d.split){const p=X().open.find(p=>p.q==d.split);make({name:'새 작업으로 떼기',from:p.q,title:p.title??p.q,types:p.as?[p.as]:[],focus:p.as?{[p.as]:p.f}:{}})}
else if(d.first){e.preventDefault();keep();dlg.types=[d.first,...dlg.types.filter(k=>k!=d.first)];draw()}
else if(d.act=='dno'){dlg=null;draw()}
else if(d.act=='dok'){keep();const k=dlg.types[0]??'탐색';if(dlg.mode=='type'){st.types[st.ex]=dlg.types;for(const n in dlg.focus)st.focus[st.ex+n]=dlg.focus[n];say('유형을 바꿨습니다 (시안)')}
else{if(!dlg.title.trim()){$('#d-title').focus();return say('제목을 적어 주세요')}
if(dlg.from){(st.links[st.ex]??=[]).push({types:dlg.types,t:dlg.title,how:'이 작업에서 떼어 냄',go:dlg.go});st.cut.push(dlg.from);if(dlg.sig)st.last[st.ex]='새 작업으로 뗌'}say('새 작업을 만들었습니다 (시안)')}dlg=null;draw()}
else if(d.sig){const g=X().sig;if(d.sig=='split')make({name:'새 작업으로 떼기',sig:1,...g.split,types:[...g.split.types],focus:{...g.split.focus}});else if(d.sig=='check')goCheck('끝내기');else{st.state[st.ex]=V[d.sig]??'진행';st.last[st.ex]=b.textContent;say('점검한 결과를 적었습니다 (시안)');draw()}}
else if(d.vd){vd=d.vd;draw()}
else if(d.ex){st.ex=d.ex;open=dlg=null;check=edit=false;pick.clear();draw('all')}
else if(d.note){open=d.note;edit=false;slide=0;draw('note')}
else if(d.sl){slide+=+d.sl;draw()}
else if(d.act=='close'){open=null;edit=false;draw()}
else if(d.act=='edit'){if(edit){st.text[key(open)]=$('#nb').innerHTML;say('고친 글을 저장했습니다 (시안)')}edit=!edit;draw();if(edit)$('#nb').focus()}
else if(d.act=='noedit'){edit=false;draw()}
else if(d.act=='check')goCheck('계속')
else if(d.act=='cancel'){check=false;draw()}
else if(d.act=='canon'){st.canon.push(...[...pick].map(key));st.state[st.ex]=V[vd];st.last[st.ex]=vd+(pick.size?`, 정본 ${pick.size}개`:'');say('점검을 마쳤습니다 (시안)');check=false;draw()}})
document.addEventListener('change',e=>{const d=e.target.dataset,ds=st.done[st.ex]??=[]
if(d.do){ds.unshift(d.do);draw()}else if(d.undo){ds.splice(ds.indexOf(d.undo),1);draw()}else if(d.type){keep();const i=dlg.types.indexOf(d.type);i<0?dlg.types.push(d.type):dlg.types.splice(i,1);draw()}else if(d.pick){pick[e.target.checked?'add':'delete'](d.pick);draw()}})
document.addEventListener('submit',e=>{e.preventDefault();const v=$('#todo-new').value.trim();if(v){(st.added[st.ex]??=[]).push(v);draw();$('#todo-new').focus()}})
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&dlg){dlg=null;return draw()}if(edit||!open||!X().n[open].slides||/INPUT/.test(e.target.tagName))return;const s=e.key=='ArrowRight'?1:e.key=='ArrowLeft'?-1:0,t=slide+s;if(s&&t>=0&&t<X().n[open].slides.length){slide=t;draw()}})
const hot=window.claude?.hot;hot?.snapshot?.(()=>st)
const start=d=>{if(d?.ex)st={...st,...d};draw('all')}
hot?.ready?hot.ready(start):start(hot?.data)
fetch('ribbon.json').then(r=>r.json()).then(r=>{RIB=r;if(open)draw()})
}

{
const $=s=>document.querySelector(s),esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))
const I={pencil:'<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/>',task:'<rect x="8.5" y="2.5" width="7" height="4" rx="1"/><path d="M15.5 4.5h2A1.5 1.5 0 0 1 19 6v14a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V6a1.5 1.5 0 0 1 1.5-1.5h2"/><path d="M9 14l2 2 4-4"/>',check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',note:'<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>',chev:'<path d="M9 5l7 7-7 7"/>'},ico=n=>`<svg viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`
const FIG={five:fiveFig,mesh:meshFig,gap:gapFig,band0:()=>bandFig(0,0),bandT:()=>bandFig(0,.05),both:bothFig,hex:hexFig,rib:ribFig}
let st={ex:'math',done:{},added:{math:[],mat:[]},canon:[],text:{}},open=null,check=false,pick=new Set,edit=false,slide=0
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
const report=id=>{const x=X(),n=x.n[id],c=isCanon(id),name=link(id,n.t,'strong')
return `<li class="${open==id?'on':''}"><div class="hd">${check&&!c?`<input type="checkbox" data-pick="${id}" ${pick.has(id)?'checked':''} aria-label="정본으로 고르기: ${esc(n.t)}">`:''}${name}<span class="tag">${n.k}</span>${c?'<span class="tag strong">정본</span>':''}<span class="d">${n.d}</span></div><p class="sub">${esc(n.s)}</p>${check&&!c?`<dl class="chk"><dt>확인한 것</dt><dd>${n.ok}</dd>${n.left?`<dt>걸리는 것</dt><dd>${n.left}</dd>`:''}</dl>`:''}${!check&&n.use?fold(`세부 노트 ${n.use.length}`,`<ul class="tk-list">${n.use.map(u=>`<li>${link(u,x.n[u].t)}</li>`).join('')}</ul>`):''}</li>`}
const task=()=>{const x=X(),all=[...x.todo,...st.added[st.ex]],d=st.done[st.ex]??[],left=all.filter(t=>!d.includes(t)),fin=[...d,...x.did]
return `<section class="pane L"><div class="pane-head td-bar"><div class="note-status"><span class="note-status-control"><span class="g in-progress"></span><span class="g-name">진행</span></span></div>${x.live?'<span class="tag line"><span class="g in-progress"></span>일하는 중</span>':''}<span class="sp"></span></div>
<div class="scroll" id="ls"><div class="page-body cn-body td-body"><header class="td-top"><span class="a muted">← 작업</span><div class="note-head td-title"><h1 class="note-title">${x.title}</h1></div><p class="tg-line">${x.line}</p><div class="td-line tg-scope"><span class="muted">범위</span>${x.scope.map(s=>`<span class="tag label">${s}</span>`).join('')}${x.not.map(s=>`<span class="tag label line">제외 ${s}</span>`).join('')}</div>
<dl class="tp"><dt>지금</dt><dd><span class="tp-one">${x.now}</span></dd><dt>완료 조건</dt><dd><span class="tp-one">${x.end}</span></dd></dl></header>
<div class="tk-two"><section class="td-sec">${head('풀고 있는 문제',x.open.length)}<ul class="tk-list">${x.open.map(p=>`<li><b>${p.q}</b><p>${p.why}${p.to?' '+link(p.to,'세부 노트 ›','muted'):''}</p></li>`).join('')}</ul>${fold(`푼 문제 ${x.solved.length}`,`<ul class="tk-list" style="margin-top:var(--sp-3)">${x.solved.map(p=>`<li>${p.q}<p>→ ${link(p.to,x.n[p.to].t)}</p></li>`).join('')}</ul>`)}</section>
<section class="td-sec">${head('할 일',left.length)}<ul class="tk-list">${left.map((t,i)=>`<li><label><input type="checkbox" data-do="${esc(t)}"><span>${esc(t)} ${i?'':'<span class="tag">다음</span>'}</span></label></li>`).join('')}</ul><form class="add" id="add"><input id="todo-new" aria-label="새 할 일" placeholder="할 일 더하기"><button class="btn">더하기</button></form>${fold(`끝낸 일 ${fin.length}`,`<ul class="tk-list" style="margin-top:var(--sp-3)">${fin.map(t=>`<li>${d.includes(t)?`<label><input type="checkbox" checked data-undo="${esc(t)}"><span class="off">${esc(t)}</span></label>`:`<span class="muted">✓ ${t}</span>`}</li>`).join('')}</ul>`)}</section></div>
<section class="td-sec">${head('보고 노트',x.reports.length,check?'':'<button class="btn sm" data-act="check">점검</button>')}${check?`<p class="muted" style="margin:0">확실하거나 정리된 보고를 골라 정본으로 옮깁니다. 고르지 않은 보고는 이 작업에 그대로 남습니다.</p>`:''}<ul class="tk-list rp">${x.reports.map(report).join('')}</ul>${check?`<div class="pickbar"><span>${pick.size}개 고름</span><span class="sp"></span><button class="btn" data-act="cancel">취소</button><button class="btn primary" data-act="canon" ${pick.size?'':'disabled'}>정본으로 옮기기</button></div>`:''}</section>
<section class="td-sec">${head('세부 노트',x.details.length)}<p class="muted" style="margin:0">아직 결론이 나지 않은 시도입니다. 결론이 나면 보고 노트로 정리합니다.</p><ul class="tk-list rp">${x.details.map(id=>`<li class="${open==id?'on':''}"><div class="hd">${link(id,x.n[id].t,'strong')}<span class="d">${x.n[id].d}</span></div><p class="sub">${x.n[id].s}</p></li>`).join('')}</ul></section>
<div class="old">${fold('계획 · 주장과 판정 · 실행 기록 · 사용자 의견','<p class="muted">지금 앱에 있는 절입니다. 시안에서는 접은 자리만 보입니다.</p>')}</div>
</div></div></section>`}
const note=()=>{const x=X(),n=x.n[open],rep=x.reports.includes(open)
return `<div class="bar"></div><section class="pane R"><div class="ws-tabs-wrap"><div class="ws-tabs"><div class="ws-tab on"><i>${ico('note')}</i><span title="${esc(n.t)}">${n.t}</span><button class="x" data-act="close" aria-label="노트 닫기">×</button></div></div></div>
<div class="scroll" id="rs"><div class="page-body cn-body nt"><header class="td-top"><button class="a muted back" data-act="close">← ${x.title}</button><div class="note-head td-title"><h1 class="note-title">${n.t}</h1></div><div class="meta"><span class="tag">${rep?'보고':'세부'}</span>${rep?`<span class="tag">${n.k}</span>`:''}${isCanon(open)?'<span class="tag strong">정본</span>':''}<span>${n.d}</span><button class="a" data-act="edit">${edit?'저장':'수정'}</button>${edit?'<button class="a muted" data-act="noedit">취소</button>':''}</div></header>
${n.slides?`<div class="sl"><div class="pg"><h3>${n.slides[slide][0]}</h3><p style="margin:0">${n.slides[slide][1]}</p>${fig(n.slides[slide][2])}</div><div class="nav"><button class="icon-btn" data-sl="-1" ${slide?'':'disabled'} aria-label="앞 장">‹</button><span>${slide+1} / ${n.slides.length}</span><button class="icon-btn" data-sl="1" ${slide<n.slides.length-1?'':'disabled'} aria-label="다음 장">›</button></div></div>`:''}
<div class="ob-md" id="nb" ${edit?'contenteditable="true"':''}>${st.text[key(open)]??md(n.b)}</div>
${n.use?`<section class="td-sec">${head('이 보고에 쓴 세부 노트',n.use.length)}<ul class="tk-list">${n.use.map(u=>`<li>${link(u,x.n[u].t)}</li>`).join('')}</ul></section>`:''}</div></div></section>`}
const draw=(top)=>{const l=$('#ls')?.scrollTop??0,r=$('#rs')?.scrollTop??0,folds=[...document.querySelectorAll('.L details')].map(d=>d.open)
document.querySelectorAll('[data-ex]').forEach(b=>{b.classList.toggle('on',b.dataset.ex==st.ex);b.setAttribute('aria-pressed',b.dataset.ex==st.ex)})
const w=$('#win');w.className='win'+(open?' two':'');w.innerHTML=task()+(open?note():'')
if(top!='all'){$('#ls').scrollTop=l;const D=document.querySelectorAll('.L details');if(D.length==folds.length)D.forEach((d,i)=>d.open=folds[i]);if($('#rs')&&top!='note')$('#rs').scrollTop=r}}
let tm;const say=t=>{const e=$('#toast');e.textContent=t;e.classList.add('show');clearTimeout(tm);tm=setTimeout(()=>e.classList.remove('show'),2200)}
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset
if(d.ex){st.ex=d.ex;open=null;check=edit=false;pick.clear();draw('all')}
else if(d.note){open=d.note;edit=false;slide=0;draw('note')}
else if(d.sl){slide+=+d.sl;draw()}
else if(d.act=='close'){open=null;edit=false;draw()}
else if(d.act=='edit'){if(edit){st.text[key(open)]=$('#nb').innerHTML;say('고친 글을 저장했습니다 (시안)')}edit=!edit;draw();if(edit)$('#nb').focus()}
else if(d.act=='noedit'){edit=false;draw()}
else if(d.act=='check'){check=true;pick=new Set;draw()}
else if(d.act=='cancel'){check=false;draw()}
else if(d.act=='canon'){st.canon.push(...[...pick].map(key));say(`${pick.size}개를 정본으로 옮겼습니다 (시안)`);check=false;draw()}})
document.addEventListener('change',e=>{const d=e.target.dataset,ds=st.done[st.ex]??=[]
if(d.do){ds.unshift(d.do);draw()}else if(d.undo){ds.splice(ds.indexOf(d.undo),1);draw()}else if(d.pick){pick[e.target.checked?'add':'delete'](d.pick);draw()}})
document.addEventListener('submit',e=>{e.preventDefault();const v=$('#todo-new').value.trim();if(v){st.added[st.ex].push(v);draw();$('#todo-new').focus()}})
document.addEventListener('keydown',e=>{if(edit||!open||!X().n[open].slides||/INPUT/.test(e.target.tagName))return;const s=e.key=='ArrowRight'?1:e.key=='ArrowLeft'?-1:0,t=slide+s;if(s&&t>=0&&t<X().n[open].slides.length){slide=t;draw()}})
const hot=window.claude?.hot;hot?.snapshot?.(()=>st)
const start=d=>{if(d?.ex)st={...st,...d};draw('all')}
hot?.ready?hot.ready(start):start(hot?.data)
fetch('ribbon.json').then(r=>r.json()).then(r=>{RIB=r;if(open)draw()})
}

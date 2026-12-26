import {setupAccount} from './account.js?v=0858dd17c594';
import {STORAGE_KEY,FORMAT_VERSION,today,validDate,daysBetween,children,subtree,lastActivity,attention,branchAlerts,makeNode,createDemo,validateData} from './core.js?v=0858dd17c594';

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kinds={root:'Моя карта',area:'Направление',project:'Проект / тема',task:'Задача'};
const palettes=[{accent:'#54866b',tint:'#edf5ef',line:'#bad2bf',icon:'◷'},{accent:'#697fba',tint:'#eff2fa',line:'#c4cee8',icon:'▣'},{accent:'#c08c69',tint:'#faf2ec',line:'#e7d2c2',icon:'♡'},{accent:'#9b83b7',tint:'#f5f0f8',line:'#d8cce4',icon:'◇'}];
let state,corrupt=false;
try {const saved=localStorage.getItem(STORAGE_KEY);state=saved?validateData(JSON.parse(saved)):createDemo();}
catch {state=createDemo();corrupt=true;}
let demo=false;
try {demo=localStorage.getItem(STORAGE_KEY)===null;} catch {demo=true;}
let focus='all',filter='all',query='',selected=null,positions=new Map(),scale=1,pan={x:20,y:25},graphSize={width:1100,height:800},toastTimer;
let savedFocus=null;
const canvas=$('#canvas'),world=$('#world'),nodesEl=$('#nodes');
const byId=id=>state.nodes.find(n=>n.id===id);
const root=()=>state.nodes.find(n=>n.parentId===null);
const kids=id=>children(state.nodes,id);
const dateLabel=s=>validDate(s)?new Date(s+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'';
const fullDate=s=>validDate(s)?new Date(s+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'';
const dayWords=n=>n%10===1&&n%100!==11?'день':n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?'дня':'дней';
function recency(s) {if(!s)return 'Нет записанных действий';const d=daysBetween(s,today());return d===0?'Сегодня':d===1?'Вчера':`${d} ${dayWords(d)} назад`;}
function toast(message,error=false){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.toggle('error',error);$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,error?6500:3200);}
function save(){if(account.connected){account.save(state);return true;}try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));$('#save-status').textContent='Сохранено в этом браузере';return true;}catch{$('#save-status').textContent='Не удалось сохранить';toast('Браузер не сохранил изменения. Сделай экспорт карты.',true);return false;}}
function changed(message){if(!account.connected)demo=false;const ok=save();render();if(message&&ok)toast(message);}
function palette(n){let a=n,guard=0;while(a&&a.parentId!==root().id&&a.parentId!==null&&guard++<state.nodes.length)a=byId(a.parentId);return palettes[Math.max(0,kids(root().id).findIndex(x=>x.id===a?.id))%palettes.length];}
function pathOf(n){const p=[];let a=n;while(a){p.unshift(a.title);a=byId(a.parentId);}return p;}
function isRelevant(n){
  if(query)return n.title.toLocaleLowerCase().includes(query);
  if(filter==='attention')return !!attention(state.nodes,n)||branchAlerts(state.nodes,n.id)>0;
  if(filter==='planned')return subtree(state.nodes,n.id).some(id=>{const a=byId(id);return a.status==='open'&&!!a.planDate;});
  return true;
}
function nodeHeight(n){return n.kind==='root'?105:n.kind==='area'?102:(n.nextStep||n.events.length)?126:107;}
function unfoldAncestors(n){let p=byId(n.parentId);while(p){p.collapsed=false;p=byId(p.parentId);}}
function layout(){
  positions=new Map();const head=focus==='all'?root():byId(focus)||root();const tops=head.collapsed?[]:kids(head.id);let cursor=0,maxY=0;
  function maxDepth(n,depth=0){return n.collapsed?depth:Math.max(depth,...kids(n.id).map(c=>maxDepth(c,depth+1)));}
  function place(n,depth,colX,y){const h=nodeHeight(n);positions.set(n.id,{x:colX+depth*30,y,w:270,h});let next=y+h+20;if(!n.collapsed)for(const child of kids(n.id))next=place(child,depth+1,colX,next);return next;}
  for(const n of tops){const width=270+30*maxDepth(n);maxY=Math.max(maxY,place(n,0,cursor,180));cursor+=width+46;}
  const width=Math.max(360,cursor?cursor-46:360);positions.set(head.id,{x:(width-(head.kind==='root'?210:270))/2,y:24,w:head.kind==='root'?210:270,h:nodeHeight(head)});
  graphSize={width:width+40,height:Math.max(maxY,200)+28};
  for(const p of positions.values())p.x+=20;
  const paths=[];
  for(const [id,p] of positions){const n=byId(id);if(!positions.has(n.parentId))continue;const parent=positions.get(n.parentId);const color=palette(n).line;let d;
    if(n.parentId===head.id){const sx=parent.x+parent.w/2,sy=parent.y+parent.h,tx=p.x+p.w/2,ty=p.y;d=`M ${sx} ${sy} V ${sy+20} Q ${sx} ${sy+30} ${sx+(tx>sx?10:tx<sx?-10:0)} ${sy+30} H ${tx} V ${ty}`;}
    else {const sx=parent.x+13,sy=parent.y+parent.h,tx=p.x,ty=p.y+26;d=`M ${sx} ${sy} V ${ty-10} Q ${sx} ${ty} ${sx+10} ${ty} H ${tx}`;}
    paths.push(`<path d="${d}" stroke="${color}" stroke-width="1.7" fill="none"/>`);
  }
  $('#edges').setAttribute('width',graphSize.width);$('#edges').setAttribute('height',graphSize.height);$('#edges').innerHTML=paths.join('');world.style.width=graphSize.width+'px';world.style.height=graphSize.height+'px';
}
function nodeHtml(n,p){
  const c=palette(n),cs=kids(n.id),last=lastActivity(state.nodes,n.id),a=attention(state.nodes,n),alerts=branchAlerts(state.nodes,n.id);
  let tag='',meta=recency(last),peek=n.nextStep;
  if(n.status==='paused')tag='<span class="node-tag paused"><i class="dot paused"></i>Отложено</span>';
  else if(n.status==='done'){tag='<span class="node-tag done"><i class="dot done"></i>Выполнено</span>';meta=n.doneDate?dateLabel(n.doneDate):meta;}
  else if(a==='stale')tag=`<span class="node-tag stale"><i class="dot stale"></i>${daysBetween(last,today())} ${dayWords(daysBetween(last,today()))} без действий</span>`;
  else if(n.planDate){const late=n.planDate<today();tag=`<span class="node-tag ${late?'stale':'planned'}"><i class="dot ${late?'stale':'planned'}"></i>${late?'Срок прошёл · ':''}${dateLabel(n.planDate)}</span>`;}
  else if(a==='empty')tag='<span class="node-tag empty"><i class="dot empty"></i>Нет следующего шага</span>';
  if(tag&&a==='stale')meta=n.planDate?`План: ${dateLabel(n.planDate)}`:'';
  if(n.kind==='root'){meta=`${state.nodes.length-1} веток · всё связано`;tag='';peek='';}
  if(n.kind==='area'){peek='';if(alerts)tag=`<span class="node-alert">Внимание: ${alerts}</span>`;}
  if(!peek&&n.events.length&&n.kind!=='area'&&n.kind!=='root')peek=n.events.at(-1).text;
  return `<div role="button" tabindex="0" aria-label="${escape(n.title)}, ${escape(meta)}" class="node kind-${n.kind} status-${n.status}${selected===n.id?' selected':''}${isRelevant(n)?'':' dimmed'}${query&&isRelevant(n)?' matched':''}${a==='empty'?' type-empty':''}" data-id="${escape(n.id)}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;--accent:${c.accent};--tint:${c.tint};--line:${c.line}"><div class="node-top"><span class="node-label">${n.kind==='area'?c.icon+' ':''}${escape(kinds[n.kind])}</span><div class="node-controls">${cs.length?`<button class="node-fold" data-fold="${escape(n.id)}" title="${n.collapsed?'Развернуть':'Свернуть'} ${cs.length} веток" aria-label="${n.collapsed?'Развернуть':'Свернуть'} ${escape(n.title)}">${n.collapsed?'＋'+cs.length:'−'}</button>`:''}<button class="node-plus" data-add="${escape(n.id)}" title="Добавить дочернюю ветку" aria-label="Добавить ветку к ${escape(n.title)}">＋</button></div></div><div class="node-title">${escape(n.title)}</div><div class="node-meta">${tag}${meta?`<span>${escape(meta)}</span>`:''}</div>${peek?`<div class="node-peek">${escape(peek)}</div>`:''}</div>`;
}
function render(){
  if(focus!=='all'&&!byId(focus))focus='all';
  layout();nodesEl.innerHTML=[...positions].map(([id,p])=>nodeHtml(byId(id),p)).join('');
  const areas=kids(root().id);
  $('#directions').innerHTML=areas.map((a,i)=>`<button class="nav-item ${focus===a.id?'active':''}" data-focus="${escape(a.id)}"><span class="nav-icon" style="color:${palettes[i%4].line}">${palettes[i%4].icon}</span><span>${escape(a.title)}</span><span class="nav-count">${subtree(state.nodes,a.id).length-1}</span></button>`).join('');
  $('.nav-item[data-focus="all"]').classList.toggle('active',focus==='all');$('#total-count').textContent=state.nodes.length-1;
  $('#scope-select').innerHTML='<option value="all">Вся карта</option>'+areas.map(a=>`<option value="${escape(a.id)}">${escape(a.title)}</option>`).join('');$('#scope-select').value=focus;
  $('#attention-count').textContent=branchAlerts(state.nodes,root().id);
  $('#page-title').textContent=focus==='all'?'Всё важное — в одной карте':byId(focus).title;
  $('#page-subtitle').textContent=focus==='all'?'Где продолжаешь. Где остановился. С чего начать снова.':'Связи, последние результаты и следующие шаги.';
  $('#empty-search').hidden=!query||state.nodes.some(n=>n.title.toLocaleLowerCase().includes(query));
  $('#demo-tag').hidden=!demo;
  updateTransform();
}
function updateTransform(){world.style.transform=`translate(${pan.x}px,${pan.y}px) scale(${scale})`;$('#zoom-value').textContent=Math.round(scale*100)+'%';}
function fit(all=false){const w=canvas.clientWidth,h=canvas.clientHeight;scale=Math.max(.12,Math.min(1,(w-32)/graphSize.width,...(all?[(h-32)/graphSize.height]:[])));if(w<600&&!all)scale=Math.max(scale,.65);pan={x:(w-graphSize.width*scale)/2,y:12};updateTransform();}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){const next=Math.max(.12,Math.min(1.7,scale*factor));pan.x=x-(x-pan.x)*(next/scale);pan.y=y-(y-pan.y)*(next/scale);scale=next;updateTransform();}
function focusOn(id){focus=id;render();fit();}
function optionTree(exclude=new Set()) {const options=[];function add(n,depth){if(exclude.has(n.id))return;options.push(`<option value="${escape(n.id)}">${escape('· '.repeat(Math.min(depth,6))+n.title)}</option>`);for(const c of kids(n.id))add(c,depth+1);}add(root(),0);return options.join('');}
function openAdd(parentId,kind='task'){
  $('#add-parent').innerHTML=optionTree();$('#add-parent').value=parentId||root().id;$('#add-title').value='';$('#add-kind').value=kind;$('#add-date').value='';$('#add-dialog').showModal();setTimeout(()=>$('#add-title').focus(),60);
}
function openPanel(id){
  const n=byId(id);if(!n)return;selected=id;savedFocus=document.activeElement;$('#shade').hidden=false;$('#inspector').hidden=false;document.body.classList.add('panel-open');renderPanel();render();$('#close-panel').focus();
}
function closePanel(){const old=selected;selected=null;$('#shade').hidden=true;$('#inspector').hidden=true;document.body.classList.remove('panel-open');render();const item=[...nodesEl.querySelectorAll('[data-id]')].find(el=>el.dataset.id===old);(item||savedFocus)?.focus();}
function renderPanel(){
  const n=byId(selected);if(!n){closePanel();return;}
  const last=lastActivity(state.nodes,n.id),cs=kids(n.id),events=[...n.events].sort((a,b)=>b.date.localeCompare(a.date));
  const excluded=new Set(subtree(state.nodes,n.id));
  $('#inspector-breadcrumb').textContent=pathOf(n).slice(0,-1).join(' / ')||'Карта внимания';
  $('#panel-content').innerHTML=`<span class="chip">${escape(kinds[n.kind])}</span><h2 class="panel-heading">${escape(n.title)}</h2><div class="panel-indicator"><strong>${escape(recency(last))}</strong>${last?'Последнее записанное действие: '+fullDate(last):'Здесь пока нет записанных результатов.'}${cs.length?'<br>Учитываются действия в дочерних ветках.':''}</div><div class="panel-actions"><button class="primary" id="panel-add">＋ Добавить ветку</button>${cs.length?`<button id="panel-fold">${n.collapsed?'Развернуть':'Свернуть'} (${cs.length})</button>`:''}</div><form id="edit-form"><div class="section-label">СОСТОЯНИЕ ВЕТКИ</div><label>Название<input name="title" required maxlength="160" value="${escape(n.title)}"></label>${n.parentId!==null?`<label>Родительская ветка<select name="parentId">${optionTree(excluded)}</select></label>`:''}<div class="form-row"><label>Тип<select name="kind" ${n.kind==='root'?'disabled':''}>${Object.entries(kinds).filter(([v])=>v!=='root'||n.kind==='root').map(([v,t])=>`<option value="${v}" ${v===n.kind?'selected':''}>${t}</option>`).join('')}</select></label><label>Состояние<select name="status"><option value="open" ${n.status==='open'?'selected':''}>В процессе</option><option value="done" ${n.status==='done'?'selected':''}>Выполнено</option><option value="paused" ${n.status==='paused'?'selected':''}>Отложено</option></select></label></div><div class="form-row"><label>Дата плана<input name="planDate" type="date" value="${escape(n.planDate)}"></label><label>Дата выполнения<input name="doneDate" type="date" max="${today()}" value="${escape(n.doneDate)}"></label></div><label>Следующий шаг<textarea name="nextStep" rows="2" maxlength="4000" placeholder="С чего продолжишь при возвращении?">${escape(n.nextStep)}</textarea></label><label>Контекст и материалы<textarea name="notes" maxlength="4000" placeholder="Где остановился, что нужно помнить…">${escape(n.notes)}</textarea></label><label>Считать долгой паузой через, дней<input name="warningDays" type="number" min="1" max="3650" required value="${n.warningDays}"></label><button class="primary wide" type="submit">Сохранить изменения</button></form><div class="section-label">ЗАПИСАТЬ ПРОДВИЖЕНИЕ</div><form id="progress-form"><label>Что сделал / где остановился<textarea name="result" required maxlength="4000" placeholder="Например: разобрал JOIN. Дальше — GROUP BY."></textarea></label><label>Когда<input name="date" type="date" required max="${today()}" value="${today()}"></label><button type="submit" class="wide">Записать результат</button><p class="muted">Результат обновляет давность. Он не завершает всю ветку.</p></form><div class="section-label">ИСТОРИЯ РЕЗУЛЬТАТОВ · ${events.length}</div>${events.length?events.map(e=>`<div class="activity-entry"><time>${fullDate(e.date)}</time>${escape(e.text)}</div>`).join(''):'<p class="panel-empty">История этой ветки пока пуста. Результаты дочерних задач хранятся в их карточках.</p>'}${n.parentId!==null?`<button class="danger" id="delete-node">Удалить ветку${cs.length?' и её продолжения':''}</button>`:''}`;
  const parent=$('#edit-form [name="parentId"]');if(parent)parent.value=n.parentId;
  $('#panel-add').onclick=()=>openAdd(n.id);
  if($('#panel-fold'))$('#panel-fold').onclick=()=>{n.collapsed=!n.collapsed;changed();renderPanel();};
  $('#edit-form').onsubmit=e=>{
    e.preventDefault();const f=new FormData(e.target),status=f.get('status');let doneDate=f.get('doneDate');
    if(doneDate&&doneDate>today()){toast('Дата выполнения не может быть в будущем.',true);return;}
    if(status==='done'&&!doneDate)doneDate=today();
    if(status!=='done'&&doneDate){toast('Для даты выполнения выбери состояние «Выполнено». Для промежуточного результата используй запись продвижения.',true);return;}
    const title=f.get('title').trim();if(!title){toast('Добавь название.',true);return;}
    const wasDone=n.status==='done'&&n.doneDate===doneDate;
    if(status==='done'&&!wasDone&&n.events.length>=2000){toast('В журнале уже 2 000 записей.',true);return;}
    Object.assign(n,{title,status,planDate:f.get('planDate'),doneDate,notes:f.get('notes'),nextStep:f.get('nextStep'),warningDays:Number(f.get('warningDays'))});
    if(n.parentId!==null){n.kind=f.get('kind');n.parentId=f.get('parentId');unfoldAncestors(n);}
    if(status==='done'&&!wasDone)n.events.push({date:doneDate,text:'Выполнено: '+n.title});
    changed('Карточка сохранена');renderPanel();
  };
  $('#progress-form').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target),text=f.get('result').trim(),date=f.get('date');if(!text||!validDate(date)||date>today()){toast('Проверь результат и дату.',true);return;}if(n.events.length>=2000){toast('В журнале уже 2 000 записей.',true);return;}n.events.push({date,text});changed('Результат записан');renderPanel();};
  if($('#delete-node'))$('#delete-node').onclick=()=>{const ids=new Set(subtree(state.nodes,n.id));if(!confirm(`Удалить «${n.title}»${ids.size>1?` и ${ids.size-1} дочерних элементов`:''}?`))return;state.nodes=state.nodes.filter(x=>!ids.has(x.id));closePanel();changed('Ветка удалена');};
}
nodesEl.addEventListener('click',e=>{const add=e.target.closest('[data-add]'),fold=e.target.closest('[data-fold]'),node=e.target.closest('[data-id]');if(add){openAdd(add.dataset.add);return;}if(fold){const n=byId(fold.dataset.fold);n.collapsed=!n.collapsed;changed();return;}if(node)openPanel(node.dataset.id);});
nodesEl.addEventListener('keydown',e=>{if(e.target.matches('[data-id]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openPanel(e.target.dataset.id);}});
document.addEventListener('click',e=>{const f=e.target.closest('[data-focus]');if(f)focusOn(f.dataset.focus);const v=e.target.closest('[data-filter]');if(v){filter=v.dataset.filter;$$('[data-filter]').forEach(b=>b.classList.toggle('active',b===v));render();}});
$('#scope-select').onchange=e=>focusOn(e.target.value);
$('.brand').onclick=e=>{e.preventDefault();focusOn('all');};
$('#add-area').onclick=()=>openAdd(root().id,'area');
$('#add-top').onclick=()=>openAdd(selected||(focus==='all'?root().id:focus),focus==='all'?'area':'task');
$('#add-form').onsubmit=e=>{e.preventDefault();const title=$('#add-title').value.trim();if(!title)return;const parent=byId($('#add-parent').value);if(!parent){toast('Родительская ветка не найдена.',true);return;}if(state.nodes.length>=2000){alert('В карте уже 2 000 карточек. Сначала освободи место.');return;}const n=makeNode(crypto.randomUUID(),parent.id,title,$('#add-kind').value,{planDate:$('#add-date').value});state.nodes.push(n);parent.collapsed=false;unfoldAncestors(n);$('#add-dialog').close();if(focus!=='all'&&!subtree(state.nodes,focus).includes(n.id))focus='all';changed('Ветка добавлена');if(selected){selected=n.id;renderPanel();}else{const p=positions.get(n.id);if(p){pan.x=canvas.clientWidth/2-(p.x+p.w/2)*scale;pan.y=canvas.clientHeight/2-(p.y+p.h/2)*scale;updateTransform();}}};
$('#cancel-add').onclick=$('#cancel-add-bottom').onclick=()=>$('#add-dialog').close();
$('#close-panel').onclick=$('#shade').onclick=closePanel;
$('#help').onclick=()=>$('#help-dialog').showModal();$('#close-help').onclick=()=>$('#help-dialog').close();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#inspector').hidden&&!$('#add-dialog').open&&!$('#help-dialog').open)closePanel();});
$('#inspector').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const items=[...$('#inspector').querySelectorAll('button,input,textarea,select')].filter(el=>!el.disabled);if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}});
$('#search').oninput=e=>{query=e.target.value.trim().toLocaleLowerCase();if(query){const matches=state.nodes.filter(n=>n.title.toLocaleLowerCase().includes(query));for(const n of matches)unfoldAncestors(n);if(matches.length)focus='all';render();if(matches.length){const p=positions.get(matches[0].id);pan={x:canvas.clientWidth/2-(p.x+p.w/2)*scale,y:canvas.clientHeight/2-(p.y+p.h/2)*scale};updateTransform();}}else{render();fit();}};
$('#zoom-in').onclick=()=>zoom(1.2);$('#zoom-out').onclick=()=>zoom(1/1.2);$('#zoom-value').onclick=()=>zoom(1/scale);$('#fit').onclick=()=>fit(true);
const pointers=new Map();let gesture=null,moved=false;
canvas.addEventListener('pointerdown',e=>{if(e.target.closest('.node'))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);if(pointers.size===1){gesture={x:e.clientX,y:e.clientY,panX:pan.x,panY:pan.y};moved=false;}else if(pointers.size===2){const a=[...pointers.values()];gesture={distance:Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y),scale,panX:pan.x,panY:pan.y,midX:(a[0].x+a[1].x)/2,midY:(a[0].y+a[1].y)/2};}canvas.classList.add('dragging');});
canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===1&&gesture.x!==undefined){pan.x=gesture.panX+e.clientX-gesture.x;pan.y=gesture.panY+e.clientY-gesture.y;moved=true;updateTransform();}else if(pointers.size===2&&gesture.distance){const a=[...pointers.values()],rect=canvas.getBoundingClientRect(),distance=Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y),s=Math.max(.12,Math.min(1.7,gesture.scale*distance/gesture.distance)),mx=(a[0].x+a[1].x)/2-rect.left,my=(a[0].y+a[1].y)/2-rect.top,ox=gesture.midX-rect.left,oy=gesture.midY-rect.top;pan.x=mx-(ox-gesture.panX)*(s/gesture.scale);pan.y=my-(oy-gesture.panY)*(s/gesture.scale);scale=s;updateTransform();}});
function endPointer(e){pointers.delete(e.pointerId);if(pointers.size===1){const a=[...pointers.values()][0];gesture={x:a.x,y:a.y,panX:pan.x,panY:pan.y};}else if(!pointers.size){gesture=null;canvas.classList.remove('dragging');}}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);
canvas.addEventListener('wheel',e=>{e.preventDefault();if(e.ctrlKey||e.metaKey){const r=canvas.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.008),e.clientX-r.left,e.clientY-r.top);}else{pan.x-=e.deltaX;pan.y-=e.deltaY;updateTransform();}},{passive:false});
canvas.addEventListener('keydown',e=>{if(e.target!==canvas)return;if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();pan.x+=e.key==='ArrowLeft'?60:e.key==='ArrowRight'?-60:0;pan.y+=e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0;updateTransform();}else if(e.key==='+'||e.key==='=')zoom(1.2);else if(e.key==='-')zoom(1/1.2);else if(e.key==='0')fit(true);});
function download(data=state, label='map'){const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vetki-'+label+'-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Начато скачивание копии');}
$('#export').onclick=()=>download();
$('#import').onclick=()=>{$('#import-file').value='';$('#import-file').click();};
$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;const previous=state;if(file.size>5000000){toast('Файл слишком большой. Максимум — 5 МБ.',true);return;}let imported;try{imported=validateData(JSON.parse(await file.text()));}catch(err){toast(err.message||'Не удалось прочитать карту.',true);return;}if(previous!==state){toast('Карта обновилась. Повтори импорт.',true);return;}if(!confirm(account.connected?'Импорт заменит карту в облаке на всех устройствах. Сначала сохрани копию. Продолжить?':'Заменить текущую карту данными из файла? Для сохранения текущей карты сначала сделай экспорт.'))return;if(selected)closePanel();state=imported;demo=false;if(!account.connected)corrupt=false;focus='all';query='';$('#search').value='';changed('Карта импортирована');fit();};
$('#restore').onclick=()=>{if(!confirm(account.connected?'Заменить облачную карту примером на всех устройствах? Сначала сохрани копию.':'Вернуть демонстрационный пример? Текущие изменения будут заменены. Их можно предварительно экспортировать.'))return;if(selected)closePanel();state=createDemo();demo=true;focus='all';query='';$('#search').value='';filter='all';$$('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all'));changed('Пример восстановлен');fit();};
$('#today-label').textContent=new Date(today()+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',weekday:'short'});
render();requestAnimationFrame(()=>fit());
const account=setupAccount({
  current:()=>state, localValid:()=>!corrupt, download, toast,
  canReplace:()=>!selected&&!document.querySelector('dialog[open]')&&!pointers.size,
  replace(next,reset){
    const lostFocus=focus!=='all'&&!next.nodes.some(n=>n.id===focus);
    state=next;demo=false;
    if(reset){
      focus='all';query='';filter='all';$('#search').value='';
      $$('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all'));
    }
    render();if(reset||lostFocus)fit();
  }
});
let previousWidth=canvas.clientWidth;new ResizeObserver(()=>{if(Math.abs(canvas.clientWidth-previousWidth)>50){previousWidth=canvas.clientWidth;fit();}}).observe(canvas);
if(corrupt)toast('Сохранённая карта не прочитана. Загружен пример; исходные данные в браузере пока не изменены.',true);

// Restrict the worker to the published app directory, even on a shared Pages host.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js', {scope: './'})
    .catch(() => console.warn('Не удалось подключить страницу для запуска без сети.'));
}

import {setupAccount} from './account.js?v=56f3d36e49bc';
import {STORAGE_KEY,today,validDate,daysBetween,subtree,lastActivity,summarize,makeNode,createDemo,validateData,isGroup,checkParent,checkChange,progress,predecessors,restrictions,setSequence,removeBranch} from './core.js?v=56f3d36e49bc';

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
let summary;
const kids=id=>summary.get(id).children;
const dateLabel=s=>validDate(s)?new Date(s+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short'}):'';
const fullDate=s=>validDate(s)?new Date(s+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):'';
const dayWords=n=>n%10===1&&n%100!==11?'день':n%10>=2&&n%10<=4&&!(n%100>=12&&n%100<=14)?'дня':'дней';
function recency(s) {if(!s)return 'Нет записанных действий';const d=daysBetween(s,today());return d===0?'Сегодня':d===1?'Вчера':`${d} ${dayWords(d)} назад`;}
function toast(message,error=false){clearTimeout(toastTimer);$('#toast').textContent=message;$('#toast').classList.toggle('error',error);$('#toast').hidden=false;toastTimer=setTimeout(()=>$('#toast').hidden=true,error?6500:3200);}
function save(){if(account.connected){account.save(state);return true;}try{localStorage.setItem(STORAGE_KEY,JSON.stringify(state));$('#save-status').textContent='Сохранено в этом браузере';$('#settings-open').dataset.tone='local';return true;}catch{$('#save-status').textContent='Не удалось сохранить';$('#settings-open').dataset.tone='error';toast('Браузер не сохранил изменения. Сделай экспорт карты.',true);return false;}}
function changed(message){if(!account.connected)demo=false;const ok=save();render();if(message&&ok)toast(message);}
function palette(n){let a=n,guard=0;while(a&&a.parentId!==root().id&&a.parentId!==null&&guard++<state.nodes.length)a=byId(a.parentId);return palettes[Math.max(0,kids(root().id).findIndex(x=>x.id===a?.id))%palettes.length];}
function pathOf(n){const p=[];let a=n;while(a){p.unshift(a.title);a=byId(a.parentId);}return p;}
function isRelevant(n){
  if(query)return n.title.toLocaleLowerCase().includes(query);
  if(filter==='attention')return !!summary.get(n.id).attention||summary.get(n.id).alerts>0;
  if(filter==='planned')return summary.get(n.id).planned;
  return true;
}
function nodeHeight(n){
  const base=n.kind==='root'?105:n.kind==='area'?106:n.events.length?130:110;
  return base+(n.afterId?24:0)+(n.title.length>23?20:0);
}
function unfoldAncestors(n){let p=byId(n.parentId);while(p){p.collapsed=false;p=byId(p.parentId);}}
function layout(){
  positions=new Map();const head=focus==='all'?root():byId(focus)||root();const tops=head.collapsed?[]:kids(head.id);let cursor=0,maxY=0;
  function maxDepth(n,depth=0){return n.collapsed?depth:Math.max(depth,...kids(n.id).map(c=>maxDepth(c,depth+1)));}
  function place(n,depth,colX,y){const h=nodeHeight(n);positions.set(n.id,{x:colX+depth*30,y,w:270,h});let next=y+h+20;if(!n.collapsed)for(const child of kids(n.id))next=place(child,depth+1,colX,next);return next;}
  for(const n of tops){const width=270+30*maxDepth(n);maxY=Math.max(maxY,place(n,0,cursor,Math.max(180,nodeHeight(head)+88)));cursor+=width+46;}
  const width=Math.max(360,cursor?cursor-46:360);positions.set(head.id,{x:(width-(head.kind==='root'?210:270))/2,y:24,w:head.kind==='root'?210:270,h:nodeHeight(head)});
  graphSize={width:width+40,height:Math.max(maxY,200)+28};
  for(const p of positions.values())p.x+=20;
  const paths=[];
  for(const [id,p] of positions){const n=byId(id);if(!positions.has(n.parentId))continue;const parent=positions.get(n.parentId);const color=palette(n).line;let d;
    if(n.parentId===head.id){const sx=parent.x+parent.w/2,sy=parent.y+parent.h,tx=p.x+p.w/2,ty=p.y;d=`M ${sx} ${sy} V ${sy+20} Q ${sx} ${sy+30} ${sx+(tx>sx?10:tx<sx?-10:0)} ${sy+30} H ${tx} V ${ty}`;}
    else {const sx=parent.x+13,sy=parent.y+parent.h,tx=p.x,ty=p.y+26;d=`M ${sx} ${sy} V ${ty-10} Q ${sx} ${ty} ${sx+10} ${ty} H ${tx}`;}
    if(n.afterId&&positions.has(n.afterId)){
      const prev=positions.get(n.afterId);
      const horizontal=prev.x!==p.x;
      const x=p.x+34,y=p.y;
      const left=p.x-9;
      const line=horizontal?
        `M ${prev.x+prev.w} ${prev.y+34} h 11 V ${y-13} H ${x} V ${y-1}`:
        `M ${prev.x} ${prev.y+prev.h-16} H ${left} V ${y-10} H ${x} V ${y-1}`;
      const ink=n.strict?'#986125':'#32765d';
      paths.push(`<path d="${line}" fill="none" stroke="${ink}" stroke-width="2" stroke-linejoin="round"/><path d="M ${x-5} ${y-7} l 5 7 5 -7 Z" fill="${ink}"/>`);
      continue;
    }
    paths.push(`<path d="${d}" stroke="${color}" stroke-width="1.7" fill="none"/>`);
  }
  $('#edges').setAttribute('width',graphSize.width);$('#edges').setAttribute('height',graphSize.height);$('#edges').innerHTML=paths.join('');world.style.width=graphSize.width+'px';world.style.height=graphSize.height+'px';
}
function nodeHtml(n,p){
  const c=palette(n),{children:cs,last,attention:a,alerts,closed,waiting}=summary.get(n.id);
  const prev=summary.get(n.afterId)?.node;
  const step=prev?`<div class="order ${n.strict?'strict':''}" title="${escape(prev.title)}">${waiting?'Ожидает':n.strict?'Строго после':'После'} · ${escape(prev.title)}</div>`:'';
  const plus=closed||(waiting&&n.kind!=='task')?'':`<button class="node-plus" data-add="${escape(n.id)}" title="Добавить ветку" aria-label="Добавить ветку к ${escape(n.title)}">＋</button>`;
  let tag='',meta=recency(last),peek='';
  if(n.status==='paused')tag='<span class="node-tag paused"><i class="dot paused"></i>Отложено</span>';
  else if(n.status==='done'){tag=`<span class="node-tag done"><i class="dot done"></i>${statusLabel(n.kind)}</span>`;meta=n.doneDate?dateLabel(n.doneDate):meta;}
  else if(waiting){tag='<span class="node-tag paused">Ожидает выполнения</span>';meta='';}
  else if(a==='stale')tag=`<span class="node-tag stale"><i class="dot stale"></i>${daysBetween(last,today())} ${dayWords(daysBetween(last,today()))} без действий</span>`;
  else if(n.planDate){const late=n.planDate<today();tag=`<span class="node-tag ${late?'stale':'planned'}"><i class="dot ${late?'stale':'planned'}"></i>${late?'Срок прошёл · ':''}${dateLabel(n.planDate)}</span>`;}
  else if(a==='empty')tag='<span class="node-tag empty"><i class="dot empty"></i>Нет плана</span>';
  if(tag&&a==='stale')meta=n.planDate?`План: ${dateLabel(n.planDate)}`:'';
  if(n.kind==='root'){meta=`${state.nodes.length-1} веток · всё связано`;tag='';peek='';}
  if(n.kind==='area'){peek='';if(alerts)tag=`<span class="node-alert">Внимание: ${alerts}</span>`;}
  if(closed&&closed!==n&&n.status!=='done'){tag='<span class="node-tag paused">Ветка закрыта</span>';meta='';}
  if(n.events.length&&n.kind!=='area'&&n.kind!=='root'&&n.status!=='done')
    peek=n.events.reduce((a,b)=>a.date>b.date?a:b).text;
  return `<div role="button" tabindex="0" aria-label="${escape(n.title)}, ${escape(meta)}" class="node kind-${n.kind} status-${n.status}${selected===n.id?' selected':''}${isRelevant(n)?'':' dimmed'}${query&&isRelevant(n)?' matched':''}${a==='empty'?' type-empty':''}" data-id="${escape(n.id)}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;--accent:${c.accent};--tint:${c.tint};--line:${c.line}"><div class="node-top"><span class="node-label">${n.kind==='area'?c.icon+' ':''}${escape(kinds[n.kind])}</span><div class="node-controls">${cs.length?`<button class="node-fold" data-fold="${escape(n.id)}" title="${n.collapsed?'Развернуть':'Свернуть'} ${cs.length} веток" aria-label="${n.collapsed?'Развернуть':'Свернуть'} ${escape(n.title)}">${n.collapsed?'＋'+cs.length:'−'}</button>`:''}${plus}</div></div>${step}<div class="node-title">${escape(n.title)}</div><div class="node-meta">${tag}${meta?`<span>${escape(meta)}</span>`:''}</div>${peek?`<div class="node-peek">${escape(peek)}</div>`:''}</div>`;
}
function render(){
  summary=summarize(state.nodes);
  if(focus!=='all'&&!byId(focus))focus='all';
  layout();nodesEl.innerHTML=[...positions].map(([id,p])=>nodeHtml(byId(id),p)).join('');
  const areas=kids(root().id);
  $('#directions').innerHTML=areas.map((a,i)=>`<button class="nav-item ${focus===a.id?'active':''}" data-focus="${escape(a.id)}"><span class="nav-icon" style="color:${palettes[i%4].line}">${palettes[i%4].icon}</span><span>${escape(a.title)}</span><span class="nav-count">${summary.get(a.id).size-1}</span></button>`).join('');
  $('.nav-item[data-focus="all"]').classList.toggle('active',focus==='all');$('#total-count').textContent=state.nodes.length-1;
  $('#scope-select').innerHTML='<option value="all">Вся карта</option>'+areas.map(a=>`<option value="${escape(a.id)}">${escape(a.title)}</option>`).join('');$('#scope-select').value=focus;
  $('#attention-count').textContent=summary.get(root().id).alerts;
  $('#scope-name').textContent=focus==='all'?'Карта внимания':byId(focus).title;
  $('#empty-search').hidden=!query||state.nodes.some(n=>n.title.toLocaleLowerCase().includes(query));
  $('#demo-tag').hidden=!demo;
  updateTransform();
}
function updateTransform(){world.style.transform=`translate(${pan.x}px,${pan.y}px) scale(${scale})`;$('#zoom-value').textContent=Math.round(scale*100)+'%';}
function fit(all=false){const w=canvas.clientWidth,h=canvas.clientHeight;scale=Math.max(.12,Math.min(1,(w-32)/graphSize.width,...(all?[(h-32)/graphSize.height]:[])));if(w<600&&!all)scale=Math.max(scale,.65);pan={x:(w-graphSize.width*scale)/2,y:12};updateTransform();}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){const next=Math.max(.12,Math.min(1.7,scale*factor));pan.x=x-(x-pan.x)*(next/scale);pan.y=y-(y-pan.y)*(next/scale);scale=next;updateTransform();}
function focusOn(id){focus=id;render();fit();}
function optionTree(exclude=new Set(),currentId=null) {
  const options=[];
  function add(n,depth,blocked=false){
    if(exclude.has(n.id))return;
    blocked=blocked||(isGroup(n)&&n.status==='done')||!!summary.get(n.id).waiting;
    if(!blocked||n.id===currentId)options.push(`<option value="${escape(n.id)}">${escape('· '.repeat(Math.min(depth,6))+n.title)}</option>`);
    for(const c of kids(n.id))add(c,depth+1,blocked);
  }
  add(root(),0);
  return options.join('');
}
let following=false;
function selectRelation(next){
  const task=byId($('#add-parent').value)?.kind==='task';
  const source=byId($('#add-parent').value);
  const waiting=task&&!!restrictions(state.nodes,source).waiting;
  $('#inside').disabled=waiting;
  following=task&&(next||waiting);
  $('#add-choice').hidden=!task;
  $('#inside').setAttribute('aria-pressed',String(!following));
  $('#following').setAttribute('aria-pressed',String(following));
  $('#mode-label').hidden=!following;
  $('#add-description').textContent=!following?'Новая карточка станет частью задачи.':
    $('#add-mode').value==='strict'?'Шаг на том же уровне. Начать можно после завершения предыдущей задачи.':'Шаг на том же уровне. Выполнять можно в любом порядке.';
  $('#add-error').hidden=true;
}
$('#inside').onclick=()=>selectRelation(false);
$('#following').onclick=()=>selectRelation(true);
$('#add-mode').onchange=()=>selectRelation(true);
$('#add-parent').onchange=()=>{ $('#add-mode').value='free';selectRelation(false); };
function openAdd(parentId,kind='task'){
  const source=byId(parentId);
  const {closed,waiting}=restrictions(state.nodes,source);
  if(closed)return toast('Открой закрытую ветку, чтобы добавить карточку.',true);
  if(waiting&&source.kind!=='task')return toast('Сначала заверши предыдущий шаг.',true);
  $('#add-form').reset();
  $('#add-parent').innerHTML=optionTree(new Set(),parentId);
  $('#add-parent').value=parentId;
  $('#add-kind').value=kind;
  selectRelation(false);
  $('#add-dialog').showModal();
  (source.kind==='task'?$(waiting?'#following':'#inside'):$('#add-title')).focus();
}
$('#add-form').onsubmit=e=>{
  e.preventDefault();
  try {
    const source=byId($('#add-parent').value);
    const title=$('#add-title').value.trim();
    if(!title)throw Error('Добавь название.');
    if(state.nodes.length>=2000)throw Error('В карте уже 2 000 карточек. Сначала освободи место.');
    if(!source || restrictions(state.nodes,source).closed) throw Error('Выбери открытую ветку.');
    const parent=following?byId(source.parentId):source;
    checkParent(state.nodes,parent?.id);
    const planDate=$('#add-date').value;
    if(planDate&&!validDate(planDate))throw Error('Проверь дату плана.');
    const n=makeNode(crypto.randomUUID(),parent.id,title,$('#add-kind').value,{planDate});
    if(following)setSequence(n,source.id,$('#add-mode').value==='strict');
    state.nodes.push(n);
    unfoldAncestors(n);
    $('#add-dialog').close();
    if(focus!=='all'&&!subtree(state.nodes,focus).includes(n.id))focus='all';
    if(selected)selected=n.id;
    changed(following?'Добавлен следующий шаг':'Ветка добавлена');
    centerCard(n.id);
    if(selected)renderPanel();
  } catch(err){$('#add-error').textContent=err.message;$('#add-error').hidden=false;}
};
function centerCard(id){
  const p=positions.get(id);
  if(!p)return;
  pan={x:canvas.clientWidth/2-(p.x+p.w/2)*scale,y:canvas.clientHeight/2-(p.y+p.h/2)*scale};
  updateTransform();
}
function openPanel(id){
  const n=byId(id);if(!n)return;selected=id;savedFocus=document.activeElement;$('#shade').hidden=false;$('#inspector').hidden=false;document.body.classList.add('panel-open');renderPanel();render();$('#close-panel').focus();
}
function closePanel(){const old=selected;selected=null;$('#shade').hidden=true;$('#inspector').hidden=true;document.body.classList.remove('panel-open');render();const item=[...nodesEl.querySelectorAll('[data-id]')].find(el=>el.dataset.id===old);(item||savedFocus)?.focus();}
function progressView(n) {
  const {planned,done,other}=progress(state.nodes,n.id);
  const items=[...planned,...done,...other];
  const ids=new Set(subtree(state.nodes,n.id));
  const projects=state.nodes.filter(x=>x.kind==='project'&&x.id!==n.id&&ids.has(x.id));
  $('#progress-view').innerHTML=`
    <div class="summary"><span><strong>${planned.length}</strong>Запланировано</span>
      <span><strong>${done.length}</strong>Выполнено</span></div>
    <details class="filters"><summary>Фильтры</summary>
      ${projects.length?`<label>Проект<select id="project-filter"><option value="">Все проекты</option>${projects.map(x=>`<option value="${escape(x.id)}">${escape(x.title)}</option>`).join('')}</select></label>`:''}
      <div class="form-row"><label>С даты<input id="date-from" type="date"></label><label>По дату<input id="date-to" type="date"></label></div>
      <button id="reset-filter" type="button">Сбросить</button>
    </details>
    <div id="progress-list"></div>`;
  function paint(){
    const project=$('#project-filter')?.value;
    const ids=project?new Set(subtree(state.nodes,project)):null;
    const start=$('#date-from').value,end=$('#date-to').value;
    const date=x=>x.status==='done'?x.doneDate:x.planDate;
    const show=x=>(!ids||ids.has(x.id))&&(!start||date(x)>=start)&&(!end||date(x)&&date(x)<=end);
    function group(name,list,finished=false) {
      const tasks=list.filter(show);
      if(!tasks.length)return '';
      return `<h3 class="list-heading">${name} <span>${tasks.length}</span></h3>`+tasks.map(x=>{
        const where=pathOf(x).slice(pathOf(n).length,-1).join(' / ');
        const blocked=summary.get(x.id).waiting;
        const day=date(x);
        const info=[where,x.status==='paused'?'Отложено':'',blocked?'После «'+blocked.title+'»':''].filter(Boolean).join(' · ');
        return `<button type="button" class="progress-entry ${finished?'complete':''}" data-task="${escape(x.id)}">
          <span class="tick" aria-hidden="true">${finished?'✓':''}</span>
          <span>${escape(x.title)}${info?`<small>${escape(info)}</small>`:''}</span>
          <time class="${!finished&&x.status==='open'&&day&&day<today()?'late':''}">${day?day.split('-').reverse().join('.'):'Без даты'}</time></button>`;
      }).join('');
    }
    const list=$('#progress-list');
    const invalid=start&&end&&start>end;
    const content=group('Запланировано',planned)+group('Выполнено',done,true)+group('Без даты или отложены',other);
    list.innerHTML=invalid?'<p class="notice">Начало периода позже его окончания.</p>':
      content||`<p class="panel-empty">${items.length?'По этим условиям задач нет.':'Здесь появятся задачи из всей ветки.'}</p>`;
    $$('.summary strong').forEach((el,i)=>el.textContent=[planned,done][i].filter(show).length);
  }
  $('.filters').onchange=paint;
  $('#reset-filter').onclick=()=>{$$('.filters input,.filters select').forEach(x=>x.value='');paint();};
  $('#progress-list').onclick=e=>{
    const row=e.target.closest('[data-task]');
    if(!row)return;
    const snapshot={id:n.id,scroll:$('#inspector').scrollTop,filters:$('.filters').open,
      values:$$('.filters input,.filters select').map(x=>[x.id,x.value])};
    const task=byId(row.dataset.task);
    unfoldAncestors(task);
    openPanel(task.id);
    centerCard(task.id);
    const back=$('#back-progress');
    back.hidden=false;
    back.onclick=()=>{
      openPanel(snapshot.id);
      $('#progress-tab').click();
      $('.filters').open=snapshot.filters;
      for(const [id,value] of snapshot.values)if($('#'+id))$('#'+id).value=value;
      $('.filters').dispatchEvent(new Event('change'));
      $('#inspector').scrollTop=snapshot.scroll;
    };
  };
  paint();
}
function askClose(title,count){
  const dialog=$('#close-branch');
  $('#close-notice').textContent=`В ветке «${title}» осталось задач без отметки о выполнении — ${count}.`;
  dialog.returnValue='cancel';
  return new Promise(resolve=>{
    const finish=accepted=>{
      dialog.oncancel=dialog.querySelector('form').onsubmit=null;
      dialog.close();
      resolve(accepted);
    };
    dialog.oncancel=e=>{e.preventDefault();finish(false);};
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      finish(e.submitter?.value==='close');
    };
    dialog.showModal();
  });
}
function statusLabel(kind) {
  return kind==='area'?'Закрыто':kind==='project'?'Завершён':'Выполнено';
}
function renderPanel(){
  const n=byId(selected);
  if(!n){closePanel();return;}
  const last=summary.get(n.id).last,cs=kids(n.id);
  const events=[...n.events].reverse().sort((a,b)=>b.date.localeCompare(a.date));
  const links=state.nodes.filter(x=>x.afterId===n.id);
  const {closed,waiting}=summary.get(n.id);
  const readOnly=closed&&closed!==n;
  const canAdd=!closed&&(!waiting||n.kind==='task');
  const group=isGroup(n);
  const top=n.parentId===null;
  const hasComment=n.kind==='task'&&!closed&&!waiting;
  const before=byId(n.afterId);
  $('#inspector-breadcrumb').textContent=pathOf(n).slice(0,-1).join(' / ')||'Карта внимания';
  $('#inspector').scrollTop=0;
  $('#panel-content').innerHTML=`
    <button id="back-progress" type="button" hidden>← К продвижению</button>
    <span class="chip">${escape(kinds[n.kind])}</span>
    <h2 class="panel-heading">${escape(n.title)}</h2>
    ${group?`<div class="switch" role="group" aria-label="Раздел карточки">
      <button id="main-tab" aria-pressed="true">Основное</button>
      <button id="progress-tab" aria-pressed="false">Продвижение</button>
    </div><section id="progress-view" hidden></section>`:''}
    <section id="main-view">
      ${closed?`<div class="notice">${readOnly?'Ветка «'+escape(closed.title)+'» закрыта. Доступен просмотр.':'Ветка закрыта. Новые карточки можно добавлять после открытия.'}
        ${readOnly?`<button type="button" data-jump="${escape(closed.id)}">К закрытой ветке</button>`:'<button type="button" id="reopen">Открыть снова</button>'}</div>`:''}
      ${waiting?`<div class="notice">Сначала заверши «${escape(waiting.title)}».<button data-jump="${escape(waiting.id)}">К предыдущему шагу</button></div>`:''}
      ${before&&!waiting?`<button class="step-link" data-jump="${escape(before.id)}">← ${escape(before.title)}</button>`:''}
      ${links.map(x=>`<button class="step-link" data-jump="${escape(x.id)}">→ ${escape(x.title)}</button>`).join('')}
      <div class="panel-indicator"><strong>${escape(recency(last))}</strong>${last?'Последнее действие — '+fullDate(last):'Здесь пока нет записанных результатов.'}${cs.length?'<br>Учитываются действия в дочерних ветках.':''}</div>
      <div class="panel-actions">
        ${canAdd?'<button class="primary" id="panel-add">＋ Добавить ветку</button>':''}
        ${cs.length?`<button id="panel-fold">${n.collapsed?'Развернуть':'Свернуть'} (${cs.length})</button>`:''}
      </div>
      <form id="edit-form">
        <fieldset ${readOnly?'disabled':''}>
          <label>Название<input name="title" required maxlength="160" value="${escape(n.title)}"></label>
          ${!top?`<label>Родительская ветка<select name="parentId">${optionTree(new Set(subtree(state.nodes,n.id)),n.parentId)}</select></label>`:''}
          <div class="form-row">
            <label>Тип<select name="kind" ${top||closed?'disabled':''}>${Object.entries(kinds).filter(([v])=>v!=='root'||top).map(([v,t])=>`<option value="${v}" ${v===n.kind?'selected':''}>${t}</option>`).join('')}</select></label>
            <label>Состояние<select name="status"><option value="open">В процессе</option><option value="done">${statusLabel(n.kind)}</option><option value="paused">Отложено</option></select></label>
          </div>
          <div class="form-row"><label>Дата плана<input name="planDate" type="date" value="${n.planDate}"></label>
            <label>Дата выполнения<input name="doneDate" type="date" max="${today()}" value="${n.doneDate}"></label></div>
          ${top?'':`<div id="sequence-fields">
            <label>Предыдущий шаг<select name="afterId"></select></label>
            <label id="edit-mode">Режим<select name="mode"><option value="free">Свободный</option><option value="strict">Строгий</option></select></label>
          </div>`}
          <label>Контекст и материалы<textarea name="notes" rows="2" maxlength="4000" placeholder="Что важно помнить?">${escape(n.notes)}</textarea></label>
          ${n.nextStep?`<div class="legacy"><strong>Из прежней карточки</strong><div>${escape(n.nextStep)}</div></div>`:''}
          <label>Считать долгой паузой через, дней<input name="warningDays" type="number" min="1" max="3650" required value="${n.warningDays}"></label>
          ${readOnly?'':'<button class="primary wide" type="submit">Сохранить изменения</button>'}
        </fieldset>
      </form>
      ${hasComment?`<form id="progress-form">
        <label>Комментарий<textarea name="result" required maxlength="4000" placeholder="Что получилось, где остановился?"></textarea></label>
        <label>Дата комментария<input name="date" type="date" required max="${today()}" value="${today()}"></label>
        <button type="submit" class="wide">Добавить комментарий</button>
      </form>`:''}
      ${events.length?`<div class="section-label">ИСТОРИЯ · ${events.length}</div>`+events.map(e=>`<div class="activity-entry" data-date="${e.date}"><time>${fullDate(e.date)}</time>${escape(e.text)}</div>`).join(''):''}
      ${!top&&!readOnly?`<button class="danger" id="delete-node">Удалить ветку${cs.length?' и её содержимое':''}</button>`:''}
    </section>`;
  if(group){
    function tab(progress){
      $('#main-view').hidden=progress;
      $('#progress-view').hidden=!progress;
      $('#main-tab').setAttribute('aria-pressed',String(!progress));
      $('#progress-tab').setAttribute('aria-pressed',String(progress));
      if(progress&&!$('#progress-list'))progressView(n);
    }
    $('#progress-tab').onclick=()=>tab(true);
    $('#main-tab').onclick=()=>tab(false);
  }
  for(const button of $$('[data-jump]'))button.onclick=()=>{
    const dest=byId(button.dataset.jump);
    unfoldAncestors(dest);
    if(focus!=='all'&&!subtree(state.nodes,focus).includes(dest.id))focus='all';
    openPanel(dest.id);
    centerCard(dest.id);
  };
  if(canAdd)$('#panel-add').onclick=()=>openAdd(n.id);
  if(cs.length)$('#panel-fold').onclick=e=>{
    n.collapsed=!n.collapsed;changed();
    e.target.textContent=(n.collapsed?'Развернуть':'Свернуть')+' ('+cs.length+')';
  };
  const form=$('#edit-form'),fields=form.elements;
  fields.status.value=n.status;
  function syncStatus(){
    const done=fields.status.value==='done';
    fields.doneDate.disabled=!done;
    fields.doneDate.value=done?(n.doneDate||today()):'';
  }
  syncStatus();
  fields.status.onchange=syncStatus;
  fields.kind.onchange=()=>fields.status.options[1].textContent=statusLabel(fields.kind.value);
  if(!top){
    fields.parentId.value=n.parentId;
    const changeMode=()=>{
      $('#edit-mode').hidden=!fields.afterId.value;
      fields.mode.value=fields.afterId.value===n.afterId&&n.strict?'strict':'free';
    };
    const refresh=()=>{
      const choices=predecessors(state.nodes,n,fields.parentId.value);
      $('#sequence-fields').hidden=!choices.length;
      fields.afterId.innerHTML='<option value="">Без связи</option>'+choices.map(x=>`<option value="${escape(x.id)}">${escape(x.title)}</option>`).join('');
      fields.afterId.value=fields.parentId.value===n.parentId?n.afterId||'':'';
      changeMode();
    };
    fields.parentId.onchange=refresh;
    fields.afterId.onchange=changeMode;
    refresh();
  }
  if(readOnly)return;
  if($('#reopen'))$('#reopen').onclick=()=>{
    n.status='open';n.doneDate='';changed('Ветка снова открыта');renderPanel();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    const next={...n,title:fields.title.value.trim(),status:fields.status.value,
      planDate:fields.planDate.value,doneDate:fields.status.value==='done'?fields.doneDate.value||today():'',
      notes:fields.notes.value,warningDays:Number(fields.warningDays.value)};
    if(!next.title)return toast('Добавь название.',true);
    if([next.planDate,next.doneDate].some(d=>d&&!validDate(d))||next.doneDate>today())return toast('Проверь даты.',true);
    if(!top){
      next.kind=fields.kind.value;
      next.parentId=fields.parentId.value;
      setSequence(next,fields.afterId.value,fields.mode.value==='strict');
    }
    const completing=next.status==='done'&&(n.status!=='done'||n.doneDate!==next.doneDate);
    if(completing&&n.events.length>=2000)return toast('В журнале уже 2 000 записей.',true);
    try{
      const unfinished=checkChange(state.nodes,n,next);
      if(unfinished&&!(await askClose(next.title,unfinished))){
        fields.status.value=n.status;syncStatus();return;
      }
    }catch(error){return toast(error.message,true);}
    if(n!==byId(selected))return;
    if(completing)next.events=[...n.events,{date:next.doneDate,text:statusLabel(next.kind)+' — '+next.title}];
    Object.assign(n,next);
    unfoldAncestors(n);
    changed('Карточка сохранена');renderPanel();
  };
  if(hasComment)$('#progress-form').onsubmit=e=>{
    e.preventDefault();
    const f=new FormData(e.target),text=f.get('result').trim(),date=f.get('date');
    if(!text||!validDate(date)||date>today())return toast('Проверь комментарий и дату.',true);
    if(n.events.length>=2000)return toast('В журнале уже 2 000 записей.',true);
    n.events.push({date,text});
    changed('Комментарий добавлен');
    const entry=document.createElement('div');
    entry.className='activity-entry';
    entry.innerHTML=`<time>${fullDate(date)}</time>${escape(text)}`;
    e.target.reset();
    let header=$('#main-view .section-label');
    if(!header){header=document.createElement('div');header.className='section-label';e.target.after(header);}
    header.textContent='ИСТОРИЯ · '+n.events.length;
    entry.dataset.date=date;
    const older=$$('.activity-entry').find(x=>x.dataset.date<=date);
    if(older)older.before(entry);
    else ($$('.activity-entry').at(-1)||header).after(entry);
    const latest=lastActivity(state.nodes,n.id);
    $('.panel-indicator').innerHTML=`<strong>${recency(latest)}</strong>Последнее действие — ${fullDate(latest)}${cs.length?'<br>Учитываются действия в дочерних ветках.':''}`;
  };
  if(!top)$('#delete-node').onclick=()=>{
    const count=subtree(state.nodes,n.id).length-1;
    const note=links.length?' Следующие шаги останутся без связи с этой карточкой.':'';
    if(!confirm(`Удалить «${n.title}»${count?' и все вложенные карточки ('+count+')':''}?${note}`))return;
    state.nodes=removeBranch(state.nodes,n.id);
    closePanel();changed('Ветка удалена');
  };
}
nodesEl.addEventListener('click',e=>{const add=e.target.closest('[data-add]'),fold=e.target.closest('[data-fold]'),node=e.target.closest('[data-id]');if(add){openAdd(add.dataset.add);return;}if(fold){const n=byId(fold.dataset.fold);n.collapsed=!n.collapsed;changed();return;}if(node)openPanel(node.dataset.id);});
nodesEl.addEventListener('keydown',e=>{if(e.target.matches('[data-id]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openPanel(e.target.dataset.id);}});
document.addEventListener('click',e=>{const f=e.target.closest('[data-focus]');if(f)focusOn(f.dataset.focus);const v=e.target.closest('[data-filter]');if(v){filter=v.dataset.filter;$$('[data-filter]').forEach(b=>b.classList.toggle('active',b===v));render();}});
$('#scope-select').onchange=e=>focusOn(e.target.value);
$('.brand').onclick=e=>{e.preventDefault();focusOn('all');};
$('#add-area').onclick=()=>openAdd(root().id,'area');
$('#add-top').onclick=()=>openAdd(selected||(focus==='all'?root().id:focus),focus==='all'?'area':'task');
$('#cancel-add').onclick=$('#cancel-add-bottom').onclick=()=>$('#add-dialog').close();
$('#close-panel').onclick=$('#shade').onclick=closePanel;
const settings=$('#settings');
$('#settings-open').onclick=()=>settings.showModal();
$('#settings-close').onclick=()=>settings.close();
settings.addEventListener('click',event=>{
  if(event.target!==settings)return;
  const r=settings.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)settings.close();
});
$('#help').onclick=()=>{settings.close();$('#help-dialog').showModal();};
$('#close-help').onclick=()=>$('#help-dialog').close();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#inspector').hidden&&!document.querySelector('dialog[open]'))closePanel();});
$('#inspector').addEventListener('keydown',e=>{if(e.key!=='Tab')return;const items=[...$('#inspector').querySelectorAll('button,input,textarea,select')].filter(el=>!el.matches(':disabled')&&el.getClientRects().length);if(e.shiftKey&&document.activeElement===items[0]){e.preventDefault();items.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===items.at(-1)){e.preventDefault();items[0].focus();}});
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
$('#export').onclick=()=>{settings.close();download();};
$('#import').onclick=()=>{settings.close();$('#import-file').value='';$('#import-file').click();};
$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;const previous=state;if(file.size>5000000){toast('Файл слишком большой. Максимум — 5 МБ.',true);return;}let imported;try{imported=validateData(JSON.parse(await file.text()));}catch(err){toast(err.message||'Не удалось прочитать карту.',true);return;}if(previous!==state){toast('Карта обновилась. Повтори импорт.',true);return;}if(!confirm(account.connected?'Импорт заменит карту в облаке на всех устройствах. Сначала сохрани копию. Продолжить?':'Заменить текущую карту данными из файла? Для сохранения текущей карты сначала сделай экспорт.'))return;if(selected)closePanel();state=imported;demo=false;if(!account.connected)corrupt=false;focus='all';query='';$('#search').value='';changed('Карта импортирована');fit();};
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

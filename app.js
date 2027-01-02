import {setupAccount} from './account.js?v=e7a8ad1428a1';
import {STORAGE_KEY,today,validDate,daysBetween,subtree,lastActivity,summarize,INBOX,childKinds,configureCatalog,catalog,statuses,active,finished,createCard,createDemo,validateData,isGroup,checkChange,progress,predecessors,restrictions,setSequence,removeBranch} from './core.js?v=e7a8ad1428a1';

const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {fetchCatalog} from './cloud.js?v=e7a8ad1428a1';
import {guest,persist} from './sync.js?v=e7a8ad1428a1';
try{
  configureCatalog(await fetchCatalog());
}catch(error){
  document.body.innerHTML='<main><p>Не удалось загрузить справочники. Проверь подключение к интернету.</p><a href="./">Повторить</a></main>';
  throw error;
}
const kinds={root:'Моя карта',...Object.fromEntries(catalog.types.map(t=>[t.code,t.label]))};
const modes=catalog.dependencies.map(d=>'<option value="'+escape(d.code)+'">'+escape(d.label)+'</option>').join('');
$('#add-mode').innerHTML=modes;
function statusChoices(select,kind,value){
  select.replaceChildren(...statuses(kind).map(s=>new Option(s.label,s.vetki_code)));
  if([...select.options].some(o=>o.value===value))select.value=value;
}
const palettes=[{accent:'#54866b',tint:'#edf5ef',line:'#bad2bf',icon:'◷'},{accent:'#697fba',tint:'#eff2fa',line:'#c4cee8',icon:'▣'},{accent:'#c08c69',tint:'#faf2ec',line:'#e7d2c2',icon:'♡'},{accent:'#9b83b7',tint:'#f5f0f8',line:'#d8cce4',icon:'◇'}];
let state,corrupt=false;
let demo=true;
try {
  const saved=await guest();
  demo=!saved;
  state=saved||createDemo();
}catch{state=createDemo();corrupt=true;}
let focus='all',filter='all',query='',selected=null,positions=new Map(),scale=1,pan={x:20,y:25},graphSize={width:1100,height:800},toastTimer;
let savedFocus=null,showIncoming=false;
const revealed=new Set();
const folded=n=>n.collapsed&&!revealed.has(n.id);
const isSection=n=>n.kind==='area'||n.kind==='sphere';
function toggleFold(n){
  n.collapsed=!folded(n);
  revealed.delete(n.id);
}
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
let localRevision=0;
function save(){
  if(account.connected){account.save(state);return true;}
  const rev=++localRevision;
  $('#save-status').textContent='Сохранение…';
  persist('guest',structuredClone(state)).then(()=>{
    if(account.connected||rev!==localRevision)return;
    $('#save-status').textContent='Сохранено в этом браузере';
    $('#settings-open').dataset.tone='local';
  }).catch(()=>{
    if(account.connected||rev!==localRevision)return;
    $('#save-status').textContent='Не удалось сохранить';
    $('#settings-open').dataset.tone='error';
    toast('Браузер не сохранил изменения. Сделай экспорт карты.',true);
  });
  return true;
}
function changed(message){if(!account.connected)demo=false;const ok=save();render();if(message&&ok)toast(message);}
function palette(n){return palettes[summary.get(n.id).color??0];}
function inInbox(n){
  while(n && n.parentId!==INBOX)n=summary.get(n.parentId)?.node;
  return !!n;
}
function ensureVisible(n){
  const incoming=inInbox(n);
  if(focus==='all'&&(!incoming||showIncoming))return;
  if(focus!=='all'&&subtree(state.nodes,focus).includes(n.id))return;
  focus=incoming?INBOX:'all';
}
function pathOf(n){const p=[];let a=n;while(a){p.unshift(a.title);if(a.parentId===INBOX)p.unshift('Входящие');a=byId(a.parentId);}return p;}
function isRelevant(n){
  if(query)return n.title.toLocaleLowerCase().includes(query);
  if(filter==='attention')return !!summary.get(n.id).attention||summary.get(n.id).alerts>0;
  if(filter==='planned')return summary.get(n.id).planned;
  return true;
}
function nodeHeight(n){
  const base=n.kind==='root'?105:isSection(n)?110:n.events.length?130:110;
  return base+(n.afterId?24:0)+(n.title.length>23?20:0);
}
function unfoldAncestors(n,local=false){
  for(let p=byId(n.parentId);p;p=byId(p.parentId)){
    if(local){if(p.collapsed)revealed.add(p.id);}
    else {p.collapsed=false;revealed.delete(p.id);}
  }
}
function layout(){
  positions=new Map();const head=focus===INBOX?null:focus==='all'?root():byId(focus);const tops=head&&!folded(head)?kids(head.id):[];let cursor=0,maxY=0;
  function maxDepth(n,depth=0){return folded(n)?depth:Math.max(depth,...kids(n.id).map(c=>maxDepth(c,depth+1)));}
  function place(n,depth,colX,y){const h=nodeHeight(n);positions.set(n.id,{x:colX+depth*30,y,w:270,h});let next=y+h+20;if(!folded(n))for(const child of kids(n.id))next=place(child,depth+1,colX,next);return next;}
  for(const n of tops){const width=270+30*maxDepth(n);maxY=Math.max(maxY,place(n,0,cursor,Math.max(180,nodeHeight(head)+88)));cursor+=width+46;}
  let width=Math.max(320,cursor?cursor-46:320);if(head)positions.set(head.id,{x:(width-(head.kind==='root'?210:270))/2,y:24,w:head.kind==='root'?210:270,h:nodeHeight(head)});
  // Unassigned cards have no edge to the root, even for mixed search results.
  if(!head||focus==='all'&&showIncoming){
    const left=head?width+80:0;
    let y=22;
    for(const n of kids(INBOX)){
      width=Math.max(width,left+270+30*maxDepth(n));
      y=place(n,0,left,y);
    }
    maxY=Math.max(maxY,y);
  }
  graphSize={width:width+40,height:Math.max(maxY,200)+28};
  for(const p of positions.values())p.x+=20;
  const paths=[];
  for(const [id,p] of positions){const n=byId(id);if(!positions.has(n.parentId))continue;const parent=positions.get(n.parentId);const color=palette(n).line;let d;
    if(n.parentId===head?.id){const sx=parent.x+parent.w/2,sy=parent.y+parent.h,tx=p.x+p.w/2,ty=p.y;d=`M ${sx} ${sy} V ${sy+20} Q ${sx} ${sy+30} ${sx+(tx>sx?10:tx<sx?-10:0)} ${sy+30} H ${tx} V ${ty}`;}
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
  const since=last||n.received;
  const prev=summary.get(n.afterId)?.node;
  const step=prev?`<div class="order ${n.strict?'strict':''}" title="${escape(prev.title)}">${waiting?'Ожидает':n.strict?'Строго после':'После'} · ${escape(prev.title)}</div>`:'';
  const plus=closed||(waiting&&n.kind!=='task')?'':`<button class="node-plus" data-add="${escape(n.id)}" title="Добавить ветку" aria-label="Добавить ветку к ${escape(n.title)}">＋</button>`;
  let tag='',meta=recency(last),peek='';
  if(n.status==='paused'||n.status==='canceled')tag='<span class="node-tag paused"><i class="dot paused"></i>'+escape(statusLabel(n.status))+'</span>';
  else if(n.status==='done'){tag=`<span class="node-tag done"><i class="dot done"></i>${escape(statusLabel())}</span>`;meta=n.doneDate?dateLabel(n.doneDate):meta;}
  else if(waiting){tag='<span class="node-tag paused">Ожидает выполнения</span>';meta='';}
  else if(a==='stale')tag=`<span class="node-tag stale"><i class="dot stale"></i>${daysBetween(since,today())} ${dayWords(daysBetween(since,today()))} без действий</span>`;
  else if(n.planDate){const late=n.planDate<today();tag=`<span class="node-tag ${late?'stale':'planned'}"><i class="dot ${late?'stale':'planned'}"></i>${late?'Срок прошёл · ':''}${dateLabel(n.planDate)}</span>`;}
  else if(a==='empty')tag='<span class="node-tag empty"><i class="dot empty"></i>Нет плана</span>';
  if(tag&&a==='stale')meta=n.planDate?`План: ${dateLabel(n.planDate)}`:'';
  if(n.parentId===INBOX&&!last&&active(n)&&a!=='stale')meta='Входящая · '+dateLabel(n.received);
  if(n.kind==='root'){meta=`На карте · ${summary.get(n.id).size-1}`;tag='';peek='';}
  if(isSection(n)){peek='';if(alerts)tag=`<span class="node-alert">Внимание: ${alerts}</span>`;}
  if(closed&&closed!==n&&n.status!=='done'){tag='<span class="node-tag paused">Ветка закрыта</span>';meta='';}
  if(n.events.length&&!isSection(n)&&n.kind!=='root'&&n.status!=='done')
    peek=n.events.reduce((a,b)=>a.date>b.date?a:b).text;
  return `<div role="button" tabindex="0" aria-label="${escape(n.title)}, ${escape(meta)}" class="node kind-${n.kind} status-${n.status}${selected===n.id?' selected':''}${isRelevant(n)?'':' dimmed'}${query&&isRelevant(n)?' matched':''}${a==='empty'?' type-empty':''}" data-id="${escape(n.id)}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px;--accent:${c.accent};--tint:${c.tint};--line:${c.line}"><div class="node-top"><span class="node-label">${n.kind==='sphere'?c.icon+' ':''}${escape(kinds[n.kind])}</span><div class="node-controls">${cs.length?`<button class="node-fold" data-fold="${escape(n.id)}" title="${folded(n)?'Развернуть':'Свернуть'} ${cs.length} веток" aria-label="${folded(n)?'Развернуть':'Свернуть'} ${escape(n.title)}">${folded(n)?'＋'+cs.length:'−'}</button>`:''}${plus}</div></div>${step}<div class="node-title">${escape(n.title)}</div><div class="node-meta">${tag}${meta?`<span>${escape(meta)}</span>`:''}</div>${peek?`<div class="node-peek">${escape(peek)}</div>`:''}</div>`;
}
function render(){
  summary=summarize(state.nodes);
  if(focus!=='all'&&focus!==INBOX&&!byId(focus))focus='all';
  const areas=kids(root().id).filter(x=>x.kind==='sphere');
  for(const [i,n] of kids(root().id).entries()){
    const color=(areas.includes(n)?areas.indexOf(n):i)%palettes.length;
    const queue=[n];
    for(const c of queue){summary.get(c.id).color=color;queue.push(...kids(c.id));}
  }
  layout();nodesEl.innerHTML=[...positions].map(([id,p])=>nodeHtml(byId(id),p)).join('');
  const incoming=kids(INBOX);
  const stale=incoming.filter(n=>summary.get(n.id).attention==='stale').length;
  $('#inbox-count').textContent=incoming.length;
  $('#inbox-count').classList.toggle('overdue',!!stale);
  $('#inbox-count').title=stale?'Давно без действий · '+stale:'Количество входящих';
  $('#empty-inbox').hidden=focus!==INBOX||!!incoming.length||!!query;
  $('#back-map').hidden=byId(focus)?.kind!=='project';
  $('#directions').innerHTML=areas.map((a,i)=>`<button class="nav-item ${focus===a.id?'active':''}" data-focus="${escape(a.id)}"><span class="nav-icon" style="color:${palettes[i%4].line}">${palettes[i%4].icon}</span><span>${escape(a.title)}</span><span class="nav-count">${summary.get(a.id).size-1}</span></button>`).join('');
  $$('.nav-item[data-focus]').forEach(btn=>btn.classList.toggle('active',btn.dataset.focus===focus));
  $('#total-count').textContent=summary.get(root().id).size-1;
  const scopes=[['all','Вся карта'],[INBOX,'Входящие · '+incoming.length+(stale?' • давно без действий '+stale:'')],...areas.map(a=>[a.id,a.title])];
  if(!scopes.some(([id])=>id===focus))scopes.push([focus,byId(focus).title]);
  $('#scope-select').replaceChildren(...scopes.map(([id,text])=>new Option(text,id)));
  $('#scope-select').value=focus;
  $('#attention-count').textContent=summary.get(focus==='all'?root().id:focus).alerts;
  $('#scope-name').textContent=focus==='all'?'Карта внимания':focus===INBOX?'Входящие':byId(focus).title;
  $('#empty-search').hidden=!query||state.nodes.some(n=>n.title.toLocaleLowerCase().includes(query));
  $('#demo-tag').hidden=!demo;
  updateTransform();
}
// Camera and search expansion belong to this browser and account, never to the shared map.
let owner='local',viewTimer;
function camera(){
  return {focus,scale,x:(canvas.clientWidth/2-pan.x)/scale,y:(canvas.clientHeight/2-pan.y)/scale,
    showIncoming,revealed:[...revealed]};
}
function storeView(){
  clearTimeout(viewTimer);
  try{localStorage.setItem('vetki-view:'+owner,JSON.stringify(camera()));}catch{}
}
function restoreView(){
  clearTimeout(viewTimer);
  let v;
  try{v=JSON.parse(localStorage.getItem('vetki-view:'+owner));}catch{}
  revealed.clear();
  showIncoming=false;
  focus='all';
  if(!v||![v.scale,v.x,v.y].every(Number.isFinite)||v.scale<=0||v.scale>1.7||
      (v.focus!=='all'&&v.focus!==INBOX&&!byId(v.focus))){render();fit();return;}
  focus=v.focus;showIncoming=!!v.showIncoming;
  if(Array.isArray(v.revealed))for(const id of v.revealed)if(byId(id)?.collapsed)revealed.add(id);
  render(); // Measure the canvas after the toolbar and demo badge have settled.
  scale=v.scale;
  pan={x:canvas.clientWidth/2-v.x*scale,y:canvas.clientHeight/2-v.y*scale};
  updateTransform();
}
window.addEventListener('pagehide',storeView);
document.addEventListener('visibilitychange',()=>{if(document.hidden)storeView();});
function updateTransform(){clearTimeout(viewTimer);viewTimer=setTimeout(storeView,150);world.style.transform=`translate(${pan.x}px,${pan.y}px) scale(${scale})`;$('#zoom-value').textContent=Math.round(scale*100)+'%';}
function fit(all=false){const w=canvas.clientWidth,h=canvas.clientHeight;scale=Math.max(.12,Math.min(1,(w-32)/graphSize.width,...(all?[(h-32)/graphSize.height]:[])));if(w<600&&!all)scale=Math.max(scale,.65);pan={x:(w-graphSize.width*scale)/2,y:12};updateTransform();}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){const next=Math.max(Math.min(scale,.02),Math.min(1.7,scale*factor));pan.x=x-(x-pan.x)*(next/scale);pan.y=y-(y-pan.y)*(next/scale);scale=next;updateTransform();}
function focusOn(id){
  focus=id;showIncoming=false;query='';$('#search').value='';
  if(byId(id)?.collapsed)revealed.add(id);
  render();fit();
}
function searchMap(value){
  query=value.trim().toLocaleLowerCase();
  if(!query){render();return;}
  const matches=state.nodes.filter(isRelevant);
  if(!matches.length){render();return;}
  const incoming=matches.filter(inInbox).length;
  focus=incoming===matches.length?INBOX:'all';
  showIncoming=incoming>0&&focus==='all';
  for(const n of matches)unfoldAncestors(n,true);
  render();
  const boxes=matches.map(n=>positions.get(n.id));
  const l=Math.min(...boxes.map(p=>p.x)),t=Math.min(...boxes.map(p=>p.y));
  const r=Math.max(...boxes.map(p=>p.x+p.w)),b=Math.max(...boxes.map(p=>p.y+p.h));
  const w=canvas.clientWidth,h=canvas.clientHeight;
  scale=Math.max(.00001,Math.min(1.15,(w-32)/(r-l),(h-34)/(b-t)));
  pan={x:(w-(r+l)*scale)/2,y:(h-(b+t)*scale)/2};updateTransform();
}
function optionTree(exclude=new Set(),currentId=null,kind=null,allowInbox=true,allowRoot=true) {
  const options=[];
  if(allowInbox&&(!kind||kind!=='sphere'))options.push('<option value="">'+(kind?'Входящие':'')+'</option>');
  function add(n,depth,blocked=false){
    if(exclude.has(n.id))return;
    blocked=blocked||(isGroup(n)&&finished(n))||!!summary.get(n.id).waiting;
    if(n.id===currentId||(!blocked&&(allowRoot||n.kind!=='root')&&(!kind||childKinds(n.kind).includes(kind))))
      options.push(`<option value="${escape(n.id)}">${escape('· '.repeat(Math.min(depth,6))+n.title)}</option>`);
    for(const c of kids(n.id))add(c,depth+1,blocked);
  }
  add(root(),0);
  for(const n of kids(INBOX))add(n,1);
  return options.join('');
}
function kindOptions(select,choices,current){
  select.replaceChildren(...choices.map(k=>new Option(kinds[k],k)));
  if(choices.includes(current))select.value=current;
  select.disabled=choices.length===1;
}
let quick=false;
let following=false;
function selectRelation(next){
  const task=byId($('#add-parent').value)?.kind==='task';
  const empty=$('#add-parent').value===INBOX;
  const source=byId($('#add-parent').value);
  const type=$('#add-kind');
  const choices=childKinds(source?.kind||'inbox');
  kindOptions(type,empty?[...choices,...childKinds('root')]:choices,type.value);
  $('#add-heading').textContent=empty?'Входящая':source.kind==='root'?'Новая сфера жизни':'Новая карточка';
  $('#add-form [type=submit]').textContent=empty?'Во входящие':'Добавить';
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
$('#add-kind').onchange=e=>{
  if(e.target.value==='sphere'&&quick){$('#add-parent').value=root().id;selectRelation(false);}
};
function openAdd(parentId=INBOX){
  quick=parentId===INBOX;
  const source=byId(parentId);
  const {closed,waiting}=restrictions(state.nodes,source);
  if(closed)return toast('Открой закрытую ветку, чтобы добавить карточку.',true);
  if(waiting&&source.kind!=='task')return toast('Сначала заверши предыдущий шаг.',true);
  $('#add-form').reset();
  const fromRoot=source?.kind==='root';
  $('#add-parent').innerHTML=fromRoot?'<option value="'+escape(parentId)+'">'+escape(source.title)+'</option>':
    optionTree(new Set(),parentId,null,quick,quick);
  $('#add-parent').disabled=fromRoot;
  $('#add-parent').value=parentId;
  $('#add-kind').value='task';
  selectRelation(false);
  $('#add-dialog').showModal();
  (source?.kind==='task'?$(waiting?'#following':'#inside'):$('#add-title')).focus();
}
$('#add-form').onsubmit=e=>{
  e.preventDefault();
  try {
    const source=byId($('#add-parent').value);
    const title=$('#add-title').value.trim();
    if(!title)throw Error('Добавь название.');
    if(state.nodes.length>=2000)throw Error('В карте уже 2 000 карточек. Сначала освободи место.');
    const parentId=following?source.parentId:$('#add-parent').value;
    const planDate=$('#add-date').value;
    if(planDate&&!validDate(planDate))throw Error('Проверь дату плана.');
    const n=createCard(state.nodes,crypto.randomUUID(),parentId,title,$('#add-kind').value,
      planDate,following?source.id:null,$('#add-mode').value==='strict');
    state.nodes.push(n);
    unfoldAncestors(n);
    $('#add-dialog').close();
    if(quick&&n.parentId===INBOX)focus=INBOX;
    else ensureVisible(n);
    query='';$('#search').value='';
    if(selected)selected=n.id;
    changed(n.parentId===INBOX?'Добавлено во входящие':following?'Добавлен следующий шаг':'Карточка добавлена');
    centerCard(n.id);
    if(selected)renderPanel();
  } catch(err){$('#add-error').textContent=err.message;$('#add-error').hidden=false;}
};
function centerCard(id){
  const p=positions.get(id);
  if(!p)return;
  scale=Math.max(scale,Math.min(1,(canvas.clientWidth-24)/p.w));
  pan={x:canvas.clientWidth/2-(p.x+p.w/2)*scale,y:canvas.clientHeight/2-(p.y+p.h/2)*scale};
  updateTransform();
}
function openPanel(id){
  const n=byId(id);if(!n)return;selected=id;savedFocus=document.activeElement;$('#shade').hidden=false;$('#inspector').hidden=false;document.body.classList.add('panel-open');renderPanel();render();$('#close-panel').focus({preventScroll:true});
}
function closePanel(){const old=selected;selected=null;$('#shade').hidden=true;$('#inspector').hidden=true;document.body.classList.remove('panel-open');render();const item=[...nodesEl.querySelectorAll('[data-id]')].find(el=>el.dataset.id===old);(item||savedFocus)?.focus({preventScroll:true});}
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
        const info=[where,x.status==='paused'?statusLabel(x.status):'',blocked?'После «'+blocked.title+'»':''].filter(Boolean).join(' · ');
        return `<button type="button" class="progress-entry ${finished?'complete':''}" data-task="${escape(x.id)}">
          <span class="tick" aria-hidden="true">${finished?'✓':''}</span>
          <span>${escape(x.title)}${info?`<small>${escape(info)}</small>`:''}</span>
          <time class="${!finished&&active(x)&&day&&day<today()?'late':''}">${day?day.split('-').reverse().join('.'):'Без даты'}</time></button>`;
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
function statusLabel(code='done') {
  return catalog.statuses.find(s=>s.vetki_code===code)?.label||code;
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
      ${n.kind==='project'&&focus!==n.id?'<button type="button" class="wide" id="project-only">Только этот проект</button>':''}
      <div class="panel-actions">
        ${canAdd?'<button class="primary" id="panel-add">＋ Добавить ветку</button>':''}
        ${cs.length?`<button id="panel-fold">${folded(n)?'Развернуть':'Свернуть'} (${cs.length})</button>`:''}
      </div>
      <form id="edit-form">
        <fieldset ${readOnly?'disabled':''}>
          <label>Название<input name="title" required maxlength="160" value="${escape(n.title)}"></label>
          ${!top?`<label>Откуда растёт<select name="parentId"></select></label>`:''}
          <div class="form-row">
            <label>Тип<select name="kind"></select></label>
            <label>Состояние<select name="status"></select></label>
          </div>
          <div class="form-row"><label>Дата плана<input name="planDate" type="date" value="${n.planDate}"></label>
            <label>Дата выполнения<input name="doneDate" type="date" max="${today()}" value="${n.doneDate}"></label></div>
          ${top?'':`<div id="sequence-fields">
            <label>Предыдущий шаг<select name="afterId"></select></label>
            <label id="edit-mode">Режим<select name="mode">${modes}</select></label>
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
    ensureVisible(dest);
    openPanel(dest.id);
    centerCard(dest.id);
  };
  if($('#project-only'))$('#project-only').onclick=()=>{closePanel();focusOn(n.id);};
  if(canAdd)$('#panel-add').onclick=()=>openAdd(n.id);
  if(cs.length)$('#panel-fold').onclick=e=>{
    toggleFold(n);changed();
    e.target.textContent=(folded(n)?'Развернуть':'Свернуть')+' ('+cs.length+')';
  };
  const form=$('#edit-form'),fields=form.elements;
  statusChoices(fields.status,n.kind,n.status);
  function syncStatus(){
    const done=fields.status.value==='done';
    fields.doneDate.disabled=!done;
    fields.doneDate.value=done?(n.doneDate||today()):'';
  }
  syncStatus();
  fields.status.onchange=syncStatus;
  const types=[n.kind];
  if(!top&&!closed&&n.kind!=='sphere'){
    for(const kind of childKinds('inbox')){
      if(kind!==n.kind&&cs.every(c=>childKinds(kind).includes(c.kind)))types.push(kind);
    }
  }
  kindOptions(fields.kind,types,n.kind);
  if(!top){
    const excluded=new Set(subtree(state.nodes,n.id));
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
    const refreshParents=()=>{
      const kind=fields.kind.value;
      const prev=fields.parentId.options.length?fields.parentId.value:n.parentId;
      fields.parentId.innerHTML=optionTree(excluded,kind===n.kind?n.parentId:null,kind);
      const candidates=[...fields.parentId.options].map(o=>o.value);
      if(candidates.includes(prev))fields.parentId.value=prev;
      else if(candidates.includes(n.parentId))fields.parentId.value=n.parentId;
      else if(kind!=='sphere')fields.parentId.selectedIndex=-1;
      fields.parentId.disabled=kind==='sphere';
      statusChoices(fields.status,kind,fields.status.value);
      syncStatus();
      refresh();
    };
    fields.kind.onchange=refreshParents;
    fields.parentId.onchange=refresh;
    fields.afterId.onchange=changeMode;
    refreshParents();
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
      if(fields.parentId.selectedIndex<0)return toast('Выбери, куда перенести карточку.',true);
      next.kind=fields.kind.value;
      next.parentId=fields.parentId.value;
      setSequence(next,fields.afterId.value,fields.mode.value==='strict');
    }
    const completing=next.status==='done'&&(n.status!=='done'||n.doneDate!==next.doneDate);
    if(completing&&n.events.length>=2000)return toast('В журнале уже 2 000 записей.',true);
    try{
      const unfinished=checkChange(state.nodes,n,next,state);
      if(unfinished&&!(await askClose(next.title,unfinished))){
        fields.status.value=n.status;syncStatus();return;
      }
    }catch(error){return toast(error.message,true);}
    if(n!==byId(selected))return;
    if(completing)next.events=[...n.events,{date:next.doneDate,text:statusLabel()+' — '+next.title}];
    const moved=n.parentId!==next.parentId;
    if(next.parentId===INBOX&&!n.received)next.received=today();
    if(next.parentId!==INBOX){delete next.received;delete n.received;}
    if(state.legacy&&(n.kind!==next.kind||moved&&n.kind!=='area'))
      state.legacy=state.legacy.filter(id=>id!==n.id);
    setSequence(n,next.afterId,next.strict);
    Object.assign(n,next);
    if(moved)ensureVisible(n);
    unfoldAncestors(n);
    changed('Карточка сохранена');
    if(moved)centerCard(n.id);
    renderPanel();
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
    const lostFocus=subtree(state.nodes,n.id).includes(focus);
    state.nodes=removeBranch(state.nodes,n.id);
    if(state.legacy)state.legacy=state.legacy.filter(id=>byId(id));
    closePanel();changed('Ветка удалена');
    if(lostFocus)fit();
  };
}
nodesEl.addEventListener('click',e=>{if(moved&&e.detail)return;const add=e.target.closest('[data-add]'),fold=e.target.closest('[data-fold]'),node=e.target.closest('[data-id]');if(add){openAdd(add.dataset.add);return;}if(fold){const n=byId(fold.dataset.fold);toggleFold(n);changed();return;}if(node)openPanel(node.dataset.id);});
nodesEl.addEventListener('keydown',e=>{if(e.target.matches('[data-id]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openPanel(e.target.dataset.id);}});
document.addEventListener('click',e=>{const f=e.target.closest('[data-focus]');if(f)focusOn(f.dataset.focus);const v=e.target.closest('[data-filter]');if(v){filter=v.dataset.filter;$$('[data-filter]').forEach(b=>b.classList.toggle('active',b===v));render();}});
$('#scope-select').onchange=e=>focusOn(e.target.value);
$('.brand').onclick=e=>{e.preventDefault();focusOn('all');};
$('#add-top').onclick=()=>openAdd();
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
$('#search').oninput=e=>searchMap(e.target.value);
$('#back-map').onclick=()=>focusOn('all');
$('#zoom-in').onclick=()=>zoom(1.2);$('#zoom-out').onclick=()=>zoom(1/1.2);$('#zoom-value').onclick=()=>zoom(1/scale);$('#fit').onclick=()=>fit(true);
const pointers=new Map();let gesture=null,moved=false;
canvas.addEventListener('pointerdown',e=>{if(e.target.closest('.node')&&e.pointerType!=='touch'){moved=false;return;}pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(!e.target.closest('.node'))canvas.setPointerCapture(e.pointerId);if(pointers.size===1){gesture={x:e.clientX,y:e.clientY,panX:pan.x,panY:pan.y};moved=false;}else if(pointers.size===2){moved=true;const a=[...pointers.values()];gesture={distance:Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y),scale,panX:pan.x,panY:pan.y,midX:(a[0].x+a[1].x)/2,midY:(a[0].y+a[1].y)/2};}canvas.classList.add('dragging');});
canvas.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId)||!gesture)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===1&&gesture.x!==undefined){if(!moved&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)<5)return;pan.x=gesture.panX+e.clientX-gesture.x;pan.y=gesture.panY+e.clientY-gesture.y;moved=true;updateTransform();}else if(pointers.size===2&&gesture.distance){const a=[...pointers.values()],rect=canvas.getBoundingClientRect(),distance=Math.hypot(a[1].x-a[0].x,a[1].y-a[0].y),s=Math.max(Math.min(gesture.scale,.02),Math.min(1.7,gesture.scale*distance/gesture.distance)),mx=(a[0].x+a[1].x)/2-rect.left,my=(a[0].y+a[1].y)/2-rect.top,ox=gesture.midX-rect.left,oy=gesture.midY-rect.top;pan.x=mx-(ox-gesture.panX)*(s/gesture.scale);pan.y=my-(oy-gesture.panY)*(s/gesture.scale);scale=s;updateTransform();}});
function endPointer(e){pointers.delete(e.pointerId);if(pointers.size===1){const a=[...pointers.values()][0];gesture={x:a.x,y:a.y,panX:pan.x,panY:pan.y};}else if(!pointers.size){gesture=null;canvas.classList.remove('dragging');}}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);
canvas.addEventListener('wheel',e=>{e.preventDefault();if(e.ctrlKey||e.metaKey){const r=canvas.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.008),e.clientX-r.left,e.clientY-r.top);}else{pan.x-=e.deltaX;pan.y-=e.deltaY;updateTransform();}},{passive:false});
canvas.addEventListener('keydown',e=>{if(e.target!==canvas)return;if(['ArrowDown','ArrowUp','ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();pan.x+=e.key==='ArrowLeft'?60:e.key==='ArrowRight'?-60:0;pan.y+=e.key==='ArrowUp'?60:e.key==='ArrowDown'?-60:0;updateTransform();}else if(e.key==='+'||e.key==='=')zoom(1.2);else if(e.key==='-')zoom(1/1.2);else if(e.key==='0')fit(true);});
function download(data=state, label='map'){const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='vetki-'+label+'-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Начато скачивание копии');}
$('#export').onclick=()=>{settings.close();download();};
$('#import').onclick=()=>{settings.close();$('#import-file').value='';$('#import-file').click();};
$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;const previous=state;if(file.size>5000000){toast('Файл слишком большой. Максимум — 5 МБ.',true);return;}let imported;try{imported=validateData(JSON.parse(await file.text()));}catch(err){toast(err.message||'Не удалось прочитать карту.',true);return;}if(previous!==state){toast('Карта обновилась. Повтори импорт.',true);return;}if(!confirm(account.connected?'Импорт заменит карту в облаке на всех устройствах. Сначала сохрани копию. Продолжить?':'Заменить текущую карту данными из файла? Для сохранения текущей карты сначала сделай экспорт.'))return;if(selected)closePanel();state=imported;demo=false;revealed.clear();showIncoming=false;if(!account.connected)corrupt=false;focus='all';query='';$('#search').value='';changed('Карта импортирована');fit();};
$('#today-label').textContent=new Date(today()+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',weekday:'short'});
restoreView();
const account=setupAccount({
  current:()=>state, localValid:()=>!corrupt, download, toast,
  canReplace:()=>!selected&&!document.querySelector('dialog[open]')&&!pointers.size,
  replace(next,reset){
    const lostFocus=focus!==INBOX&&focus!=='all'&&!next.nodes.some(n=>n.id===focus);
    if(reset&&owner!==account.owner){storeView();owner=account.owner;}
    state=next;demo=false;
    if(reset){
      focus='all';query='';filter='all';$('#search').value='';
      $$('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter==='all'));
    }
    if(reset)restoreView();
    else {
      if(query)for(const match of state.nodes.filter(isRelevant))unfoldAncestors(match,true);
      render();if(lostFocus)fit();
    }
  }
});
let previousWidth=canvas.clientWidth,previousHeight=canvas.clientHeight;
new ResizeObserver(()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight;
  pan.x+=(w-previousWidth)/2;pan.y+=(h-previousHeight)/2;
  previousWidth=w;previousHeight=h;
  updateTransform();
}).observe(canvas);
if(corrupt)toast('Сохранённая карта не прочитана. Загружен пример; исходные данные в браузере пока не изменены.',true);

// Restrict the worker to the published app directory, even on a shared Pages host.
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('./sw.js', {scope: './'})
    .catch(() => console.warn('Не удалось подключить страницу для запуска без сети.'));
}

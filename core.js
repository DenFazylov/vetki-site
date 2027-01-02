export const STORAGE_KEY = 'vetki-lab-v1';
export const FORMAT_VERSION = 1;

// Supabase validates version 1. schema tracks the in-document upgrade separately.
export const SCHEMA = 2;
export const INBOX = ''; // Not a node ID. Unassigned cards are outside the map tree.
export const DEFAULT_WARNING = 7;
export let catalog;
export function configureCatalog(data){
  if(!['types','relations','statuses','dependencies','allowed'].every(k=>data[k]?.length))throw Error('Справочники недоступны');
  catalog=data;
}
export const childKinds = kind => catalog.relations.filter(r=>r.scope===kind).map(r=>r.child_kind);
export const statuses = kind => catalog.statuses.filter(s=>kind==='root'||catalog.allowed.some(a=>a.kind===kind&&a.status===s.code));
export const active = n => catalog.statuses.some(s=>s.vetki_code===n.status&&s.active);
export const finished = n => n.status==='done'||n.status==='canceled';
export function createCard(nodes,id,parentId,title,kind,planDate='',afterId,strict=false) {
  const parent=nodes.find(x=>x.id===parentId);
  checkParent(nodes,parentId);
  if(!childKinds(parentId===INBOX?'inbox':parent.kind).includes(kind))
    throw Error('Этот тип карточки здесь недоступен.');
  const node=makeNode(id,parentId,title,kind,{planDate,status:'planned'});
  if(parentId===INBOX)node.received=today();
  if(afterId){
    const previous=nodes.find(n=>n.id===afterId);
    if(!previous||previous.kind!=='task'||kind!=='task'||previous.parentId!==parentId)
      throw Error('Следующей может быть только задача того же уровня.');
    setSequence(node,afterId,strict);
  }
  return node;
}

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s+'T12:00:00Z');
  return !Number.isNaN(+d) && d.toISOString().slice(0,10) === s;
}
export function daysBetween(a,b) { return Math.floor((Date.parse(b+'T12:00:00Z')-Date.parse(a+'T12:00:00Z'))/86400000); }
export function shiftDate(date, offset) {
  const d = new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+offset); return d.toISOString().slice(0,10);
}
export function children(nodes,id) { return nodes.filter(n=>n.parentId===id); }
export function subtree(nodes,id) {
  const result = [], pending = [id];
  while (pending.length) { const next = pending.pop(); result.push(next); pending.push(...children(nodes,next).map(n=>n.id)); }
  return result;
}
export function lastActivity(nodes,id) {
  const ids = new Set(subtree(nodes,id));
  const dates = nodes.filter(n=>ids.has(n.id)).flatMap(n=>[...n.events.map(e=>e.date),n.doneDate].filter(Boolean));
  return dates.sort().at(-1) || '';
}
export function attention(nodes,n,date=today()) {
  if (!active(n) || restrictions(nodes,n).waiting) return '';
  let parent = nodes.find(p=>p.id===n.parentId);
  while (parent) {
    if (!active(parent)) return '';
    parent=nodes.find(p=>p.id===parent.parentId);
  }
  return signal(n,date,lastActivity(nodes,n.id),children(nodes,n.id).length,nodes.some(x=>x.afterId===n.id));
}
function signal(n,date,last,hasChildren,hasFollowing) {
  if(!last && n.parentId===INBOX)last=n.received;
  if(last && daysBetween(last,date)>=n.warningDays)return 'stale';
  if(!hasChildren&&!n.planDate&&!hasFollowing)return 'empty';
  return '';
}
export function branchAlerts(nodes,id,date=today()) {
  const ids = subtree(nodes,id);
  return nodes.filter(n=>ids.includes(n.id) && attention(nodes,n,date) && !children(nodes,n.id).length).length;
}
export function makeNode(id,parentId,title,kind='task',more={}) {
  return {id,parentId,title,kind,status:'open',planDate:'',doneDate:'',notes:'',nextStep:'',warningDays:DEFAULT_WARNING,collapsed:false,events:[],...more};
}
export function createDemo(date=today()) {
  const ago=d=>shiftDate(date,-d), future=d=>shiftDate(date,d);
  return {version:FORMAT_VERSION,schema:SCHEMA,nodes:[
    makeNode('me',null,'Моя карта','root'),
    makeNode('learn','me','Учёба','sphere'),
    makeNode('work','me','Работа','sphere'),
    makeNode('family','me','Отношения','sphere'),
    makeNode('code','learn','Программирование','project',{collapsed:true,nextStep:'Продолжить практику с файлами',events:[{date:ago(5),text:'Прочитал текстовый файл в Python. Дальше — обработка строк.'}]}),
    makeNode('python','code','Язык Python','project',{events:[{date:ago(5),text:'Разобрал чтение файлов.'}],nextStep:'Сделать упражнение на обработку строк'}),
    makeNode('ideas','code','Поиск идей','task',{notes:'Найти небольшой проект для практики.'}),
    makeNode('sql','learn','SQL','project',{events:[{date:ago(62),text:'Разобрал INNER JOIN и LEFT JOIN. Остановился перед GROUP BY.'}],nextStep:'Разобрать GROUP BY на примере библиотеки'}),
    makeNode('model','learn','Моделирование','project',{collapsed:true,events:[{date:ago(12),text:'Сделал эскиз подставки.'}],nextStep:'Проверить размеры и посадку телефона'}),
    makeNode('model-test','model','Напечатать образец','task',{planDate:future(3)}),
    makeNode('reserves','work','Квартальный отчёт','project',{collapsed:true,events:[{date:ago(3),text:'Собрал исходные данные для расчёта.'}],nextStep:'Проверить исходные данные'}),
    makeNode('macro','work','Автоматизация отчёта','project',{events:[{date:ago(1),text:'Проверил текущую выгрузку. Нужно описать требования.'}]}),
    makeNode('spec','macro','Собрать ТЗ','task',{planDate:future(2),nextStep:'Записать правила расчёта итогов'}),
    makeNode('maps','work','Построение графиков','project',{status:'paused',notes:'Вернуться после подготовки исходных данных.',events:[{date:ago(30),text:'Определил набор исходных данных.'}]}),
    makeNode('son','family','Сын','project',{events:[{date:ago(4),text:'Провели вечер вместе.'}]}),
    makeNode('walk','son','Погулять с сыном','task',{planDate:future(1)}),
    makeNode('wife','family','Жена','project'),
    makeNode('parents','family','Родители','project',{events:[{date:ago(8),text:'Созвонились, обсудили планы.'}],nextStep:'Выбрать день для встречи'})
  ]};
}
export function validateData(input) {
  if (!input || input.version!==FORMAT_VERSION || !Array.isArray(input.nodes) || !input.nodes.length || input.nodes.length>2000) throw new Error('Нужен файл карты версии 1, от 1 до 2000 элементов.');
  const upgrading=input.schema===undefined;
  if(!upgrading&&input.schema!==SCHEMA)throw Error('Обнови приложение для этой карты.');
  const previous=new Set(Array.isArray(input.legacy)?input.legacy:[]);
  const legacy=[];
  const ids = new Set();
  const text=(v,max=4000)=>typeof v==='string' && v.length<=max;
  const nodes=input.nodes.map(n=>{
    if (!n || !text(n.id,100) || !n.id || ids.has(n.id)) throw new Error('Неверные или повторяющиеся идентификаторы.');
    ids.add(n.id);
    if (!text(n.title,160) || !n.title.trim() || (n.kind!=='root'&&!catalog.types.some(t=>t.code===n.kind)) || !statuses(n.kind).some(s=>s.vetki_code===n.status)) throw new Error('Проверьте названия, типы и состояния элементов.');
    if (n.parentId!==null && !text(n.parentId,100)) throw new Error('Неверная связь между ветками.');
    for (const key of ['planDate','doneDate']) if (n[key]!=='' && !validDate(n[key])) throw new Error('Неверный формат даты.');
    if (n.doneDate && n.doneDate>today()) throw new Error('Дата выполнения не может быть в будущем.');
    if (!text(n.notes) || !text(n.nextStep) || !Number.isInteger(n.warningDays) || n.warningDays<1 || n.warningDays>3650 || !Array.isArray(n.events) || n.events.length>2000) throw new Error('Некорректные данные в карточке.');
    const events=n.events.map(e=>{
      if (!e || !validDate(e.date) || e.date>today() || !text(e.text) || !e.text.trim()) throw new Error('Проверьте историю активности.');
      return {date:e.date,text:e.text};
    });
    if(n.afterId!==undefined && (!text(n.afterId,100)||!n.afterId||n.parentId===null)) throw Error('Некорректный предыдущий шаг.');
    if(n.strict!==undefined && (typeof n.strict!=='boolean'||!n.afterId)) throw Error('Проверь режим последовательности.');
    const node=makeNode(n.id,n.parentId,n.title.trim(),n.kind,{status:n.status,planDate:n.planDate,doneDate:n.doneDate,notes:n.notes,nextStep:n.nextStep,warningDays:n.warningDays,events,collapsed:!!n.collapsed});
    if(upgrading&&node.warningDays===14)node.warningDays=DEFAULT_WARNING;
    if(n.parentId===INBOX){
      if(!validDate(n.received))throw Error('Проверь дату поступления во входящие.');
      node.received=n.received;
    }
    return setSequence(node,n.afterId,n.strict);
  });
  const roots=nodes.filter(n=>n.parentId===null);
  if (roots.length!==1 || roots[0].kind!=='root') throw new Error('У карты должен быть один корневой элемент.');
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for (const n of nodes) {
    if (n!==roots[0] && n.kind==='root') throw new Error('Корневой элемент может быть только один.');
    const seen=new Set([n.id]); let p=n.parentId;
    while (p!==null && p!==INBOX) {
      if (!byId.has(p)) throw new Error('Родительская ветка не найдена.');
      if (seen.has(p)) throw new Error('В карте обнаружен круг связей.');
      seen.add(p); p=byId.get(p).parentId;
    }
  }
  for(const n of nodes) {
    if(n!==roots[0]){
      const parentKind=n.parentId===INBOX?'inbox':byId.get(n.parentId).kind;
      const compatible=childKinds(parentKind).includes(n.kind);
      // Preserve old placements until the owner moves or converts each card.
      if((upgrading||previous.has(n.id)) && n.kind!=='sphere' && (!compatible||n.kind==='area'))
        legacy.push(n.id);
      else if(!compatible) throw Error('Недопустимый тип вложенной карточки.');
    }
    if(n.afterId && byId.get(n.afterId)?.parentId!==n.parentId) throw Error('Предыдущий шаг не найден на этом уровне.');
  }
  ordered(nodes);
  return {version:FORMAT_VERSION,schema:SCHEMA,nodes,...(legacy.length?{legacy}:{})};
}

// Separate the order of work from containment. Each step may start several chains.
export const isGroup = n => n.kind==='project'||n.kind==='area'||n.kind==='sphere';
export function ordered(items) {
  const following = new Map(), result = [];
  for (const n of items) {
    if (!following.has(n.afterId)) following.set(n.afterId,[]);
    following.get(n.afterId).push(n);
  }
  const queue = [...(following.get(undefined)||[])].reverse();
  while (queue.length) {
    const current=queue.pop();
    result.push(current);
    const next=following.get(current.id)||[];
    for (let i=next.length-1;i>=0;i--) queue.push(next[i]);
  }
  if (result.length!==items.length) throw Error('Проверь порядок шагов. Нельзя создать цикл или связать разные уровни.');
  return result;
}

export function restrictions(nodes,n) {
  const index=new Map(nodes.map(x=>[x.id,x]));
  let closed=null, waiting=null;
  for(let p=n;p;p=index.get(p.parentId)) {
    if(isGroup(p)&&finished(p)) closed=p;
    if(p.strict && !finished(p)) {
      const prev=index.get(p.afterId);
      if(prev && !finished(prev)) waiting=prev;
    }
  }
  return {closed,waiting};
}
export function checkParent(nodes,parentId) {
  if(parentId===INBOX)return;
  const parent=nodes.find(x=>x.id===parentId);
  if(!parent) throw Error('Родительская ветка не найдена.');
  const {closed,waiting}=restrictions(nodes,parent);
  if(closed) throw Error('Сначала открой ветку «'+closed.title+'».');
  if(waiting) throw Error('Сначала заверши «'+waiting.title+'».');
}
export function predecessors(nodes,n,parentId) {
  const siblings=nodes.filter(x=>x.parentId===parentId);
  const illegal=new Set([n.id]);
  for(const x of ordered(siblings)) if(illegal.has(x.afterId)) illegal.add(x.id);
  return siblings.filter(x=>!illegal.has(x.id));
}
export function setSequence(node,afterId,strict) {
  delete node.afterId;
  delete node.strict;
  if(afterId) Object.assign(node,{afterId,strict:!!strict});
  return node;
}
export function progress(nodes,id) {
  const ids=new Set(subtree(nodes,id));
  const result={planned:[],done:[],other:[]};
  for (const n of nodes) {
    if(!ids.has(n.id)||n.kind!=='task'||n.id===id||n.status==='canceled') continue;
    if(n.status==='done') result.done.push(n);
    else if(active(n)&&n.planDate) result.planned.push(n);
    else result.other.push(n);
  }
  result.planned.sort((a,b)=>a.planDate.localeCompare(b.planDate));
  result.done.sort((a,b)=>b.doneDate.localeCompare(a.doneDate));
  return result;
}
export function checkChange(nodes,original,next,data={}) {
  const retyped=original.kind!==next.kind;
  if(retyped && (original.kind==='root'||original.kind==='sphere'||next.kind==='sphere'))
    throw Error('Изменить тип этой карточки нельзя.');
  if(retyped && children(nodes,original.id).some(c=>!childKinds(next.kind).includes(c.kind)))
    throw Error('Сначала перенеси несовместимые вложенные карточки.');
  const moved=original.parentId!==next.parentId;
  if(moved||retyped){
    const parent=nodes.find(x=>x.id===next.parentId);
    if(!childKinds(next.parentId===INBOX?'inbox':parent?.kind).includes(next.kind))
      throw Error('Выбери подходящую родительскую ветку.');
    const {closed}=restrictions(nodes,original);
    if(closed && closed!==original)
      throw Error('Сначала открой закрытую ветку.');
  }
  if(moved) {
    if(subtree(nodes,original.id).includes(next.parentId)) throw Error('Нельзя перенести ветку внутрь себя.');
    checkParent(nodes,next.parentId);
    if(nodes.some(x=>x.afterId===original.id)) throw Error('Сначала отвяжи следующие шаги в их карточках.');
  }
  if(next.afterId&&!predecessors(nodes,original,next.parentId).some(x=>x.id===next.afterId))
    throw Error('Предыдущий шаг должен находиться на том же уровне. Проверь порядок.');
  if(next.status==='done'&&original.status!=='done') {
    const {waiting}=restrictions(nodes,{...next,status:'open'});
    if(waiting) throw Error('Сначала заверши «'+waiting.title+'».');
  }
  if(isGroup(next)&&finished(next)&&(!isGroup(original)||!finished(original))) {
    const {planned,other}=progress(nodes,next.id);
    return planned.length+other.length;
  }
  return 0;
}
export function removeBranch(nodes,id) {
  const ids=new Set(subtree(nodes,id));
  const remaining=nodes.filter(x=>!ids.has(x.id));
  for (const n of remaining) if(ids.has(n.afterId)) setSequence(n,null);
  return remaining;
}

// Build once per render, including hidden descendants. Sequence links never
// contribute to a project's history unless both cards are actually inside it.
export function summarize(nodes,date=today()) {
  const index=new Map(), successors=new Set();
  for(const node of nodes) {
    if(node.afterId)successors.add(node.afterId);
    let last=node.doneDate;
    for(const event of node.events)if(event.date>last)last=event.date;
    index.set(node.id,{node,last,children:[],size:1,alerts:0,
      planned:active(node)&&!!node.planDate,closed:null,waiting:null});
  }
  for(const {node} of index.values()) {
    if(node.parentId!==null&&node.parentId!==INBOX)index.get(node.parentId).children.push(node);
  }
  const incoming=ordered(children(nodes,INBOX));
  const queue=[nodes.find(n=>n.parentId===null),...incoming];
  for(const n of queue) {
    const row=index.get(n.id),parent=index.get(n.parentId),before=index.get(n.afterId);
    row.closed=parent?.closed||(isGroup(n)&&finished(n)?n:null);
    row.waiting=parent?.waiting||(n.strict&&!finished(n)&&before&&!finished(before.node)?before.node:null);
    row.silent=!!parent?.silent||!active(n)||!!row.waiting;
    row.children=ordered(row.children);
    queue.push(...row.children);
  }
  for(const n of queue.reverse()) {
    const row=index.get(n.id),parent=index.get(n.parentId);
    row.attention=row.silent?'':signal(n,date,row.last,row.children.length,successors.has(n.id));
    if(row.attention&&!row.children.length)row.alerts++;
    if(parent){
      parent.size+=row.size;
      parent.alerts+=row.alerts;
      parent.planned ||= row.planned;
      if(row.last>parent.last)parent.last=row.last;
    }
  }
  index.set(INBOX,{children:incoming,alerts:incoming.reduce((sum,n)=>sum+index.get(n.id).alerts,0)});
  return index;
}

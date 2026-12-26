export const STORAGE_KEY = 'vetki-lab-v1';
export const FORMAT_VERSION = 1;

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
  if (n.status !== 'open') return '';
  let parent = nodes.find(p=>p.id===n.parentId);
  while (parent) {
    if (parent.status!=='open') return '';
    parent=nodes.find(p=>p.id===parent.parentId);
  }
  const last = lastActivity(nodes,n.id);
  if (last && daysBetween(last,date)>=n.warningDays) return 'stale';
  if (!children(nodes,n.id).length && !n.planDate && !n.nextStep) return 'empty';
  return '';
}
export function branchAlerts(nodes,id,date=today()) {
  const ids = subtree(nodes,id);
  return nodes.filter(n=>ids.includes(n.id) && attention(nodes,n,date) && !children(nodes,n.id).length).length;
}
export function makeNode(id,parentId,title,kind='task',more={}) {
  return {id,parentId,title,kind,status:'open',planDate:'',doneDate:'',notes:'',nextStep:'',warningDays:14,collapsed:false,events:[],...more};
}
export function createDemo(date=today()) {
  const ago=d=>shiftDate(date,-d), future=d=>shiftDate(date,d);
  return {version:FORMAT_VERSION,nodes:[
    makeNode('me',null,'Моя карта','root'),
    makeNode('learn','me','Учёба','area'),
    makeNode('work','me','Работа','area'),
    makeNode('family','me','Отношения','area'),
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
  const ids = new Set();
  const text=(v,max=4000)=>typeof v==='string' && v.length<=max;
  const nodes=input.nodes.map(n=>{
    if (!n || !text(n.id,100) || !n.id || ids.has(n.id)) throw new Error('Неверные или повторяющиеся идентификаторы.');
    ids.add(n.id);
    if (!text(n.title,160) || !n.title.trim() || !['root','area','project','task'].includes(n.kind) || !['open','done','paused'].includes(n.status)) throw new Error('Проверьте названия, типы и состояния элементов.');
    if (n.parentId!==null && !text(n.parentId,100)) throw new Error('Неверная связь между ветками.');
    for (const key of ['planDate','doneDate']) if (n[key]!=='' && !validDate(n[key])) throw new Error('Неверный формат даты.');
    if (n.doneDate && n.doneDate>today()) throw new Error('Дата выполнения не может быть в будущем.');
    if (!text(n.notes) || !text(n.nextStep) || !Number.isInteger(n.warningDays) || n.warningDays<1 || n.warningDays>3650 || !Array.isArray(n.events) || n.events.length>2000) throw new Error('Некорректные данные в карточке.');
    const events=n.events.map(e=>{
      if (!e || !validDate(e.date) || e.date>today() || !text(e.text) || !e.text.trim()) throw new Error('Проверьте историю активности.');
      return {date:e.date,text:e.text};
    });
    return makeNode(n.id,n.parentId,n.title.trim(),n.kind,{status:n.status,planDate:n.planDate,doneDate:n.doneDate,notes:n.notes,nextStep:n.nextStep,warningDays:n.warningDays,events,collapsed:!!n.collapsed});
  });
  const roots=nodes.filter(n=>n.parentId===null);
  if (roots.length!==1 || roots[0].kind!=='root') throw new Error('У карты должен быть один корневой элемент.');
  const byId=new Map(nodes.map(n=>[n.id,n]));
  for (const n of nodes) {
    if (n!==roots[0] && n.kind==='root') throw new Error('Корневой элемент может быть только один.');
    const seen=new Set([n.id]); let p=n.parentId;
    while (p!==null) {
      if (!byId.has(p)) throw new Error('Родительская ветка не найдена.');
      if (seen.has(p)) throw new Error('В карте обнаружен круг связей.');
      seen.add(p); p=byId.get(p).parentId;
    }
  }
  return {version:FORMAT_VERSION,nodes};
}

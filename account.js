import {client, login, logout, session, SESSION, LoginRequired} from './cloud.js?v=b9362cdcb12b';
import {MapSync, normalize, pendingFor} from './sync.js?v=b9362cdcb12b';
import {makeNode, validateData, FORMAT_VERSION, SCHEMA} from './core.js?v=b9362cdcb12b';

const $ = id => document.getElementById(id);
const labels = {
  local: ['Войти','Только в браузере','local'],
  loading: ['Подключение','Подключение к облаку…','wait'],
  choice: ['Выбрать карту','Выбери первую карту','wait'],
  queued: ['Сохранение…','Изменения ожидают отправки','wait'],
  saved: ['Сохранено','Карта в облаке','ok'],
  retry: ['Повторить','Нет связи с облаком','error'],
  invalid: ['Не сохранено','Ошибка синхронизации','error'],
  expired: ['Войти снова','Нужно войти снова','error'],
  conflict: ['Две версии','Нужно выбрать версию','error'],
  failed: ['Нет связи','Облако недоступно','error']
};
function describe(document) {
  return 'Карточек без корня — ' + (document.nodes.length-1) + '.';
}

export function setupAccount({current,replace,canReplace,download,toast,localValid}) {
  const panel = $('cloud');
  let auth = session(), sync = null, status = 'local', timer, working = false;
  function showError(text='') {
    $('cloud-error').textContent = text;
    $('cloud-error').hidden = !text;
  }
  function showPanel() {
    showError();
    const isLogin = status==='local' || status==='expired';
    const conflict = status==='conflict';
    const mustChoose = !!auth && !sync;
    const descriptions = {
      local:'Используй почту и пароль от «По ходу.». Без входа эта карта хранится только в браузере.',
      expired:'Сеанс истёк. Войди снова, чтобы возобновить синхронизацию.',
      loading:'Проверяем, есть ли карта в этом аккаунте.',
      choice:'В облаке пока нет карты. Можно перенести текущую вместе со всеми ветками и историей или начать с пустой. Местная копия останется в браузере. '+describe(current()),
      saved:'Изменения сохраняются в облаке. Войди с этой же почтой на другом устройстве, чтобы открыть карту.',
      queued:'Отправляем изменения. Дождись отметки «Сохранено» перед сменой устройства.',
      retry:sync?.draft?'Нет подтверждения от сервера. Повторим отправку, когда появится связь.':'Не удалось проверить обновления. Попробуем ещё раз автоматически.',
      invalid:'Не удалось синхронизировать карту. Скачай копию, проверь размер и содержимое карты и повтори попытку.',
      conflict:'Карта менялась на двух устройствах. Выбери, какую оставить. Перед заменой приложение предложит скачать другую версию.',
      failed:'Не удалось открыть карту. Проверь подключение и повтори попытку. Локальная карта не изменена.'
    };
    $('cloud-title').textContent = isLogin?'Вход в «Ветки»':status==='choice'?'Первая карта':conflict?'Две версии карты':'Синхронизация';
    $('identity').hidden = !auth;
    $('identity').textContent = auth?.email || '';
    let note=descriptions[status];
    if (conflict) note += ' В облаке — ' + (sync.conflict.document.nodes.length-1) + ', здесь — ' + (current().nodes.length-1) + '.';
    if (status==='saved' && sync.updated) note+=' Последнее сохранение — '+new Date(sync.updated).toLocaleString('ru-RU')+'.';
    if (status==='choice' && !localValid()) note='Не удалось прочитать старую карту. Её данные останутся в браузере. Можно начать с пустой карты в облаке.';
    if (sync?.draft) note += sync.volatile?' Браузер не сохранил черновик. Не закрывай страницу без экспорта.':' Черновик сохранён на этом устройстве.';
    $('cloud-note').textContent=note;
    $('cloud-login').hidden=!isLogin;
    $('email').readOnly=!!auth;
    if (auth) $('email').value=auth.email;
    $('cloud-choice').hidden=status!=='choice';
    $('use-local').disabled=!localValid();
    $('cloud-conflict').hidden=!conflict;
    $('cloud-close').hidden=mustChoose || working;
    $('cloud-retry').hidden=!(status==='failed'||(sync&&!conflict&&!isLogin));
    $('cloud-export').hidden=!sync;
    $('sign-out').hidden=!auth||status==='loading';
    if (!panel.open) panel.showModal();
  }
  function update(next) {
    const changed = status!==next;
    status=next;
    const [label,detail,tone]=labels[next];
    $('account-label').textContent=label;
    $('account').dataset.tone=tone;
    $('settings-open').dataset.tone=tone;
    $('settings-open').title='Настройки · '+label;
    $('settings-open').setAttribute('aria-label','Настройки · '+label);
    $('account').title=detail;
    $('save-status').textContent=detail;
    if (changed && panel.open && !working) showPanel();
    if (changed && next==='conflict') toast('Карта изменилась на другом устройстве. Открой настройки и нажми «Две версии».',true);
    if (sync?.volatile) toast('Черновик не сохранился. Сделай экспорт карты.',true);
  }
  function createSync() {
    return new MapSync({uid:auth.uid,api:client(auth.uid),storage:localStorage,notify:update,
      canReplace,replace});
  }
  async function check() {
    if (!sync || status==='expired' || sync.stopped) return;
    if (session()?.uid!==auth.uid) { location.reload(); return; }
    await sync.cycle();
  }
  async function connect() {
    update('loading');
    showPanel();
    try {
      const row = await client(auth.uid).read();
      const remote = row && normalize(row);
      const [draft,...more] = pendingFor(localStorage,auth.uid);
      if (!remote && !draft) { update('choice');showPanel();return; }
      sync=createSync();
      panel.close();
      if (draft) {
        sync.restore(draft);
        toast(more.length?'Есть другие черновики. После сохранения обнови страницу для следующего.':'Восстановлен черновик с этого устройства.');
        await check();
      } else {
        sync.adopt(remote,true);
        toast('Открыта карта из облака.');
      }
    } catch (e) {
      update(e instanceof LoginRequired || e.status===401 ? 'expired' : 'failed');
      showPanel();
    }
  }
  function firstMap(data) {
    if (sync || !auth || status!=='choice') return;
    try {
      const clean=validateData(data);
      sync=createSync();
      panel.close();
      replace(clean,true);
      sync.edit(clean);
      check();
    } catch { showError('Не удалось перенести карту. Проверь данные и сохрани копию.'); }
  }
  $('use-local').onclick=()=>firstMap(current());
  $('use-empty').onclick=()=>firstMap({version:FORMAT_VERSION,schema:SCHEMA,nodes:[makeNode('me',null,'Моя карта','root')]});
  $('account').onclick=()=>{ $('settings').close(); showPanel(); };
  $('cloud-close').onclick=()=>panel.close();
  panel.oncancel=e=>{if(working || (auth&&!sync))e.preventDefault();};
  panel.onclose=()=>{ $('password').value=''; };
  $('cloud-login').onsubmit=async e=>{
    e.preventDefault();
    if (working) return;
    working=true;
    const button=$('cloud-login').querySelector('button');
    button.disabled=true;
    button.textContent='Входим…';
    $('cloud-close').hidden=true;
    $('sign-out').hidden=true;
    showError();
    try {
      const user=await login($('email').value,$('password').value);
      if (auth && user.uid!==auth.uid) {location.reload();return;}
      auth=user;
      $('password').value='';
      if (sync) {
        panel.close();
        update(sync.draft?'queued':'retry');
        await check();
      } else await connect();
    } catch (err) {
      showError(err.status===429?'Слишком много попыток. Попробуй позже.':
        [400,401,403].includes(err.status)?'Проверь почту и пароль от «По ходу.».':
        'Не удалось войти. Проверь интернет и доступ к хранилищу браузера.');
    } finally {
      working=false;
      button.disabled=false;
      button.textContent='Войти';
      $('cloud-close').hidden=!!auth&&!sync;
      $('sign-out').hidden=!auth;
    }
  };
  $('cloud-export').onclick=()=>download();
  $('cloud-retry').onclick=async()=>{
    if (!sync) return connect();
    panel.close();
    await check();
    if (status==='saved') toast('Карта синхронизирована.');
  };
  $('resolve-cloud').onclick=()=>{
    if (!sync?.conflict || !confirm('Скачать местную копию и открыть карту из облака?')) return;
    download(current(),'local');
    panel.close();
    sync.chooseRemote();
    check();
  };
  $('resolve-local').onclick=()=>{
    if (!sync?.conflict || !confirm('Скачать облачную копию и заменить её версией с этого устройства?')) return;
    download(sync.conflict.document,'cloud');
    panel.close();
    sync.chooseLocal();
    check();
  };
  $('sign-out').onclick=async()=>{
    if (working) return;
    if (sync?.volatile && !confirm('Черновик не сохранился. Если ты не скачал копию, изменения будут потеряны. Всё равно выйти?')) return;
    if (!sync?.volatile && sync?.draft && !confirm('На этом устройстве остался черновик. Он отправится при следующем входе в этот аккаунт. Выйти?')) return;
    working=true;
    clearTimeout(timer);
    if (sync) sync.stopped=true;
    try { await logout(); } catch { /* Browser session has already been removed. */ }
    location.reload();
  };
  window.addEventListener('storage',e=>{
    if ((e.key===SESSION || e.key===null) && session()?.uid!==auth?.uid && !working) location.reload();
  });
  const poll=async()=>{
    if (!sync || document.hidden || working || sync.busy || status==='expired') return;
    await check();
  };
  window.addEventListener('online',poll);
  window.addEventListener('focus',poll);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
  window.addEventListener('beforeunload',e=>{
    if(sync?.volatile){e.preventDefault();e.returnValue=true;}
  });
  setInterval(poll,30000);
  if (auth) connect();
  return {
    get owner(){return sync?.uid||'local';},
    get connected(){return !!sync;},
    save(data){
      const expired=status==='expired';
      sync.edit(data);
      if(expired){update('expired');return;}
      clearTimeout(timer);
      timer=setTimeout(check,350);
    }
  };
}

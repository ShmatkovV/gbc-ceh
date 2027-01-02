(function(){
'use strict';
const C=window.GBC, bridge=window.GBCBridge||null, previewBridge=window.GBCPreview||null;
const $=q=>document.querySelector(q), $$=q=>Array.from(document.querySelectorAll(q));
const h=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const clone=x=>JSON.parse(JSON.stringify(x));
const safeSum=a=>(a||[]).reduce((s,x)=>s+Math.max(0,Number(x.amount)||0),0);
const fmt=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n||0)+' ₽';
const dateLabel=d=>d?d.slice(0,10).split('-').reverse().join('.'):'—';
const number=o=>o.number?'№ '+String(o.number).padStart(4,'0'):'Черновик';
const estNumber=o=>o.number?'№ П-'+String(o.number).padStart(3,'0'):'Без номера';
const ico={
orders:'<path d="M7 3h10v3h3v15H4V6h3z"/><path d="M9 10h6m-6 4h6m-6 4h4"/>',
price:'<path d="M3 3h9l9 9-9 9-9-9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
finance:'<path d="M3 20h18M5 16v-6m7 6V4m7 12V8"/>',
settings:'<circle cx="12" cy="12" r="3"/><path d="M3 10v4l3 .5 1.5 2.5L6 20l3 2 2-2h2l2 2 3-2-1.5-3 1.5-2.5L21 14v-4l-3-.5L16.5 7 18 4l-3-2-2 2h-2L9 2 6 4l1.5 3L6 9.5z"/>'
};
const state={mode:bridge?'loading':'local',account:null,page:'orders',data:{orders:[],estimates:[],clients:[],priceItems:[],expenses:[]},meta:{},drafts:{},sending:new Set(),filter:'all',search:'',priceSearch:'',clientSearch:'',clientId:null,messengerIcons:{},editor:null,reportFrom:C.localDay().slice(0,7)+'-01',reportTo:C.localDay(),reportPreset:'month',reportBasis:'completed',financeView:'analysis',operationFilter:'all',operationScope:'all',printId:null,estimateId:null,converting:new Set(),errors:{},localWarning:''};
const KEY='gbc.ceh.preview.v1', BACKUP_SCHEMA=2;
let toastTimer;
function notify(s){const el=$('#toast');el.textContent=s;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,5500);}
function parseStorage(k, fallback){try{const v=localStorage.getItem(k);return v===null?fallback:JSON.parse(v);}catch{return fallback;}}
function putStorage(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true;}catch{state.localWarning='Не удалось сохранить данные на устройстве. Проверьте свободное место.';notify(state.localWarning);return false;}}
function openLocal(){state.mode='local';state.account=null;let data=parseStorage(KEY,null);if(!data||data.schemaVersion!==C.SCHEMA){data={schemaVersion:C.SCHEMA,counter:0,estimateCounter:0,orders:[],estimates:[],clients:[],priceItems:C.defaultPrices(),expenses:[]};putStorage(KEY,data);}
 state.data={orders:data.orders||[],estimates:data.estimates||[],clients:data.clients||[],priceItems:data.priceItems||[],expenses:data.expenses||[]};state.counter=Math.max(data.counter||0,...state.data.orders.map(o=>o.number||0));state.estimateCounter=Math.max(data.estimateCounter||0,...state.data.estimates.map(o=>o.number||0));state.drafts=parseStorage(KEY+'.drafts',{});render();}
function localSave(){return putStorage(KEY,{schemaVersion:C.SCHEMA,counter:state.counter,estimateCounter:state.estimateCounter,orders:state.data.orders,estimates:state.data.estimates,clients:state.data.clients,priceItems:state.data.priceItems,expenses:state.data.expenses});}
function draftKey(){return state.mode==='cloud'&&state.account? 'gbc.ceh.drafts.v1.'+state.account.uid:KEY+'.drafts';}
function persistDrafts(){return putStorage(draftKey(),state.drafts);}
function idKey(col,id){return col+'/'+id;}
function getItem(col,id){return (state.data[col]||[]).find(x=>x.id===id);}
function syncLabel(){
 if(state.mode==='loading')return ['Загрузка',''];
 if(state.mode==='local')return ['Локальная версия','warn'];
 if(!state.account)return ['Не выполнен вход','warn'];
 if(Object.keys(state.errors).length)return ['Ошибка связи','bad'];
 if(Object.values(state.meta).some(x=>x.pending)||Object.values(state.drafts).some(x=>x.status==='pending'))return ['Синхронизация','warn'];
 if(Object.keys(state.meta).length<5||Object.values(state.meta).some(x=>x.fromCache))return ['Кэш / офлайн','warn'];
 return ['Синхронизировано','good'];
}
function renderHeader(){const [label,kind]=syncLabel();$('#header').innerHTML='<div class="header-inner"><div class="brand"><div class="brand-symbol">ГБЦ</div><div><div class="brand-name">ГБЦ ЦЕХ</div><div class="brand-sub">Ремонт моторных деталей</div></div></div><div class="sync"><i class="dot '+kind+'"></i>'+h(label)+'</div></div>';}
function renderNav(){
 if(state.mode==='loading'||(state.mode==='cloud'&&!state.account)){$('#nav').innerHTML='';return;}
 const nav=[['orders','Заказы'],['price','Прайс'],['finance','Финансы'],['settings','Настройки']];
 const active=['orderView','orderEdit','print','estimates','estimateEdit','estimatePrint','clients','clientView','clientEdit'].includes(state.page)?'orders':state.page==='priceEdit'?'price':['expenseEdit','financeReport'].includes(state.page)?'finance':state.page;
 $('#nav').innerHTML='<div class="nav-inner">'+nav.map(([key,label])=>'<button data-act="nav" data-page="'+key+'" class="'+(active===key?'active':'')+'"'+(active===key?' aria-current="page"':'')+'><svg class="navico" viewBox="0 0 24 24" aria-hidden="true">'+ico[key]+'</svg>'+label+'</button>').join('')+'</div>';
}
function render(){
 renderHeader();renderNav();
 if(state.mode==='loading'){ $('#main').innerHTML='<div class="login"><div class="brand-symbol">ГБЦ</div><h2>Загрузка приложения…</h2></div>';return; }
 if(state.mode==='cloud'&&!state.account){$('#main').innerHTML='<div class="login"><div class="brand-symbol">ГБЦ</div><h1>Вход в ГБЦ ЦЕХ</h1><p>Один аккаунт Google — единая база заказов на телефоне и компьютере.</p><button class="btn primary" data-act="login">Войти через Google</button><p class="small">Без передачи пароля приложению.</p></div>';return;}
 if(state.page==='orderEdit'&&state.editor&&!state.editor.quickPending)applyWorkStatus(state.editor.value);
 const pages={orders:renderOrders,price:renderPrices,finance:renderFinance,financeReport:renderFinanceReport,settings:renderSettings,orderView:renderOrderView,orderEdit:renderOrderEditor,priceEdit:renderPriceEditor,expenseEdit:renderExpenseEditor,print:renderPrint,estimates:renderEstimates,estimateEdit:renderEstimateEditor,estimatePrint:renderEstimatePrint,clients:renderClients,clientView:renderClientView,clientEdit:renderClientEditor};
 $('#main').innerHTML=(pages[state.page]||renderOrders)();
 if(state.page==='orderEdit')refreshTotals();else if(state.page==='estimateEdit')refreshEstimateTotals();
}
function go(p){if(state.editor&&state.editor.changed&&!confirm('Покинуть форму без сохранения изменений?'))return;state.page=p;state.editor=null;state.shareChoice=null;state.issuePayment=null;state.financeReport=null;render();window.scrollTo(0,0);}
function statusPill(s){const k=s==='Готов'||s==='Выдан'?'good':s==='В работе'||s==='Дефектовка'?'work':s==='Отменён'?'cancel':s.startsWith('Ожидает')?'warn':'';return '<span class="pill '+k+'">'+h(s)+'</span>';}
function empty(icon,title,desc,action='',label=''){return '<div class="empty"><span class="empty-icon" aria-hidden="true">'+icon+'</span><h2>'+h(title)+'</h2><p>'+h(desc)+'</p>'+(action?'<button class="btn primary" data-act="'+action+'">'+h(label)+'</button>':'')+'</div>'}
function field(name,label,value,opt={}){const type=opt.type||'text',full=opt.full?' full':'',placeholder=opt.placeholder?' placeholder="'+h(opt.placeholder)+'"':'',extra=opt.extra||'';
 return '<label class="field'+full+'"><span>'+h(label)+'</span>'+(type==='textarea'?'<textarea name="'+name+'"'+placeholder+' '+extra+'>'+h(value)+'</textarea>':type==='select'?'<select name="'+name+'">'+opt.options.map(x=>'<option value="'+h(x)+'"'+(x===value?' selected':'')+'>'+h(x)+'</option>').join('')+'</select>':'<input name="'+name+'" type="'+type+'" value="'+h(value)+'"'+placeholder+' '+extra+'>')+'</label>';
}
function heading(t,sub,btn=''){return '<div class="section-head"><div class="text"><h1>'+h(t)+'</h1>'+(sub?'<p class="muted">'+h(sub)+'</p>':'')+'</div>'+btn+'</div>';}
function banner(t,k=''){return '<div class="banner '+k+'">'+h(t)+'</div>';}
function cloudNotice(){return state.mode==='local'?banner('Локальная проверочная версия. Данные хранятся только в этом браузере/на этом устройстве, не в Google. Не вводите реальные персональные данные до подключения облака.'):state.localWarning?banner(state.localWarning,'bad'):'';}
function metric(v,l){return '<div class="metric"><strong class="money">'+h(v)+'</strong><span>'+h(l)+'</span></div>';}
function draftCards(col){const d=Object.values(state.drafts).filter(x=>x.collection===col);if(!d.length)return '';return '<div class="draft-title">Черновики и неподтверждённые записи</div>'+d.map(x=>'<div class="draft-card"><div class="row between"><div class="grow"><b>'+h((col==='orders'||col==='estimates')?(x.value.client||'Новый заказ'):(x.value.name||'Запись'))+'</b><p class="muted">'+h(x.status==='pending'?'Ожидает подтверждения':x.status==='conflict'?'Конфликт версий — нужна проверка':'Не отправлен · '+(x.message||'Можно повторить'))+'</p></div><button class="btn secondary smallbtn" data-act="open-draft" data-key="'+h(idKey(col,x.value.id))+'">Открыть</button></div></div>').join('');}
function renderOrders(){
 const all=state.data.orders.slice().sort((a,b)=>(b.number||0)-(a.number||0)||String(b.createdAt).localeCompare(String(a.createdAt)));
 const open=all.filter(o=>!['Выдан','Отменён','Готов'].includes(o.status)).length,ready=all.filter(o=>o.status==='Готов').length,debts=all.filter(o=>o.status!=='Отменён').reduce((s,o)=>s+Math.max(0,C.balance(o)),0);
 let list=all.filter(o=>state.filter==='all'||(state.filter==='active'&&!['Выдан','Отменён','Готов'].includes(o.status))||(state.filter==='ready'&&o.status==='Готов')||(state.filter==='closed'&&['Выдан','Отменён'].includes(o.status)));
 const q=state.search.toLowerCase();if(q)list=list.filter(o=>[o.client,o.car,o.engine,o.vin,o.phone,number(o),o.detail].some(s=>String(s||'').toLowerCase().includes(q)));
 return heading('Заказы','Журнал приёмки и ремонта','<button class="btn primary" data-act="new-order">＋ Новый</button>')+orderTabs(false)+cloudNotice()+
 '<div class="metrics">'+metric(open,'В работе')+metric(ready,'Готово')+metric(fmt(debts),'К получению')+'</div>'+
 '<input class="search" id="order-search" placeholder="Клиент, автомобиль, номер, VIN" value="'+h(state.search)+'" autocomplete="off">'+
 '<div class="filterbar">'+[['all','Все'],['active','В работе'],['ready','Готовые'],['closed','Закрытые']].map(([key,l])=>'<button class="chip '+(state.filter===key?'active':'')+'" data-act="filter" data-filter="'+key+'">'+l+'</button>').join('')+'</div>'+
 '<section id="order-list">'+(list.length?list.map(o=>'<button class="order-card" data-act="open-order" data-id="'+h(o.id)+'"><div class="status-line"><span class="muted">'+h(number(o))+' · '+dateLabel(o.acceptedDate)+'</span>'+statusPill(o.status)+'</div><div class="order-title">'+h((o.car||o.engine||o.detail)+(o.car&&o.engine?' · '+o.engine:''))+'</div><div class="muted">'+h(o.client)+' · '+h(o.detail)+'</div><div class="statline"><span class="muted">'+(C.balance(o)>0?'К получению '+fmt(C.balance(o)):C.balance(o)<0?'Переплата '+fmt(-C.balance(o)):'Оплачено '+fmt(C.payments(o)))+'</span><b class="money">'+fmt(C.orderTotal(o))+'</b></div></button>').join(''):empty('▤',all.length?'Нет подходящих заказов':'Заказов пока нет',all.length?'Попробуйте другой фильтр или поиск':'Создайте первый заказ цеха.',all.length?'':'new-order','Создать заказ'))+'</section>'+draftCards('orders');
}
function openOrder(id,draft=null,edit=false){
 state.shareChoice=null;state.issuePayment=null;const existing=id?getItem('orders',id):null;
 if(id&&!existing&&!draft){notify('Заказ не найден');return;}
 const value=C.materializeChecklist(draft?clone(draft.value):existing?clone(existing):C.blankOrder());
 state.editor={collection:'orders',value,base:existing?clone(existing):null,changed:!!draft,draft,conflict:!!draft&&!!existing&&(draft.value.revision!==existing.revision+1||draft.status==='conflict')};
 state.page=existing&&!draft&&!edit?'orderView':'orderEdit';render();window.scrollTo(0,0);
}
function workMark(l,i,o,disabled=false){
 if(C.lineKind(l)!=='work')return '';
 const done=C.workIsDone(l,o),locked=disabled||['Выдан','Отменён'].includes(o.status);
 const label=done?'Выполнено: ':'Не выполнено: ';
 return '<button type="button" class="work-toggle '+(done?'done':'todo')+'" id="work-toggle-'+i+'" data-act="toggle-work" data-i="'+i+'" aria-pressed="'+done+'" aria-label="'+h(label+l.name)+'" title="'+h(label+l.name)+'"'+(locked?' disabled':'')+'><span class="work-symbol" aria-hidden="true">'+(done?'✓':'')+'</span></button>';
}
function workProgressText(o){
 const p=C.workProgress(o);
 if(!p.total&&!p.unknown)return '';
 return '<span class="work-count">'+p.done+' / '+p.total+' выполнено</span>'+(p.unknown?'<span class="muted small">Уточните тип старых позиций: '+p.unknown+'</span>':'');
}
function applyWorkStatus(o){
 const revised=C.reconcileWorkStatus(o);
 if(revised!==o){o.status=revised.status;o.completedDate=revised.completedDate;}
 return o;
}
function refreshWorkProgressUI(o){
 const p=$('#order-work-progress');if(p)p.innerHTML=workProgressText(o);
 const pill=$('#order-status-pill');if(pill)pill.innerHTML=statusPill(o.status);
 const status=recordField('status');if(status)status.value=o.status;
 const completed=recordField('completedDate');if(completed)completed.value=o.completedDate||'';
 for(let i=0;i<o.lines.length;i++){
   const btn=$('#work-toggle-'+i);if(!btn)continue;
   const l=o.lines[i],done=C.workIsDone(l,o);
   btn.className='work-toggle '+(done?'done':'todo');
   btn.innerHTML='<span class="work-symbol" aria-hidden="true">'+(done?'✓':'')+'</span>';
   btn.setAttribute?.('aria-pressed',String(done));
   const label=(done?'Выполнено: ':'Не выполнено: ')+l.name;
   btn.setAttribute?.('aria-label',label);btn.setAttribute?.('title',label);
 }
}
function toggleWorkInEditor(i){
 const ed=state.editor;if(!['orderView','orderEdit'].includes(state.page)||!ed||ed.quickPending||ed.conflict)return;
 const key=idKey('orders',ed.value.id);
 if(state.sending.has(key)||state.drafts[key]?.status==='pending'){notify('Дождитесь сохранения предыдущей отметки');return;}
 const hadChanges=ed.changed||!!ed.draft;
 collectOrder();
 try{
   ed.value=C.toggleWork(ed.value,i);ed.changed=true;
   // For an already saved, otherwise unedited order, a tap is a complete save action.
   // If other form edits exist, leave everything together for the explicit Save button.
   const quick=!!ed.base&&!hadChanges&&(state.page==='orderView'||state.mode==='local'||(state.meta.orders&&!state.meta.orders.pending&&!state.meta.orders.fromCache));
   render();
   if(quick)saveEditor('orders',true);
   else notify('Отметка обновлена. Нажмите «Сохранить заказ».');
 }catch(e){notify(e.message);}
}
function renderQuickPending(ed){
 const o=ed.value;
 return '<button class="nav-back" data-act="nav" data-page="orders">Заказы</button>'+heading('Заказ '+number(o),'Сохранение отметки')+
 banner('Ожидаем подтверждение облака. Можно вернуться в журнал, отметка сохранена как черновик.')+
 '<section class="card"><div class="card-title">Работы '+statusPill(o.status)+'</div><div class="work-progress">'+workProgressText(o)+'</div>'+
 (o.lines||[]).map((l,i)=>C.lineKind(l)==='work'?'<div class="line-item row">'+workMark(l,i,o,true)+'<b class="grow">'+h(l.name)+'</b></div>':'').join('')+'</section>';
}
function finishQuickIfConfirmed(){
 const ed=state.editor,p=ed?.quickPending;if(!p)return false;
 const o=getItem('orders',ed.value.id),meta=state.meta.orders;
 if(!o||!meta||meta.pending||meta.fromCache||state.sending.has(p.key)||o.revision<p.revision)return false;
 if(o.revision===p.revision&&o.updatedAt!==p.updatedAt){
   // The server accepted a different change at this revision.
   const d=state.drafts[p.key];if(d){d.status='conflict';persistDrafts();openOrder(o.id,d);}else openOrder(o.id);
   notify('Заказ изменён на другом устройстве');
   return true;
 }
 if(o.revision>p.revision)notify('Заказ обновлён с другого устройства');
 state.editor={collection:'orders',value:C.materializeChecklist(clone(o)),base:clone(o),changed:false,draft:null,conflict:false};
 state.page='orderView';render();return true;
}


function moneyValue(v){return v===null?'Не рассчитано':fmt(v);}
function compactRow(label,value,cls=''){return '<div class="sumrow '+cls+'"><span>'+h(label)+'</span><b class="money">'+h(value)+'</b></div>';}
function managerPhone(){return C.dialNumber(parseStorage('gbc.ceh.manager.phone',''));}
function shareControls(kind,id){
 return '<div class="compact-actions"><button type="button" class="btn secondary" data-act="share-menu" data-kind="'+kind+'" data-id="'+h(id)+'">Поделиться</button><button type="button" class="btn light" data-act="document-pdf" data-kind="'+kind+'" data-id="'+h(id)+'" data-target="save">PDF</button></div>'+(state.shareChoice?.kind===kind&&state.shareChoice?.id===id?'<div class="share-choices"><button class="btn light smallbtn" data-act="document-pdf" data-kind="'+kind+'" data-id="'+h(id)+'" data-target="max">MAX</button><button class="btn light smallbtn" data-act="document-pdf" data-kind="'+kind+'" data-id="'+h(id)+'" data-target="telegram">Telegram</button><button class="btn light smallbtn" data-act="document-pdf" data-kind="'+kind+'" data-id="'+h(id)+'" data-target="share">Другие</button></div>':'');
}
function renderOrderView(){
 const ed=state.editor;if(!ed)return empty('!','Заказ не найден','Вернитесь в журнал.');
 const o=ed.value;if(ed.quickPending)return renderQuickPending(ed);
 const m=C.orderMoney(o),p=C.workProgress(o),partRows=(o.lines||[]).filter(l=>C.lineKind(l)==='part'),unknown=(o.lines||[]).filter(l=>C.lineKind(l)==='unknown');
 const phones=C.phoneList(o.phone);
 const locked=state.sending.has(idKey('orders',o.id))||!!state.drafts[idKey('orders',o.id)];
 const closed=['Выдан','Отменён'].includes(o.status);
 const checklist=(o.lines||[]).map((l,i)=>C.lineKind(l)==='work'?'<div class="compact-work-row">'+workMark(l,i,o,locked)+'<span class="grow">'+h(l.name)+' <small>· '+h(l.quantity)+' шт.</small>'+'</span><b class="money">'+fmt(l.quantity*l.price)+'</b></div>':'').join('');
 const rows=partRows.map(l=>'<div class="compact-part"><div class="row between"><b>'+h(l.name)+' · '+h(l.quantity)+' шт.'+'</b><b class="money">'+fmt(l.quantity*l.price)+'</b></div><div class="muted small">Закупка: '+(C.hasPurchase(l)?fmt(l.quantity*l.purchasePrice):'не указана')+' · Маржа: '+(C.hasPurchase(l)?fmt(l.quantity*(l.price-l.purchasePrice)):'—')+'</div></div>').join('');
 return '<button class="nav-back" data-act="nav" data-page="orders">Заказы</button>'+
 '<div class="section-head"><div class="text"><h1>'+h('Заказ '+number(o))+'</h1><p class="muted">'+dateLabel(o.acceptedDate)+' · '+statusPill(o.status)+'</p></div><button class="btn secondary smallbtn" data-act="edit-order" data-id="'+h(o.id)+'"'+(locked?' disabled':'')+'>Изменить</button></div>'+
 (locked?banner('Заказ ожидает синхронизации. Откройте черновик в журнале.','bad'):'')+
 '<div class="vstack compact-order"><section class="card compact-card"><div class="row between"><div class="grow"><h2>'+h(o.client)+'</h2><p class="muted">'+h([o.car,o.engine,o.detail].filter(Boolean).join(' · '))+'</p></div>'+(o.clientId?'<button class="btn light smallbtn" data-act="client-view" data-id="'+h(o.clientId)+'">Карточка клиента</button>':'')+'</div>'+
 phones.map(phone=>'<div class="compact-phone"><b>'+h(phone)+'</b>'+dialButton(phone)+'</div>').join('')+
 (o.issuedDate?'<p class="muted small">Выдан: '+dateLabel(o.issuedDate)+'</p>':'')+(o.vin?'<p class="muted small">VIN: '+h(o.vin)+'</p>':'')+(o.dueDate?'<p class="muted small">Срок: '+dateLabel(o.dueDate)+'</p>':'')+
 (o.notes?'<details><summary>Примечания</summary><p class="preserve-notes">'+h(o.notes)+'</p></details>':'')+
 shareControls('orders',o.id)+'</section>'+
 '<section class="card compact-card"><div class="card-title">Работы <span>'+workProgressText(o)+'</span></div>'+
 (p.total?'<progress class="check-progress" value="'+p.done+'" max="'+p.total+'"></progress>':'')+
 (checklist||'<p class="muted small">Работы ещё не добавлены</p>')+
 (unknown.length?banner('Уточните тип старых позиций через «Изменить».','bad'):'')+
 (!closed?'<button class="btn light smallbtn" data-act="edit-order" data-id="'+h(o.id)+'"'+(locked?' disabled':'')+'>＋ Работа</button>':'')+'</section>'+
 '<section class="card compact-card"><div class="card-title">Запчасти <button class="btn light smallbtn" data-act="quick-add-part" data-id="'+h(o.id)+'"'+(locked?' disabled':'')+'>＋ Добавить</button></div>'+
 (rows||'<p class="muted small">Запчастей нет</p>')+'</section>'+
 '<section class="card compact-card"><div class="card-title">Расчёт</div>'+
 compactRow('Работы',fmt(m.works))+compactRow('Продажа запчастей',fmt(m.parts))+compactRow('Себестоимость запчастей',m.missingPurchase?'Не указана':fmt(m.partCost))+compactRow('Маржа на запчастях',moneyValue(m.partMargin))+
 (m.otherCosts?compactRow('Прямые расходы',fmt(m.otherCosts)):'')+
 '<div class="total-box"><span>Клиенту · всего</span><strong class="money">'+fmt(m.total)+'</strong></div>'+
 compactRow('Оплачено',fmt(C.payments(o)))+compactRow(C.balance(o)<0?'Переплата':'К получению',fmt(Math.abs(C.balance(o))))+
 '</section>'+
 (o.status==='Готов'?'<button class="btn primary block" data-act="issue-order"'+(locked?' disabled':'')+'>Выдать заказ</button>':'')+
 '</div>'+renderIssuePayment(o);
}
function issueFeedback(o,raw){
 try{
   const amount=C.integer(raw,'Оплата клиента'),left=C.balance(o)-amount;
   return {ok:true,text:left>0?'Остаток долга: '+fmt(left):left<0?'Переплата: '+fmt(-left):'Оплата полностью закрыта'};
 }catch(e){return {ok:false,text:'Укажите сумму оплаты в рублях, включая 0.'};}
}
function renderIssuePayment(o){
 const draft=state.issuePayment;
 if(!draft||draft.id!==o.id||o.status!=='Готов')return '';
 const feedback=issueFeedback(o,draft.amount);
 return '<div class="payment-overlay"><section class="payment-dialog" role="dialog" aria-modal="true" aria-labelledby="issue-dialog-title">'+
 '<div class="row between"><h2 id="issue-dialog-title">Выдача заказа</h2><button class="iconbtn" data-act="cancel-issue" aria-label="Закрыть">×</button></div>'+
 '<div class="muted small">'+h(o.client)+' · '+h(number(o))+'</div>'+
 compactRow('Стоимость заказа',fmt(C.orderTotal(o)))+compactRow('Уже оплачено',fmt(C.payments(o)))+
 '<div class="payment-balance"><span>К получению</span><strong class="money">'+fmt(Math.max(0,C.balance(o)))+'</strong></div>'+
 '<label class="field"><span>Получено от клиента, ₽</span><input id="issue-amount" type="number" inputmode="numeric" min="0" max="1000000000" step="1" value="'+h(draft.amount)+'" autocomplete="off"></label>'+
 '<p class="muted small" id="issue-remaining" role="status">'+h(feedback.text)+'</p>'+
 '<div class="toolbar"><button class="btn light grow" data-act="cancel-issue">Отмена</button><button id="issue-confirm" class="btn primary grow" data-act="confirm-issue"'+(feedback.ok?'':' disabled')+'>Выдать и сохранить</button></div></section></div>';
}
function startIssuePayment(){
 const ed=state.editor;if(state.page!=='orderView'||!ed||ed.value.status!=='Готов'||ed.quickPending||ed.changed||ed.conflict)return;
 const key=idKey('orders',ed.value.id),actual=getItem('orders',ed.value.id);
 if(state.sending.has(key)||state.drafts[key]||!actual||actual.revision!==ed.base?.revision){notify('Сначала дождитесь сохранения актуального заказа.');return;}
 state.issuePayment={id:ed.value.id,revision:actual.revision,amount:String(Math.max(0,C.balance(ed.value)))};
 render();
}
function cancelIssuePayment(){state.issuePayment=null;render();}
function updateIssuePayment(raw){
 if(!state.issuePayment||!state.editor)return;
 state.issuePayment.amount=String(raw);
 const feedback=issueFeedback(state.editor.value,raw),label=$('#issue-remaining'),confirmButton=$('#issue-confirm');
 if(label)label.textContent=feedback.text;if(confirmButton)confirmButton.disabled=!feedback.ok;
}
function confirmIssuePayment(){
 const ed=state.editor,draft=state.issuePayment;
 if(!draft||state.page!=='orderView'||!ed||ed.quickPending||ed.conflict||ed.changed||ed.value.id!==draft.id)return;
 const key=idKey('orders',draft.id),actual=getItem('orders',draft.id);
 if(!actual||actual.revision!==draft.revision||actual.status!=='Готов'||state.sending.has(key)||state.drafts[key]){
   state.issuePayment=null;openOrder(draft.id);notify('Заказ изменился. Проверьте сумму и повторите выдачу.');return;
 }
 try{
   const before=clone(ed.value),issued=C.issueOrder(ed.value,draft.amount);
   state.issuePayment=null;ed.value=issued;ed.changed=true;
   const ok=saveEditor('orders',true,true);
   if(!ok&&state.editor===ed&&!ed.conflict&&!state.drafts[key]){
     ed.value=before;ed.changed=false;state.issuePayment=draft;render();
   }
 }catch(e){notify(e.message);}
}
function quickPart(){
 const ed=state.editor;if(!ed||state.page!=='orderView'||ed.quickPending||state.drafts[idKey('orders',ed.value.id)])return;
 state.page='orderEdit';addPartInline();render();$('#part-list')?.scrollIntoView?.({block:'start'});
}
function addPartInline(){addInlineLine('part');}
function addInlineLine(kind='work'){
 const ed=state.editor;if(!ed)return;
 const item={id:C.uid(),kind:kind==='part'?'part':'work',serviceId:null,name:'',unit:'шт.',quantity:1,price:0};
 if(item.kind==='part'){item.purchasePrice=null;item.purchasePaidDate='';}else item.workDone=false;
 ed.value.lines.push(item);ed.changed=true;
}
function inputLine(l,i){
 const kind=C.lineKind(l),part=kind==='part',unknown=kind==='unknown',estimate=state.page==='estimateEdit';
 const qty=(Number(l.quantity)||0),price=(Number(l.price)||0);
 const input=(key,label,value,extra='')=>'<label class="field"><span>'+label+'</span><input type="number" step="1" min="0" inputmode="numeric" data-line="'+i+'" data-field="'+key+'" value="'+h(value??'')+'" '+extra+'></label>';
 return '<div class="line-item"><div class="row between">'+(!estimate?workMark(l,i,state.editor.value):'')+'<div class="grow"><b>'+h(l.name||(part?'Новая запчасть':'Своя работа'))+'</b><div class="muted">шт.'+(unknown?' · Не выбран тип':'')+'</div></div><button class="iconbtn" data-act="remove-line" data-i="'+i+'" aria-label="Убрать позицию">×</button></div>'+
 (unknown?'<div class="toolbar"><button class="btn light smallbtn" data-act="classify-line" data-i="'+i+'" data-kind="work">Это работа</button><button class="btn light smallbtn" data-act="classify-line" data-i="'+i+'" data-kind="part">Это запчасть</button></div>':'')+
 ((part||!l.serviceId)?'<label class="field"><span>'+ (part?'Название запчасти':'Название работы')+'</span><input id="line-name-'+i+'" data-line="'+i+'" data-field="name" value="'+h(l.name)+'" placeholder="'+(part?'Например, направляющая втулка':'Введите название работы')+'"></label>':'')+
 (part?'<div class="part-inputs">'+input('quantity','Кол-во, шт.',l.quantity,'max="10000"')+input('purchasePrice','Входная, ₽/шт.',l.purchasePrice,'placeholder="Не указана"')+input('price','Продажная, ₽/шт.',l.price)+'</div><div class="part-summary"><span>Себестоимость <b id="line-cost-'+i+'">'+(C.hasPurchase(l)?fmt(qty*Number(l.purchasePrice)):'—')+'</b></span><span>Маржа <b id="line-margin-'+i+'">'+(C.hasPurchase(l)?fmt(qty*(price-Number(l.purchasePrice))):'—')+'</b></span><span>Клиенту <b class="money" id="line-total-'+i+'">'+fmt(qty*price)+'</b></span></div>':
 '<div class="line-inputs">'+input('quantity','Кол-во, шт.',l.quantity,'max="10000"')+input('price','Цена, ₽',l.price)+'<b class="money" id="line-total-'+i+'">'+fmt(qty*price)+'</b></div>')+'</div>';
}
function moneyEntry(p,i,k){
 const attr=' data-moneykind="'+k+'" data-i="'+i+'" data-field="';
 const category=C.expenseCategory(p.category,C.DIRECT_COST_CATEGORIES);
 return '<div class="line-item"><div class="row between"><label class="field grow"><span>Дата</span><input type="date"'+attr+'date" value="'+h(p.date)+'"></label><button class="iconbtn" data-act="remove-money" data-kind="'+k+'" data-i="'+i+'" aria-label="Убрать запись">×</button></div><div class="formgrid" style="margin-top:8px"><label class="field"><span>Сумма, ₽</span><input type="number" step="1" min="0" inputmode="numeric"'+attr+'amount" value="'+h(p.amount)+'"></label>'+
 (k==='costs'?'<label class="field"><span>Статья расхода</span><select'+attr+'category">'+C.DIRECT_COST_CATEGORIES.map(c=>'<option value="'+h(c)+'"'+(category===c?' selected':'')+'>'+h(c)+'</option>').join('')+'</select></label>':'')+
 '<label class="field'+(k==='costs'?' full':'')+'"><span>Назначение</span><input'+attr+'note" value="'+h(p.note)+'"></label></div></div>';
}
function renderOrderEditor(){
 const ed=state.editor,o=ed.value;if(ed.quickPending)return renderQuickPending(ed);
 const prices=state.data.priceItems.filter(p=>p.active).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 const lines=k=>o.lines.map((l,i)=>({l,i})).filter(({l})=>(C.lineKind(l)==='part'?'part':'work')===k).map(({l,i})=>inputLine(l,i)).join('');
 return '<button class="nav-back" data-act="'+(ed.base?'cancel-order-edit':'nav')+'" data-page="orders">'+(ed.base?'Карточка заказа':'Заказы')+'</button>'+heading(o.number?'Заказ '+number(o):'Новый заказ',ed.draft?'Черновик — проверь перед отправкой':o.number?'Карточка заказа':'Приёмка детали')+
 (ed.conflict?banner('Облачная запись изменилась. Этот черновик не будет сохранён поверх другой версии без вашего решения.','bad')+'<div class="toolbar" style="margin-bottom:13px"><button class="btn secondary" data-act="reload-current">Открыть облачную версию</button><button class="btn danger" data-act="rebase">Сверил данные — использовать черновик</button></div>':'')+
 '<div class="vstack">'+clientPicker(o)+'<section class="card"><div class="card-title">Приёмка <span id="order-status-pill">'+statusPill(o.status)+'</span></div><div class="formgrid" id="order-form">'+
 field('client','Клиент / автосервис *',o.client,{full:true})+field('phone','Телефон',o.phone,{full:true,type:'tel'})+'<div class="field full" id="record-messengers">'+recordContactContent(o)+'</div>'+
 field('car','Автомобиль',o.car,{full:true})+field('engine','Код / модель двигателя',o.engine)+field('detail','Деталь *',o.detail,{placeholder:'ГБЦ, блок, коллектор'})+
 field('vin','VIN (необязательно)',o.vin,{full:true,extra:'maxlength="24" autocapitalize="characters"'})+'<div class="field full" id="record-vin-hint">'+vinHint(o)+'</div>'+field('acceptedDate','Принят',o.acceptedDate,{type:'date'})+field('dueDate','Срок выдачи',o.dueDate,{type:'date'})+
 field('status','Статус',o.status,{type:'select',options:C.STATUSES.filter(x=>x!=='Выдан'||o.status==='Выдан'&&(ed.base?.status==='Выдан'||ed.draft?.value?.status==='Выдан')),full:true})+field('completedDate','Дата выполнения (если пусто при первом завершении — сегодня)',o.completedDate||'',{type:'date',full:true})+field('notes','Комплектность / жалобы',o.notes,{type:'textarea',full:true})+'</div></section>'+
 '<section class="card"><div class="card-title">Работы <span id="order-work-progress" class="work-progress">'+workProgressText(o)+'</span></div><div id="order-lines">'+(lines('work')?lines('work'):'<p class="muted">Услуги пока не добавлены.</p>')+'</div>'+
 '<div class="divider"></div><label class="field"><span>Услуга из прайса</span><select id="service-select"><option value="">Выбрать услугу…</option>'+prices.map(p=>'<option value="'+h(p.id)+'">'+h(p.name)+' · '+fmt(p.price)+' / шт.</option>').join('')+'</select></label><div class="toolbar" style="margin-top:10px"><button class="btn secondary grow" data-act="add-service">Добавить из прайса</button><button class="btn light" data-act="add-custom" data-kind="work">Своя работа</button></div>'+
 '</section><section class="card" id="part-list"><div class="card-title">Запчасти и материалы</div>'+(lines('part')||'<p class="muted">Запчасти пока не добавлены.</p>')+'<button class="btn secondary block" data-act="add-custom" data-kind="part">＋ Добавить запчасть</button><p class="muted small">Закупка учитывается в себестоимости автоматически. Не дублируйте её в прямых расходах. Закупочная цена в клиентский PDF не включается.</p></section>'+
 '<section class="card"><div class="card-title">Расчёт заказа</div><div class="vstack finance-rows"><div class="sumrow"><span>Работы</span><b id="order-works">0 ₽</b></div><div class="sumrow"><span>Продажа запчастей</span><b id="order-parts">0 ₽</b></div><div class="sumrow"><span>Себестоимость запчастей</span><b id="order-purchase">0 ₽</b></div><div class="sumrow"><span>Маржа на запчастях</span><b id="order-margin">0 ₽</b></div></div><div class="total-box"><span>Стоимость заказа для клиента</span><strong class="money" id="order-total">0 ₽</strong></div></section>'+
 '<section class="card"><div class="card-title">Оплаты / аванс <b class="money" id="paid-total">'+fmt(safeSum(o.payments))+'</b></div>'+(o.payments||[]).map((p,i)=>moneyEntry(p,i,'payments')).join('')+'<button class="btn secondary block" data-act="add-money" data-kind="payments" style="margin-top:10px">＋ Добавить оплату</button><div class="divider"></div><div class="sumrow"><span id="balance-label">К получению</span><b class="money" id="balance-total">'+fmt(Math.abs(o.lines.reduce((a,l)=>a+(Number(l.price)||0)*(Number(l.quantity)||0),0)-safeSum(o.payments)))+'</b></div></section>'+
 '<section class="card"><div class="card-title">Прочие прямые расходы (без учтённой закупки) <b class="money" id="cost-total">'+fmt(safeSum(o.costs))+'</b></div>'+(o.costs||[]).map((p,i)=>moneyEntry(p,i,'costs')).join('')+'<button class="btn secondary block" data-act="add-money" data-kind="costs" style="margin-top:10px">＋ Добавить расход</button></section>'+
 '<div class="action-row">'+(o.number?'<button class="btn secondary grow" data-act="print-order">Акт / PDF</button>':'')+'<button class="btn primary grow" data-act="save-order"'+(ed.conflict?' disabled':'')+'>Сохранить заказ</button></div>'+
 '<p class="muted small">Цены сохраняются в заказе отдельно от прайса. При одновременном редактировании облачная база проверяет версию.</p></div>';
}
function collectOrder(){
 if(state.page!=='orderEdit'||!state.editor||state.editor.quickPending)return;
 const o=state.editor.value;
 $$('#order-form [name]').forEach(x=>{o[x.name]=x.value;});
 $$('[data-line]').forEach(x=>{const l=o.lines[Number(x.dataset.line)];if(l){
   if(x.dataset.field==='quantity'&&C.lineKind(l)==='work'&&Number(l.quantity)!==Number(x.value)&&C.workIsDone(l,o))l.workDone=false;
   l[x.dataset.field]=x.value;
 }});
 $$('[data-moneykind]').forEach(x=>{const arr=o[x.dataset.moneykind];const p=arr&&arr[Number(x.dataset.i)];if(p)p[x.dataset.field]=x.value;});
}
function draftLineTotals(o){
 const n=v=>Math.max(0,Number(v)||0);let works=0,parts=0,purchases=0,unknown=0,missing=0;
 o.lines.forEach((l,i)=>{
   const q=n(l.quantity),sale=q*n(l.price),kind=C.lineKind(l);
   if(kind==='part'){
     parts+=sale;const known=C.hasPurchase(l),purchase=q*n(l.purchasePrice);
     if(known)purchases+=purchase;else missing++;
     for(const [id,value] of [['line-cost-',purchase],['line-margin-',sale-purchase]]){const el=$('#'+id+i);if(el)el.textContent=known?fmt(value):'—';}
   }else if(kind==='work')works+=sale;
   else unknown+=1;
   const el=$('#line-total-'+i);if(el)el.textContent=fmt(sale);
 });
 return {works,parts,purchases,unknown,missing};
}
function refreshTotals(){
 if(state.page!=='orderEdit'||state.editor.quickPending)return;collectOrder();const o=applyWorkStatus(state.editor.value);
 const n=v=>Math.max(0,Number(v)||0),sum=o.lines.reduce((a,l)=>a+n(l.price)*n(l.quantity),0),paid=(o.payments||[]).reduce((a,p)=>a+n(p.amount),0),cost=(o.costs||[]).reduce((a,p)=>a+n(p.amount),0);
 const t=draftLineTotals(o);refreshWorkProgressUI(o);
 $('#order-works').textContent=fmt(t.works);$('#order-parts').textContent=fmt(t.parts);
 $('#order-purchase').textContent=t.missing?'Не указана':fmt(t.purchases);
 $('#order-margin').textContent=t.missing||t.unknown?'—':fmt(t.parts-t.purchases);
 $('#order-total').textContent=fmt(sum);$('#paid-total').textContent=fmt(paid);$('#cost-total').textContent=fmt(cost);$('#balance-total').textContent=fmt(Math.abs(sum-paid));$('#balance-label').textContent=sum>=paid?'К получению':'Переплата';
}
function customDialog(kind='work'){
 collectOrder();addInlineLine(kind);render();$('#line-name-'+(state.editor.value.lines.length-1))?.focus?.();
}
function renderPrices(){
 const q=state.priceSearch.toLowerCase(),items=state.data.priceItems.filter(p=>!q||[p.name,p.category,p.unit].some(s=>String(s).toLowerCase().includes(q))).sort((a,b)=>a.category.localeCompare(b.category,'ru')||a.name.localeCompare(b.name,'ru'));
 const groups=Object.create(null);items.forEach(p=>(groups[p.category]??=[]).push(p));
 const emptyText=state.mode==='cloud'&&(!state.meta.priceItems||state.meta.priceItems.fromCache)?'Ожидаем данные прайса из облака.':'Начните со стартового прайса или добавьте услуги вручную.';
 return heading('Прайс','Редактирование услуг и тарифов','<button class="btn primary" data-act="new-price">＋ Услуга</button>')+
 '<p class="muted" style="margin-bottom:13px">Новые цены применяются только к новым позициям. Уже сохранённые сметы не меняются.</p><input class="search" id="price-search" value="'+h(state.priceSearch)+'" placeholder="Найти услугу или раздел">'+
 (items.length?Object.entries(groups).map(([cat,values])=>'<div class="category-head">'+h(cat)+'</div><div class="card flush">'+values.map(p=>'<div class="price-row"><div class="grow"><div class="name">'+h(p.name)+'</div><span class="muted">'+h(p.unit)+' '+(!p.active?' · отключена':'')+'</span></div><b class="money">'+fmt(p.price)+'</b><button class="btn secondary smallbtn" data-act="open-price" data-id="'+h(p.id)+'">Изм.</button></div>').join('')+'</div>').join(''):'<div style="margin-top:16px">'+empty('₽','Прайс пуст',emptyText,(!state.data.priceItems.length&&(state.mode==='local'||(state.meta.priceItems&&!state.meta.priceItems.fromCache)))?'load-defaults':'','Загрузить наши тарифы')+'</div>')+draftCards('priceItems');
}
function openPrice(id,draft=null){
 const p=id?getItem('priceItems',id):null;
 if(id&&!p&&!draft)return;
 state.editor={collection:'priceItems',value:draft?clone(draft.value):p?clone(p):{...C.fresh(),name:'',category:'Прочее',unit:'шт.',price:0,active:true},base:p?clone(p):null,changed:!!draft,draft,conflict:!!draft&&!!p&&(draft.value.revision!==p.revision+1||draft.status==='conflict')};
 state.page='priceEdit';render();window.scrollTo(0,0);
}
function priceCategoryField(p){
 const current=String(p.category||'Прочее').trim()||'Прочее';
 const options=[...new Set([...C.CATALOG.map(row=>row[4]),'Прочее',...state.data.priceItems.map(row=>String(row.category||'').trim()).filter(Boolean),current])].sort((a,b)=>a.localeCompare(b,'ru'));
 return '<label class="field full"><span>Категория услуги</span><select name="category" id="price-category">'+options.map(c=>'<option value="'+h(c)+'"'+(c===current?' selected':'')+'>'+h(c)+'</option>').join('')+'<option value="">＋ Новая категория…</option></select></label>'+
 '<label class="field full" id="price-custom-category" hidden><span>Название новой категории</span><input name="categoryCustom" id="price-category-custom" maxlength="200" value="" placeholder="Введите название"></label>';
}
function renderPriceEditor(){
 const ed=state.editor,p=ed.value;
 return '<button class="nav-back" data-act="nav" data-page="price">Прайс</button>'+heading(ed.base?'Изменить услугу':'Новая услуга','Цена за единицу измерения')+
 (ed.conflict?banner('Эту услугу уже изменили на другом телефоне. Сверьте версии.','bad')+'<div class="toolbar" style="margin-bottom:13px"><button class="btn secondary" data-act="reload-current">Облачная версия</button><button class="btn danger" data-act="rebase">Использовать черновик</button></div>':'')+
 '<div class="card"><div id="price-form" class="formgrid">'+field('name','Название *',p.name,{full:true})+priceCategoryField(p)+field('unit','Единица',p.unit)+field('price','Цена, ₽',p.price,{type:'number',extra:'min="0" step="1" inputmode="numeric"'})+'<label class="checkline field full" style="flex-direction:row"><input type="checkbox" name="active"'+(p.active?' checked':'')+'> Доступна для новых заказов</label></div><div class="divider"></div><button class="btn primary block" data-act="save-price"'+(ed.conflict?' disabled':'')+'>Сохранить услугу</button></div><p class="muted" style="margin-top:12px">Чтобы убрать услугу из списка, отключите её. Старые заказы останутся без изменений.</p>';
}
function collectPrice(){
 if(state.page!=='priceEdit')return;
 const value=state.editor.value;
 $$('#price-form [name]').forEach(x=>{if(x.name!=='category'&&x.name!=='categoryCustom')value[x.name]=x.type==='checkbox'?x.checked:x.value;});
 value.category=$('#price-category')?.value||$('#price-category-custom')?.value?.trim()||'';
}
function periodFilter(){
 const presets=[['today','Сегодня'],['week','Неделя'],['month','Месяц'],['year','Год'],['all','Всё время']];
 return '<div class="card finance-filter"><div class="card-title">Период отчёта</div><div class="period-chips">'+presets.map(([k,label])=>'<button class="chip '+(state.reportPreset===k?'active':'')+'" data-act="report-period" data-period="'+k+'">'+label+'</button>').join('')+'</div><div class="formgrid"><label class="field"><span>С</span><input type="date" id="report-from" value="'+h(state.reportFrom)+'"></label><label class="field"><span>По</span><input type="date" id="report-to" value="'+h(state.reportTo)+'"></label></div><p class="muted small">Период включительно. Пустая дата — без ограничения.</p></div>';
}
const financeRow=(label,value,extra='')=>'<div class="sumrow"><span>'+h(label)+'</span><b class="money '+extra+'">'+(value===null?'Не рассчитано':h(fmt(value)))+'</b></div>';
function partnerAccountCards(ledger){
 return '<section class="card account-panel"><div class="card-title">Накопительные счета <span class="muted small">За всё время</span></div><div class="account-grid">'+ledger.accounts.map(a=>'<div class="account-tile"><div class="muted small">'+h(a.name)+' · 50%</div><strong class="account-balance money">'+fmt(a.current)+'</strong><button class="btn secondary block smallbtn" data-act="new-withdrawal" data-partner="'+h(a.name)+'">Выдать</button></div>').join('')+'</div><p class="muted small finance-note">Начисление после выдачи и полной оплаты. Общие расходы и платежи по кредитам — поровну, в пределах остатка. Ниже нуля счета не уходят. Превышение не переносится на будущую прибыль. Взносы и возвраты учитываются отдельно.</p>'+
 (ledger.pending.unpriced||ledger.pending.undated||ledger.pending.unpaid?banner('Не начислено: '+[ledger.pending.unpaid?ledger.pending.unpaid+' с долгом':'',ledger.pending.unpriced?ledger.pending.unpriced+' без полной себестоимости':'',ledger.pending.undated?ledger.pending.undated+' без достоверной даты / данных':''].filter(Boolean).join(', ')+'.',''):'')+
 (ledger.pending.legacy?'<p class="muted small finance-note">У '+ledger.pending.legacy+' старых выданных заказов без даты выдачи начисление отнесено к более поздней дате выполнения / полной оплаты.</p>':'')+
 '</section>';
}
function partnerPeriod(ledger){
 return '<section class="card"><div class="card-title">Движение накопительных счетов</div><div class="account-period-table"><div></div><b>Виктор</b><b>Тимур</b>'+
 [['На начало','opening',false],['Начислено по заказам','credits',false],['Общие списания','shared',true],['Личные выдачи','withdrawn',true],['На конец','closing',false]].map(([label,key,negative])=>'<span>'+h(label)+'</span>'+ledger.accounts.map(a=>'<b class="money'+(key==='closing'?' account-period-end':'')+'">'+fmt(negative?-a[key]:a[key])+'</b>').join('')).join('')+'</div><p class="muted small finance-note">Результат оплаченных и выданных заказов: '+fmt(ledger.grossProfit)+'. Общие списания за период: '+fmt(ledger.sharedTotal)+'.</p></section>';
}
function operationTitle(e){
 const kind=C.expenseKind(e);
 if(kind==='withdrawal')return 'Выдача · '+e.partner;
 if(kind==='contribution')return 'Взнос · '+e.partner;
 if(kind==='contributionReturn')return 'Возврат взноса · '+e.partner;
 if(kind==='obligation')return 'Кредит / заём';
 if(kind==='fundIn')return 'Поступление из Фонда';
 if(kind==='fundOut')return 'Передача средств в Фонд';
 return C.expenseCategory(e.category);
}
function operationRows(expenses){
 return expenses.map(e=>{
   const kind=C.expenseKind(e),sign=['contribution','fundIn'].includes(kind)?'+':kind==='obligation'?'':'−';
   return '<div class="operation-row'+(e.active===false?' operation-void':'')+'"><div class="grow operation-description"><b>'+h(operationTitle(e))+'</b><p class="muted small">'+dateLabel(e.date)+(e.active===false?' · отменено':'')+'</p>'+(e.name?'<p class="small">'+h(e.name)+'</p>':'')+(C.isLoanPayment(e)?'<p class="muted small">'+h(getItem('expenses',e.loanId)?.name||'Кредит')+'</p>':'')+'</div><div class="operation-actions"><strong class="money">'+h(sign+fmt(e.amount))+'</strong><button class="btn secondary smallbtn" data-act="open-expense" data-id="'+h(e.id)+'">Изменить</button></div></div>';
 }).join('');
}
function fundButtons(){return '<div class="row" style="gap:8px;margin-top:8px"><button class="btn secondary grow" data-act="new-fund-in">＋ Из Фонда</button><button class="btn secondary grow" data-act="new-fund-out">− В Фонд</button></div>';}
function renderOperations(){
 const filters=[['all','Все'],['shared','Расходы'],['contribution','Взносы'],['contributionReturn','Возвраты'],['withdrawal','Выдачи'],['obligation','Кредиты'],['fund','Фонд']];
 const expenses=state.data.expenses.filter(e=>(state.operationFilter==='all'||C.expenseKind(e)===state.operationFilter||(state.operationFilter==='fund'&&C.isFundTransfer(e)))&&(state.operationScope!=='period'||C.inPeriod(e.date,state.reportFrom,state.reportTo))).slice().sort((a,b)=>b.date.localeCompare(a.date)||String(b.createdAt||'').localeCompare(String(a.createdAt||''))||a.id.localeCompare(b.id));
 return '<div class="vstack"><div class="card"><div class="card-title">Журнал операций</div><div class="operation-shortcuts"><button class="btn primary smallbtn" data-act="new-expense">＋ Расход</button><button class="btn secondary smallbtn" data-act="new-contribution">＋ Взнос</button><button class="btn secondary smallbtn" data-act="new-contribution-return">Возврат взноса</button></div>'+fundButtons()+'<div class="divider"></div><div class="period-chips">'+filters.map(([id,label])=>'<button class="chip '+(state.operationFilter===id?'active':'')+'" data-act="operation-filter" data-filter="'+id+'">'+label+'</button>').join('')+'</div><div class="period-chips"><button class="chip '+(state.operationScope==='all'?'active':'')+'" data-act="operation-scope" data-scope="all">Всё время</button><button class="chip '+(state.operationScope==='period'?'active':'')+'" data-act="operation-scope" data-scope="period">Выбранный период</button></div>'+(state.operationScope==='period'?'<p class="muted small">'+h(reportPeriodLabel({from:state.reportFrom,to:state.reportTo}))+'</p>':'')+'</div>'+
 (state.operationScope==='period'?periodFilter():'')+
 (expenses.length?'<div class="card flush"><div class="operation-count muted small">Записей: '+expenses.length+'</div>'+operationRows(expenses)+'</div>':empty('−','Нет операций за этот период','Измените фильтр или добавьте операцию.'))+draftCards('expenses')+'</div>';
}
function renderExpenseHistory(ledger){
 return '<section class="card"><div class="card-title">Общие списания по статьям</div>'+
 (ledger.categories.length?ledger.categories.map(e=>financeRow(e.category,e.amount)).join(''):'<p class="muted small">Нет общих расходов за период.</p>')+
 '<div class="divider"></div>'+financeRow('Общие списания всего',ledger.sharedTotal)+financeRow('Списано со счёта Виктора',ledger.accounts[0].shared)+financeRow('Списано со счёта Тимура',ledger.accounts[1].shared)+'<button class="btn secondary block" style="margin-top:12px" data-act="finance-view" data-view="operations" data-filter="shared">Просмотр и изменение расходов</button></section>';
}
function renderPartnerContributions(){
 const a=C.partnerContributionSummary(state.data.expenses);
 return '<section class="card"><div class="card-title">Возвратные взносы партнёров</div><div class="total-box"><span>Цех должен по взносам</span><strong class="money">'+fmt(a.remaining)+'</strong></div>'+
 a.accounts.map(p=>'<div class="loan-card"><div class="card-title">'+h(p.name)+'</div>'+financeRow('Всего внесено',p.contributed)+financeRow('Возвращено',p.returned)+financeRow('Осталось вернуть',p.remaining)+(p.remaining<0?banner('Возврат превышает взносы. Проверьте историю.','bad'):'')+'<button class="btn secondary block smallbtn" data-act="new-contribution-return" data-partner="'+h(p.name)+'"'+(p.remaining<=0?' disabled':'')+'>Вернуть взнос</button></div>').join('')+
 '<div class="operation-shortcuts" style="margin-top:12px"><button class="btn secondary smallbtn" data-act="finance-view" data-view="operations" data-filter="contribution">История взносов</button><button class="btn secondary smallbtn" data-act="finance-view" data-view="operations" data-filter="contributionReturn">История возвратов</button></div><p class="muted small finance-note">Взносы пополняют кассу и образуют долг цеха. Возврат уменьшает кассу и этот долг, не прибыль и не накопительные счета.</p></section>';
}
function renderLedger(ledger){
 return '<section class="card"><div class="card-title">История начислений и списаний</div>'+
 (ledger.entries.length?ledger.entries.map(e=>{
   const title=e.type==='profit'?'Заказ '+number({number:e.number})+' · '+e.client:e.type==='withdrawal'?'Личная выдача · '+e.partner:e.category+' · '+e.name;
   const details='Виктор '+(e.vik>0?'+':'')+fmt(e.vik)+' · Тимур '+(e.tim>0?'+':'')+fmt(e.tim);
   return '<div class="ledger-row"><div class="grow"><b>'+h(title)+'</b><p class="muted small">'+dateLabel(e.date)+(e.estimated?' · расчётная дата':'')+'</p><p class="muted small">'+h(details)+'</p>'+((e.vik!==e.vikRequested||e.tim!==e.timRequested)?'<p class="muted small">Операция: '+fmt(e.amount)+' · списано в пределах остатка</p>':'')+'</div><button class="btn light smallbtn" data-act="'+(e.type==='profit'?'open-order':'open-expense')+'" data-id="'+h(e.id)+'">'+(e.type==='profit'?'Наряд':'Изм.')+'</button></div>';
 }).join(''):'<p class="muted">Нет операций за этот период.</p>')+'</section>';
}
function renderCashSection(r,all,ledger){
 return '<section class="card"><div class="card-title">Касса цеха · учтённые деньги</div><div class="total-box"><span>Учтённый остаток сейчас</span><strong class="money">'+fmt(all.cashNet)+'</strong></div><button class="btn primary block" style="margin-top:12px" data-act="new-contribution">＋ Пополнить кассу</button>'+fundButtons()+'<button class="btn secondary block" style="margin-top:8px" data-act="finance-view" data-view="operations">Журнал операций · изменить</button>'+
 '<div class="divider"></div><div class="vstack finance-rows">'+financeRow('Получено от клиентов',r.receipts)+financeRow('Внесено партнёрами',r.contributions)+financeRow('Возвращено взносов',-r.contributionReturns)+financeRow('Поступление из Фонда',r.fundIn)+financeRow('Передано в Фонд',-r.fundOut)+financeRow('Оплачено за запчасти',-r.paidPurchases)+financeRow('Прямые расходы заказов',-r.orderCosts)+financeRow('Общие расходы',-r.overhead)+financeRow('Погашен основной долг',-r.loanPrincipal)+financeRow('Личные выдачи партнёрам',-r.withdrawals)+'</div><div class="total-box"><span>Денежный результат за период</span><strong class="money">'+fmt(r.cashNet)+'</strong></div>'+
 (all.purchasesWithoutDate||all.unknownPurchaseAll?banner('Касса неполная: '+all.purchasesWithoutDate+' поз. без даты оплаты поставщику и '+all.unknownPurchaseAll+' поз. без закупочной цены. Такие закупки не отражены как фактически оплаченные; в начислениях по заказам известная себестоимость учтена.',''):'')+
 '<div class="divider"></div>'+financeRow('Долги клиентов (все даты)',r.receivables)+'<p class="muted small finance-note">Касса показывает отражённое движение денег по датам. Накопительные счета — доли по оплаченным и выданным заказам за вычетом списаний и личных выдач. Взносы учитываются отдельно. Переводы с Фондом меняют только кассу.</p></section>'+
 renderPartnerContributions()+renderObligations()+partnerPeriod(ledger)+renderExpenseHistory(ledger)+renderLedger(ledger);
}
function renderObligations(){
 const a=C.obligationSummary(state.data.expenses),cancelled=state.data.expenses.filter(e=>C.expenseKind(e)==='obligation'&&e.active===false);
 return '<section class="card"><div class="card-title">Общие обязательства цеха</div><p class="muted small">Кредиты и займы · за всё время</p>'+
 financeRow('Первоначальная сумма',a.total)+financeRow('Погашено',a.paid)+
 '<div class="total-box"><span>Остаток долга</span><strong class="money">'+fmt(a.remaining)+'</strong></div>'+
 (a.obligations.length?a.obligations.map(o=>'<div class="loan-card"><div class="row between"><b>'+h(o.name)+'</b><button class="btn light smallbtn" data-act="open-expense" data-id="'+h(o.id)+'">Изм.</button></div><p class="muted small">'+dateLabel(o.date)+'</p>'+financeRow('Сумма',o.amount)+financeRow('Погашено',o.paid)+financeRow('Остаток',o.remaining)+(o.remaining<0?banner('Проверьте платежи: погашено больше суммы обязательства.','bad'):'')+'<button class="btn secondary block smallbtn" data-act="new-loan-payment" data-id="'+h(o.id)+'">Внести платёж</button></div>').join(''):'<p class="muted small" style="margin-top:12px">Кредиты пока не добавлены.</p>')+
 (cancelled.length?'<div class="muted small">Отменённые записи</div>'+cancelled.map(o=>'<div class="sumrow"><span>'+h(o.name)+'</span><button class="btn light smallbtn" data-act="open-expense" data-id="'+h(o.id)+'">Изм.</button></div>').join(''):'')+
 '<button class="btn primary block" style="margin-top:12px" data-act="new-obligation">＋ Добавить кредит / заём</button><p class="muted small finance-note">Уже полученный кредит — обязательство, а не новый приход в кассу. Платёж списывается с обоих партнёров по 50%.</p><div class="divider"></div>'+financeRow('Общий долг по кредитам и взносам',a.remaining+C.partnerContributionSummary(state.data.expenses).remaining)+'</section>';
}
function renderFinance(){
 const header=heading('Финансы','Счета партнёров и учёт цеха',state.financeView==='operations'?'':'<button class="btn primary" data-act="new-expense">＋ Расход</button>')+
 '<div class="finance-tabs"><button class="chip '+(state.financeView==='analysis'?'active':'')+'" data-act="finance-view" data-view="analysis">Финансы</button><button class="chip '+(state.financeView==='cash'?'active':'')+'" data-act="finance-view" data-view="cash">Касса</button><button class="chip '+(state.financeView==='operations'?'active':'')+'" data-act="finance-view" data-view="operations">Операции</button></div>';
 if(state.financeView==='operations')return header+cloudNotice()+renderOperations();
 let r,all,ledger;try{r=C.financialAnalysis(state.data.orders,state.data.expenses,state.reportFrom,state.reportTo,state.reportBasis);all=C.financialAnalysis(state.data.orders,state.data.expenses,'',C.localDay(),'completed');ledger=C.partnerLedger(state.data.orders,state.data.expenses,state.reportFrom,state.reportTo);}catch(e){return header+periodFilter()+banner(e.message,'bad');}
 const top=header+cloudNotice()+partnerAccountCards(ledger)+periodFilter()+'<button class="btn secondary block finance-pdf-action" data-act="finance-report">PDF-отчёт за период</button>';
 if(state.financeView==='cash')return top+'<div class="vstack">'+renderCashSection(r,all,ledger)+'</div>';
 const isActual=state.reportBasis==='completed',incomplete=r.missingPurchase||r.unknownLines;
 return top+
 '<div class="metrics">'+metric(r.orders,'Принято за период')+metric(fmt(r.invoiced),'Сумма принятых заказов')+metric(fmt(r.receipts),'Получено денег')+'</div>'+
 '<div class="vstack">'+partnerPeriod(ledger)+
 '<section class="card"><div class="card-title">'+(isActual?'Анализ выполненных заказов':'Расчёт по принятым заказам')+'</div><div class="period-chips"><button class="chip '+(isActual?'active':'')+'" data-act="report-basis" data-basis="completed">Выполненные</button><button class="chip '+(!isActual?'active':'')+'" data-act="report-basis" data-basis="accepted">Принятые</button></div><p class="muted small finance-note">'+(isActual?'По дате выполнения (статус «Готов» или «Выдан»), включая задолженность. Это анализ, а не начисление на счета.':'По дате приёмки, включая незавершённые. Это прогноз, не заработанная прибыль.')+'</p>'+
 '<div class="vstack finance-rows"><div class="sumrow"><span>Заказов в расчёте</span><b>'+h(r.picked.length)+'</b></div>'+financeRow('Выручка за работы',r.works)+financeRow('Продажа запчастей',r.parts)+(r.unknownLines?financeRow('Не распределено по типам',r.unknownRevenue):'')+financeRow(r.missingPurchase?'Известная себестоимость запчастей':'Себестоимость запчастей',-r.partCost)+financeRow('Маржа на запчастях',r.partMargin)+
 '<div class="divider"></div>'+financeRow('Прочие прямые расходы этих заказов',-r.otherCosts)+financeRow('Общие расходы за период',-r.overhead)+'</div>'+
 (incomplete?banner('Расчёт прибыли не завершён: '+(r.missingPurchase?r.missingPurchase+' поз. без закупочной цены. ':'')+(r.unknownLines?r.unknownLines+' поз. без типа работы / запчасти. ':'')+'Уточните данные в заказах.','bad'):'')+
 (isActual&&r.undatedCompleted?banner('Завершённых заказов без даты выполнения: '+r.undatedCompleted+' (все даты). Уточните старые записи.',''):'')+
 '<div class="total-box"><span>'+(isActual?'Расчётный результат после общих расходов':'Расчётный результат (прогноз)')+'</span><strong class="money">'+(r.profit===null?'—':fmt(r.profit))+'</strong></div>'+
 '<p class="muted small finance-note">Личные выдачи и взносы, а также погашение основного долга не меняют прибыль цеха. На накопительные счета начисляются только полностью оплаченные и выданные заказы.</p></section>'+
 '<section><h2 class="finance-section-title">Заказы в расчёте</h2>'+(r.picked.length?r.picked.slice().sort((a,b)=>String((isActual?b.completedDate:b.acceptedDate)||'').localeCompare(String((isActual?a.completedDate:a.acceptedDate)||''))).map(o=>{const a=C.orderMoney(o);return '<button class="order-card" data-act="open-order" data-id="'+h(o.id)+'"><div class="status-line"><span class="muted">'+h(number(o))+' · '+dateLabel(isActual?o.completedDate:o.acceptedDate)+'</span>'+statusPill(o.status)+'</div><div class="order-title">'+h(o.client)+' · '+h(o.car||o.detail)+'</div><div class="statline"><span class="muted">Результат до общих расходов</span><b class="money">'+(a.profit===null?'—':fmt(a.profit))+'</b></div></button>';}).join(''):empty('₽','Нет заказов за период','Выберите другой период или тип расчёта.'))+'</section>'+
 renderExpenseHistory(ledger)+'</div>';
}

function openFinanceReport(){
 try{
   const report=C.financeReportData(state.data.orders,state.data.expenses,state.reportFrom,state.reportTo,state.reportBasis);
   if(state.mode==='cloud'&&(['orders','expenses'].some(col=>!state.meta[col]||state.meta[col].fromCache||state.meta[col].pending||state.errors[col])||Object.values(state.drafts).some(d=>['orders','expenses'].includes(d.collection)))){
     const warning='Есть неподтверждённые или не полностью синхронизированные данные. Сверьте отчёт после синхронизации.';
     report.notes.push(warning);report.summary.cashWarning=[report.summary.cashWarning,warning].filter(Boolean).join(' ');
   }
   state.financeReport=report;state.editor=null;state.page='financeReport';render();window.scrollTo(0,0);
 }catch(e){notify(e.message||'Не удалось сформировать отчёт.');}
}
function reportPeriodLabel(report){
 return report.from&&report.to?dateLabel(report.from)+' — '+dateLabel(report.to):report.from?'С '+dateLabel(report.from):report.to?'По '+dateLabel(report.to):'Всё время';
}
function renderReportSummary(r){
 const s=r.summary;
 return '<section class="report-summary"><div class="report-cash-hero"><div>Остаток в кассе на '+h(dateLabel(r.generatedDate))+'</div><strong>'+h(s.cashCurrent)+'</strong><div class="report-cash-closing"><span>На конец выбранного периода</span><b>'+h(s.cashClosing)+'</b></div></div>'+
 '<p class="report-note">'+h(s.cashNote)+'</p>'+(s.cashWarning?'<p class="report-cash-warning">'+h(s.cashWarning)+'</p>':'')+
 '<section class="report-section report-investment"><h3>Затраты на инструмент и оборудование</h3><div class="report-table-scroll"><table><thead><tr><th>Статья</th><th>За период</th><th>За всё время*</th></tr></thead><tbody>'+s.spendingRows.map(row=>'<tr><th scope="row">'+h(row[0])+'</th><td>'+h(row[1])+'</td><td>'+h(row[2])+'</td></tr>').join('')+'</tbody></table></div><p class="report-note">* До даты формирования отчёта. Включено в общие расходы, повторно не списывается.</p></section></section>';
}
function renderFinanceReport(){
 const r=state.financeReport;if(!r)return '<button class="nav-back" data-act="nav" data-page="finance">Финансы / касса</button>'+empty('!','Отчёт не сформирован','Выберите период в разделе финансов.');
 return '<div class="no-print"><button class="nav-back" data-act="nav" data-page="finance">Финансы / касса</button>'+heading('Финансовый отчёт','Внутренний документ для партнёров')+
 '<div class="compact-actions"><button class="btn primary" data-act="finance-pdf" data-target="save">Сохранить PDF</button><button class="btn secondary" data-act="finance-pdf" data-target="share">Поделиться</button></div><p class="muted small finance-note">Перед отправкой проверьте получателя: отчёт содержит внутренние финансовые данные.</p></div>'+
 '<article class="finance-report-paper"><div class="report-brand">ГБЦ ЦЕХ</div><h2>ФИНАНСОВЫЙ ОТЧЁТ</h2><p class="report-sub">Период: '+h(reportPeriodLabel(r))+'</p><p class="report-sub">Сформирован: '+h(dateLabel(r.generatedDate))+' · '+(r.basis==='accepted'?'По принятым заказам (прогноз)':'По выполненным заказам')+'</p>'+
 renderReportSummary(r)+
 r.sections.map(section=>'<section class="report-section"><h3>'+h(section.title)+'</h3><div class="report-table-scroll"><table><thead><tr>'+section.columns.map(c=>'<th scope="col">'+h(c)+'</th>').join('')+'</tr></thead><tbody>'+section.rows.map(row=>'<tr>'+row.map((v,i)=>'<'+(i===0?'th scope="row"':'td')+'>'+h(v)+'</'+(i===0?'th':'td')+'>').join('')+'</tr>').join('')+'</tbody></table></div>'+(section.note?'<p class="report-note">'+h(section.note)+'</p>':'')+'</section>').join('')+
 (r.notes.length?'<section class="report-section"><h3>Примечания к данным</h3>'+r.notes.map(n=>'<p class="report-note">'+h(n)+'</p>').join('')+'</section>':'')+'</article>';
}
function outputFinanceReport(target){
 if(state.page!=='financeReport'||!state.financeReport||!['save','share'].includes(target))return;
 if(typeof bridge?.financePdf==='function'){bridge.financePdf(JSON.stringify(state.financeReport),target);return;}
 if(target==='share'){notify('В браузере сначала сохраните PDF через печать.');return;}
 if(previewBridge?.printOrder)previewBridge.printOrder('ГБЦ ЦЕХ — финансовый отчёт');else window.print();
}
function openExpense(id,draft=null,kind='shared',partner='Виктор',category='Прочее',loanId=''){
 const p=id?getItem('expenses',id):null;if(id&&!p&&!draft)return;
 const v=draft?clone(draft.value):p?clone(p):{...C.fresh(),kind,category,loanId,partner:C.PARTNERS.includes(partner)?partner:'Виктор',name:'',date:C.localDay(),amount:'',priorPaid:0,active:true};
 v.kind=C.expenseKind(v);if(v.kind==='shared')v.category=C.expenseCategory(v.category);
 if(state.financeView!=='operations'&&(['contribution','contributionReturn','obligation','fundIn','fundOut'].includes(v.kind)||C.isLoanPayment(v)))state.financeView='cash';
 state.editor={collection:'expenses',value:v,base:p?clone(p):null,changed:!!draft,draft,conflict:!!draft&&!!p&&(draft.value.revision!==p.revision+1||draft.status==='conflict')};
 state.page='expenseEdit';render();window.scrollTo(0,0);
}
function expenseCategoryField(e){
 const current=C.expenseCategory(e.category),options=C.EXPENSE_CATEGORIES;
 const returnOption=!state.editor?.base?'<option value="'+h(C.CONTRIBUTION_RETURN_CATEGORY)+'">'+h(C.CONTRIBUTION_RETURN_CATEGORY)+'</option>':'';
 const old=C.LEGACY_EXPENSE_CATEGORIES.includes(current)?'<option value="'+h(current)+'" selected disabled>'+h(current)+' (архив)</option>':'';
 return '<label class="field full"><span>Статья расхода</span><select name="category" id="expense-category">'+old+options.map(x=>'<option value="'+h(x)+'"'+(x===current?' selected':'')+'>'+h(x)+'</option>').join('')+returnOption+'</select></label>';
}
function loanSelect(e){
 const loans=C.obligationSummary(state.data.expenses).obligations;
 return '<label class="field full"><span>Кредит / заём</span><select name="loanId"><option value="">Выберите обязательство</option>'+loans.map(o=>'<option value="'+h(o.id)+'"'+(e.loanId===o.id?' selected':'')+'>'+h(o.name+' · остаток '+fmt(o.remaining))+'</option>').join('')+'</select></label>'+
 (!loans.length?banner('Сначала добавьте кредит в разделе «Общие обязательства цеха».','bad'):'');
}
function renderExpenseEditor(){
 const ed=state.editor,e=ed.value,kind=C.expenseKind(e),obligation=kind==='obligation',contribution=kind==='contribution',returning=kind==='contributionReturn',personal=kind==='withdrawal'||contribution||returning,fund=C.isFundTransfer(e),payment=C.isLoanPayment(e),labels={fundIn:['Поступление из Фонда','Изменить поступление из Фонда','Сохранить поступление','Касса цеха увеличится. Прибыль, накопительные счета и долги партнёрам не меняются.'],fundOut:['Передача средств в Фонд','Изменить передачу в Фонд','Сохранить передачу','Касса цеха уменьшится. Прибыль, накопительные счета и долги партнёрам не меняются.'],obligation:['Добавить кредит / заём','Изменить обязательство','Сохранить обязательство','Укажите уже полученный кредит. Это не новый приход денег.'],contribution:['Пополнение кассы','Изменить взнос','Сохранить взнос','Увеличиваются касса и задолженность по взносам. Прибыль и накопительные счета не меняются.'],contributionReturn:['Возврат взноса партнёру','Изменить возврат взноса','Сохранить возврат','Уменьшаются касса и задолженность по взносам. Прибыль и накопительные счета не меняются.'],withdrawal:['Выдача партнёру','Изменить выдачу','Сохранить выдачу','Списывается из кассы и со счёта получателя в пределах остатка'],shared:['Общий расход','Изменить расход','Сохранить расход','Списывается из кассы, со счетов — по 50% в пределах остатка']},[newLabel,editLabel,saveLabel,sub]=labels[kind];
 const debt=returning?C.partnerContributionSummary(state.data.expenses.filter(x=>x.id!==e.id),'','',e.date&&C.inPeriod(e.date)?e.date:C.localDay()).accounts.find(a=>a.name===e.partner)?.remaining:null;
 const date=field('date',obligation?'Дата получения кредита':'Дата',e.date,{type:'date',extra:'max="'+C.localDay()+'" '});
 const amount=field('amount',obligation?'Первоначальная сумма, ₽':payment?'Сумма платежа, ₽':'Сумма, ₽',e.amount,{type:'number',extra:'min="0" step="1" inputmode="numeric"'});
 return '<button class="nav-back" data-act="nav" data-page="finance">Финансы / касса</button>'+heading(payment?(ed.base?'Изменить платёж':'Погашение кредита'):(ed.base?editLabel:newLabel),sub)+
 (ed.conflict?banner('Запись уже изменена с другого устройства.','bad')+'<div class="toolbar" style="margin-bottom:13px"><button class="btn secondary" data-act="reload-current">Облачная версия</button><button class="btn danger" data-act="rebase">Использовать черновик</button></div>':'')+
 '<div class="card"><div class="formgrid" id="expense-form">'+(obligation||fund?'':personal?field('partner',contribution?'Кто вносит':'Получатель',e.partner||'Виктор',{type:'select',options:C.PARTNERS,full:true}):expenseCategoryField(e))+
 (payment?loanSelect(e):'')+(returning?'<div class="field full">'+financeRow('Долг по взносам на дату операции',debt??0)+'</div>':'')+field('name',obligation?'Название кредита *':'Комментарий (необязательно)',e.name,{full:true})+date+amount+
 (obligation?field('priorPaid','Основной долг погашен до начала учёта, ₽',e.priorPaid??0,{type:'number',full:true,extra:'min="0" step="1" inputmode="numeric"'}):'')+
 '<label class="checkline field full" style="flex-direction:row"><input name="active" type="checkbox"'+(e.active!==false?' checked':'')+'> Учитывать в финансах</label></div><div class="divider"></div><button class="btn primary block" data-act="save-expense"'+(ed.conflict?' disabled':'')+'>'+(payment?'Сохранить платёж':saveLabel)+'</button><p class="muted small finance-note">'+(obligation?'Ранее погашенная часть уменьшает долг, но не списывается из кассы повторно.':payment?'Весь платёж уменьшает задолженность по выбранному кредиту и списывается с Виктора и Тимура поровну.':fund?'Только движение денег между кассами.':personal?'Не относится к себестоимости или прибыли заказа.':'Не дублируйте расход, уже внесённый в заказ-наряд.')+'</p></div>';
}
function collectExpense(){if(state.page!=='expenseEdit')return;$$('#expense-form [name]').forEach(x=>state.editor.value[x.name]=x.type==='checkbox'?x.checked:x.value);}
function renderSettings(){
 const s=syncLabel();
 return heading('Настройки','Аккаунт, база и резервное копирование')+cloudNotice()+
 '<div class="vstack"><div class="card"><div class="card-title">Аккаунт и синхронизация</div><div class="sumrow"><span>Режим</span><b>'+h(state.mode==='local'?'Локальная проверка':s[0])+'</b></div>'+(state.account?'<div class="divider"></div><p><b>'+h(state.account.name||'Аккаунт Google')+'</b></p><p class="muted">'+h(state.account.email||'')+'</p><button class="btn secondary block" style="margin-top:12px" data-act="logout">Выйти</button>':'<p class="muted" style="margin-top:10px">Google Firebase подключается в Android-сборке после настройки проекта. Эта проверочная версия не синхронизирует данные.</p>')+'</div>'+
 '<div class="card"><div class="card-title">Резервная копия</div><p class="muted">Выгрузите сохранённые заказы, предварительные заказ-наряды, клиентов, прайс, расходы и локальные черновики в JSON. Храните файл в защищённом месте; в нём могут быть персональные данные.</p><button class="btn secondary block" data-act="backup" style="margin-top:13px">Сохранить резервную копию</button>'+(state.mode==='local'?'<button class="btn secondary block" data-act="restore-backup">Восстановить из JSON</button>':bridge?.importCloudBackup?'<button class="btn secondary block" data-act="import-cloud-backup">Перенести локальную копию в пустое облако</button>':'')+'</div>'+
 '<div class="card"><div class="card-title">О приложении <span class="pill">v1.19</span></div><p>ГБЦ ЦЕХ · Симферополь</p><p class="muted" style="margin-top:6px">Схема базы v1. Данные заказов независимы от версий приложения.</p><p class="muted" style="margin-top:8px">Восстановление из JSON доступно для локальной версии.</p></div></div>';
}
function renderPrint(){
 const o=getItem('orders',state.printId);if(!o)return empty('!','Заказ не найден','Вернитесь в список заказов.');
 return '<div class="no-print"><button class="nav-back" data-act="back-order" data-id="'+h(o.id)+'">Карточка заказа</button><div class="section-head"><h2>Акт приёмки</h2></div>'+shareControls('orders',o.id)+'</div><article class="print-paper"><div class="print-head"><div class="print-brand">ГБЦ ЦЕХ</div><div class="muted">Симферополь · ремонт моторных деталей</div></div><h2>Акт приёмки детали '+h(number(o))+'</h2><p style="margin:8px 0 13px">Дата: '+dateLabel(o.acceptedDate)+'</p><div class="sumrow"><span>Клиент / СТО</span><b>'+h(o.client)+'</b></div><div class="sumrow"><span>Телефон</span><b>'+h(o.phone||'—')+'</b></div><div class="sumrow"><span>Автомобиль / двигатель</span><b>'+h([o.car,o.engine].filter(Boolean).join(' · ')||'—')+'</b></div><div class="sumrow"><span>VIN</span><b>'+h(o.vin||'—')+'</b></div><div class="sumrow"><span>Деталь</span><b>'+h(o.detail)+'</b></div><div class="divider"></div><h3>Комплектность и замечания</h3><p style="white-space:pre-wrap">'+h(o.notes||'—')+'</p><h3 style="margin-top:15px">Предварительная смета</h3><table><thead><tr><th>Работа / деталь</th><th>Кол.</th><th>Цена</th><th>Сумма</th></tr></thead><tbody>'+o.lines.map(l=>'<tr><td>'+h(l.name)+'</td><td>'+h(l.quantity)+' шт.</td><td>'+fmt(l.price)+'</td><td>'+fmt(l.quantity*l.price)+'</td></tr>').join('')+'</tbody></table><div class="sumrow"><b>Всего</b><b>'+fmt(C.orderTotal(o))+'</b></div><div class="sumrow"><span>Аванс / оплаты</span><b>'+fmt(C.payments(o))+'</b></div><div class="sumrow"><span>К получению</span><b>'+fmt(C.balance(o))+'</b></div><p class="small" style="margin-top:16px">Срок выдачи: '+dateLabel(o.dueDate)+'. Окончательный перечень работ согласовывается с клиентом.</p><div class="signatures"><div>Принял: ______________</div><div>Сдал: ______________</div></div></article>';
}
function orderTabs(mode){const current=mode===true?'estimates':mode==='clients'?'clients':'orders';return '<div class="order-tabs">'+[['orders','Рабочие заказы'],['estimates','Предварительные'],['clients','Клиенты']].map(([key,label])=>'<button class="chip '+(current===key?'active':'')+'" data-act="nav" data-page="'+key+'">'+label+'</button>').join('')+'</div>';}
function estimatePill(o){return '<span class="pill '+(o.convertedOrderId||o.status==='Согласован'?'good':o.status==='На согласовании'?'warn':'')+'">'+h(o.convertedOrderId?'Перенесён в заказы':state.converting.has(o.id)?'Преобразуется':o.status)+'</span>';}
function renderEstimates(){
 const list=state.data.estimates.slice().sort((a,b)=>(b.number||0)-(a.number||0));
 return heading('Предварительные','Заказ-наряды для согласования','<button class="btn primary" data-act="new-estimate">＋ Новый</button>')+orderTabs(true)+cloudNotice()+
 '<section>'+(list.length?list.map(o=>'<button class="order-card" data-act="open-estimate" data-id="'+h(o.id)+'"><div class="status-line"><span class="muted">'+h(estNumber(o))+' · '+dateLabel(o.acceptedDate)+'</span>'+estimatePill(o)+'</div><div class="order-title">'+h([o.car,o.engine].filter(Boolean).join(' · ')||o.detail)+'</div><div class="muted">'+h(o.client)+' · '+h(o.detail)+'</div><div class="statline"><span class="muted">Предварительная стоимость</span><b class="money">'+fmt(C.orderTotal(o))+'</b></div></button>').join(''):empty('▤','Нет предварительных заказ-нарядов','Составьте смету для согласования с клиентом.','new-estimate','Создать'))+'</section>'+draftCards('estimates');
}
function openEstimate(id,draft=null){
 const existing=id?getItem('estimates',id):null;
 if(id&&!existing&&!draft){notify('Предварительный заказ-наряд не найден');return;}
 const value=draft?clone(draft.value):existing?clone(existing):C.blankEstimate();
 state.editor={collection:'estimates',value,base:existing?clone(existing):null,changed:!!draft,draft,conflict:!!draft&&!!existing&&(draft.value.revision!==existing.revision+1||draft.status==='conflict')};
 state.page='estimateEdit';render();window.scrollTo(0,0);
}
function estimateLine(l,i){return inputLine(l,i).replace('data-act="remove-line"','data-act="estimate-remove"');}
function renderEstimateEditor(){
 const ed=state.editor,o=ed.value;
 const prices=state.data.priceItems.filter(p=>p.active).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 const confirmed=!!o.number&&!ed.draft&&!ed.conflict&&!state.sending.has(idKey('estimates',o.id))&& !state.drafts[idKey('estimates',o.id)] && !state.meta.estimates?.pending;
 if(o.convertedOrderId)return '<button class="nav-back" data-act="nav" data-page="estimates">Предварительные</button>'+heading('Заказ-наряд '+estNumber(o),'Согласован и преобразован')+banner('Рабочий заказ создан. Первоначальная смета сохранена.','good')+'<div class="vstack"><button class="btn primary block" data-act="open-converted" data-id="'+h(o.convertedOrderId)+'">Открыть рабочий заказ</button><button class="btn secondary block" data-act="print-estimate">PDF / отправить</button></div>';
 const lines=k=>o.lines.map((l,i)=>({l,i})).filter(({l})=>(l.kind==='part'?'part':'work')===k).map(({l,i})=>estimateLine(l,i)).join('');
 return '<button class="nav-back" data-act="nav" data-page="estimates">Предварительные</button>'+heading(o.number?'Заказ-наряд '+estNumber(o):'Новый предварительный заказ-наряд',ed.draft?'Черновик — проверь перед сохранением':'Смета для клиента')+
 (ed.conflict?banner('Облачная запись изменилась. Сначала сверьте изменения.','bad')+'<div class="toolbar"><button class="btn secondary" data-act="reload-current">Облачная версия</button><button class="btn danger" data-act="rebase">Сверил — использовать черновик</button></div>':'')+
 '<div class="vstack">'+clientPicker(o)+'<section class="card"><div class="card-title">Клиент и деталь '+estimatePill(o)+'</div><div class="formgrid" id="estimate-form">'+
 field('client','Клиент / автосервис *',o.client,{full:true})+field('phone','Телефон',o.phone,{full:true,type:'tel'})+'<div class="field full" id="record-messengers">'+recordContactContent(o)+'</div>'+field('car','Автомобиль',o.car,{full:true})+field('engine','Код / модель двигателя',o.engine)+field('detail','Деталь *',o.detail)+field('vin','VIN (необязательно)',o.vin,{full:true,extra:'maxlength="24" autocapitalize="characters"'})+'<div class="field full" id="record-vin-hint">'+vinHint(o)+'</div>'+field('acceptedDate','Дата',o.acceptedDate,{type:'date'})+field('status','Статус',o.status,{type:'select',options:C.ESTIMATE_STATUSES})+field('notes','Примечания',o.notes,{type:'textarea',full:true})+'</div></section>'+
 '<section class="card"><div class="card-title">Работы</div>'+(lines('work')||'<p class="muted">Работы пока не добавлены.</p>')+
 '<div class="divider"></div><label class="field"><span>Услуга из прайса</span><select id="estimate-service-select"><option value="">Выбрать услугу…</option>'+prices.map(p=>'<option value="'+h(p.id)+'">'+h(p.name)+' · '+fmt(p.price)+' / шт.</option>').join('')+'</select></label><div class="toolbar"><button class="btn secondary grow" data-act="estimate-add-service">Добавить из прайса</button><button class="btn light" data-act="estimate-custom" data-kind="work">Своя работа</button></div></section>'+
 '<section class="card"><div class="card-title">Запчасти и расходные материалы</div>'+(lines('part')||'<p class="muted">Запчасти пока не добавлены.</p>')+'<button class="btn secondary block" data-act="estimate-custom" data-kind="part">＋ Добавить запчасть</button><p class="muted small">Закупочная цена нужна для внутреннего анализа. В PDF клиенту выводится только продажная.</p></section>'+
 '<section class="card"><div class="sumrow"><span>Работы</span><b id="est-work">0 ₽</b></div><div class="sumrow"><span>Запчасти и материалы</span><b id="est-parts">0 ₽</b></div><div class="total-box"><span>Предварительная стоимость</span><strong id="est-total">0 ₽</strong></div></section>'+
 '<button class="btn primary block" data-act="save-estimate"'+(ed.conflict?' disabled':'')+'>Сохранить предварительный заказ-наряд</button>'+
 (confirmed?shareControls('estimates',o.id)+'<button class="btn light block" data-act="print-estimate">Печатная форма</button>':'')+
 (confirmed&&o.status==='Согласован'?'<button class="btn primary block" data-act="convert-estimate"'+(state.converting.has(o.id)?' disabled':'')+'>Создать рабочий заказ</button>':'')+'</div>';
}
function collectEstimate(){
 if(state.page!=='estimateEdit'||!state.editor||state.editor.value.convertedOrderId)return;
 const o=state.editor.value; $$('#estimate-form [name]').forEach(x=>o[x.name]=x.value);
 $$('[data-line]').forEach(x=>{const l=o.lines[Number(x.dataset.line)];if(l)l[x.dataset.field]=x.value;});
}
function refreshEstimateTotals(){
 if(state.page!=='estimateEdit'||state.editor.value.convertedOrderId)return;
 collectEstimate();const o=state.editor.value;const t=draftLineTotals(o);
 $('#est-work').textContent=fmt(t.works);$('#est-parts').textContent=fmt(t.parts);$('#est-total').textContent=fmt(t.works+t.parts);
}
function estimateCustom(kind){
 collectEstimate();addInlineLine(kind);render();$('#line-name-'+(state.editor.value.lines.length-1))?.focus?.();
}
function estimateTable(title,lines){
 if(!lines.length)return '';
 const rub=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(n);
 return '<h3 class="est-section">'+h(title)+'</h3><table class="est-table"><colgroup><col class="est-num"><col><col class="est-qty"><col class="est-price"><col class="est-price"></colgroup><thead><tr><th>№</th><th>Наименование</th><th>Кол-во</th><th>Цена, руб.</th><th>Сумма, руб.</th></tr></thead><tbody>'+lines.map((l,i)=>'<tr><td>'+(i+1)+'</td><td>'+h(l.name)+'</td><td>'+h(l.quantity)+' шт.</td><td>'+rub(l.price)+'</td><td>'+rub(l.price*l.quantity)+'</td></tr>').join('')+'</tbody></table>';
}
function renderEstimatePrint(){
 const o=getItem('estimates',state.estimateId);if(!o)return empty('!','Заказ-наряд не найден','Вернитесь в список.');
 const t=C.estimateTotals(o),rub=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:0}).format(n)+' руб.';
 const fields=[['Клиент',o.client],['Телефон',o.phone],['Автомобиль',o.car],['Двигатель / маркировка',o.engine],['Деталь',o.detail],['VIN',o.vin]].filter(([,v])=>String(v||'').trim());
 return '<div class="no-print"><button class="nav-back" data-act="open-estimate" data-id="'+h(o.id)+'">Карточка заказ-наряда</button><div class="section-head"><h2>Печатная форма</h2></div>'+shareControls('estimates',o.id)+'</div>'+
 '<article class="estimate-paper"><header class="est-header"><div class="est-brand"><strong>ГБЦ ЦЕХ</strong><small>Ремонт головок и блоков цилиндров</small></div><div class="est-contacts">г. Симферополь, ул. Киевская, 4Н<br><b>+7 (978) 554-68-16</b></div></header>'+
 '<h2 class="est-title">ПРЕДВАРИТЕЛЬНЫЙ ЗАКАЗ-НАРЯД</h2><div class="est-sub"><span>'+h(estNumber(o))+' · '+dateLabel(o.acceptedDate)+'</span><b>Для согласования с клиентом</b></div>'+
 '<h3 class="est-section">КЛИЕНТ И ДЕТАЛЬ</h3><div class="est-fields">'+fields.map(([label,value])=>'<div><small>'+h(label)+'</small><b>'+h(value)+'</b></div>').join('')+'</div>'+
 estimateTable('РАБОТЫ',o.lines.filter(l=>l.kind!=='part'))+estimateTable('ЗАПЧАСТИ И РАСХОДНЫЕ МАТЕРИАЛЫ',o.lines.filter(l=>l.kind==='part'))+
 '<div class="est-summary">'+(o.lines.some(l=>l.kind!=='part')?'<div><span>Стоимость работ</span><b>'+rub(t.works)+'</b></div>':'')+(o.lines.some(l=>l.kind==='part')?'<div><span>Запчасти и материалы</span><b>'+rub(t.parts)+'</b></div>':'')+'</div>'+
 '<div class="est-grand"><span>ПРЕДВАРИТЕЛЬНАЯ СТОИМОСТЬ</span><strong>'+rub(t.total)+'</strong></div>'+
 '<h3 class="est-section">ПРИМЕЧАНИЯ</h3><div class="est-notes">'+(o.notes?'<p>'+h(o.notes)+'</p>':'')+'<p>Окончательный перечень работ и стоимость уточняются после дефектовки.</p><p>Дополнительные работы выполняются после согласования с клиентом.</p></div></article>';
}
function shareMenu(kind,id){
 if(!['orders','estimates'].includes(kind)||!getItem(kind,id))return;
 if(state.editor?.value.id===id&&state.editor.changed){notify('Сначала сохраните изменения');return;}
 state.shareChoice=state.shareChoice?.id===id&&state.shareChoice?.kind===kind?null:{kind,id};render();
}
function outputDocument(kind,id,target){
 if(!['orders','estimates'].includes(kind)||!['max','telegram','save','share'].includes(target))return;
 const o=getItem(kind,id);
 if(!o||!o.number||state.drafts[idKey(kind,id)]||state.meta[kind]?.pending||(state.editor?.value.id===id&&state.editor.changed)){notify('Сначала сохраните заказ-наряд и дождитесь подтверждения');return;}
 const customer={documentType:kind==='orders'?'order':'estimate'};
 for(const key of ['number','acceptedDate','client','phone','car','engine','vin','detail','notes'])customer[key]=o[key];
 if(kind==='orders'){customer.dueDate=o.dueDate;customer.status=o.status;customer.paid=C.payments(o);}
 customer.lines=(o.lines||[]).map(l=>({name:l.name,quantity:l.quantity,price:l.price,kind:l.kind==='part'?'part':'work'}));
 state.shareChoice=null;
 if(typeof bridge?.documentPdf==='function'){bridge.documentPdf(JSON.stringify(customer),target,'');render();return;}
 if(kind==='estimates'&&bridge?.estimatePdf){bridge.estimatePdf(JSON.stringify(customer),target);return;}
 if(target==='save'){if(kind==='orders'&&state.page!=='print'){state.printId=id;state.editor=null;state.page='print';render();}else if(kind==='estimates'&&state.page!=='estimatePrint'){state.estimateId=id;state.editor=null;state.page='estimatePrint';render();}if(previewBridge)previewBridge.printOrder('ГБЦ ЦЕХ');else window.print();}
 else notify('Отправка PDF доступна в Android-приложении.');
}
function outputEstimate(target){outputDocument('estimates',state.estimateId,target);}

function convertEstimate(){
 const ed=state.editor;if(!ed||ed.collection!=='estimates'||ed.changed||ed.conflict||ed.draft){notify('Сначала сохраните изменения');return;}
 const e=getItem('estimates',ed.value.id);if(!e||e.revision!==ed.base?.revision||state.drafts[idKey('estimates',e.id)]||state.meta.estimates?.pending){notify('Сначала дождитесь подтверждения актуальной версии');return;}
 if(e.convertedOrderId||state.converting.has(e.id)){notify('Преобразование уже выполнено или ожидает подтверждения');return;}
 try{
 const order=C.orderFromEstimate(e);
 if(!confirm('Создать рабочий заказ из согласованной сметы? Он будет учтён в журнале и финансах.'))return;
 if(state.mode==='local'){
   const prior=clone(state.data),priorCounter=state.counter;
   if(getItem('orders',order.id))throw Error('Рабочий заказ уже существует');
   order.number=++state.counter;state.data.orders.push(order);
   state.data.estimates=state.data.estimates.map(x=>x.id===e.id?C.evolve(e,{...e,convertedOrderId:order.id}):x);
   if(!localSave()){state.data=prior;state.counter=priorCounter;throw Error('Не удалось сохранить рабочий заказ');}
   openOrder(order.id);notify('Рабочий заказ создан');
 }else{
   if(!bridge?.convertEstimate)throw Error('Обновите приложение');
   state.converting.add(e.id);state.editor=null;state.page='estimates';render();
   bridge.convertEstimate(e.id,e.revision,JSON.stringify(order));notify('Создаём рабочий заказ…');
 }
 }catch(err){notify(err.message);}
}

function projectedClients(){
 return state.data.clients.map(c=>C.clientProjection(c,state.data.orders,state.data.estimates)).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
}
function projectedClient(id){
 const c=getItem('clients',id);return c?C.clientProjection(c,state.data.orders,state.data.estimates):null;
}
function vehicleLabel(v){return [v.car,v.engine,v.vin].filter(Boolean).join(' · ')||'Автомобиль';}
function clientLabel(c){return c.name+(c.phones?.length?' · '+c.phones[0]:'');}
const channelNames={max:'MAX',telegram:'Telegram'};
const markerOptions=[['unknown','Не проверен'],['yes','Подтверждён'],['not_found','Не найден'],['no','Клиент не пользуется']];
function appMark(channel,compact=false){
 const src=state.messengerIcons[channel],name=channelNames[channel];
 if(typeof src==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(src))return '<img class="messenger-logo'+(compact?' compact':'')+'" src="'+src+'" alt="'+h(name)+'" title="'+h(name)+'">';
 if(compact)return '<span class="messenger-mini '+channel+'" role="img" aria-label="'+h(name)+'" title="'+h(name)+'">'+(channel==='max'?'M':'<svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M22 3 2 11l8 3 3 8 9-19Z"/><path d="m10 14 8-7" fill="none" stroke="white" stroke-width="1.5"/></svg>')+'</span>';
 return '<span class="messenger-fallback '+channel+'">'+h(name)+'</span>';
}
function messengerBadges(){return '';}
function checkButtons(){return '';}
function dialButton(phone){
 const dial=C.dialNumber(phone);if(!dial)return '';
 return '<button type="button" class="dial-button" data-act="dial-client" data-phone="'+h(dial)+'" title="Позвонить клиенту" aria-label="'+h('Позвонить: '+phone)+'"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 11.2 19a19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3-8.6A2 2 0 0 1 4.2 2h3a2 2 0 0 1 2 1.7l.5 3.2a2 2 0 0 1-.6 2l-1.3 1.3a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2-.6l3.2.5a2 2 0 0 1 1.7 2.1Z"/></svg></button>';
}
function dialClient(dial){
 const ed=state.editor;
 if(!ed||!['orderView','orderEdit','estimateEdit'].includes(state.page)||ed.quickPending||ed.value.convertedOrderId)return;
 collectRecord();
 // Reject stale controls and never dial an arbitrary number submitted via a data attribute.
 if(!dial||!C.phoneList(ed.value.phone).some(p=>C.dialNumber(p)===dial)){notify('Проверьте номер клиента.');return;}
 try{
   if(typeof bridge?.dialPhone==='function')bridge.dialPhone(dial);
   else if(bridge)notify('Звонок доступен в новой Android-версии.');
   else window.location.href='tel:'+dial;
 }catch(e){notify('Не удалось открыть приложение телефона.');}
}
function messengerControls(phone,entries,scope){
 const status=C.messengerForPhone(entries,phone),key=C.phoneKey(phone);
 if(!key)return '';
 return '<div class="messenger-phone"><div class="phone-with-badges"><b>'+h(phone)+'</b>'+messengerBadges(entries,phone)+(scope==='record'?dialButton(phone):'')+'</div><div class="formgrid messenger-fields">'+C.MESSENGER_CHANNELS.map(ch=>'<label class="field"><span class="messenger-field-label">'+appMark(ch)+'</span><select data-messenger-scope="'+scope+'" data-messenger-phone="'+h(phone)+'" data-messenger-channel="'+ch+'">'+markerOptions.map(([k,label])=>'<option value="'+k+'"'+(status[ch]===k?' selected':'')+'>'+h(label)+'</option>').join('')+'</select></label>').join('')+'</div>'+checkButtons(phone)+'</div>';
}
function recordContactContent(o){
 return C.phoneList(o.phone).filter(p=>C.dialNumber(p)).map(p=>'<div class="compact-phone"><b>'+h(p)+'</b>'+dialButton(p)+'</div>').join('');
}
function clientContactContent(){return '';}
function refreshRecordContact(){
 if(!['orderEdit','estimateEdit'].includes(state.page)||!state.editor||state.editor.value.convertedOrderId)return;
 collectRecord();const target=$('#record-messengers');if(target)target.innerHTML=recordContactContent(state.editor.value);
}
function refreshClientContact(){
 if(state.page!=='clientEdit'||!state.editor)return;
 collectClient();const box=$('#client-messengers');if(box)box.innerHTML=clientContactContent(state.editor.value);
}
function markMessenger(scope,phone,channel,status){
 const ed=state.editor;if(!ed)return;
 try{
   if(scope==='record'&&['orders','estimates'].includes(ed.collection)){
     collectRecord();if(!C.phoneList(ed.value.phone).some(p=>C.phoneKey(p)===C.phoneKey(phone)))throw Error('Телефон изменился');
     ed.value.messengers=C.setMessenger(ed.value.messengers||[],phone,channel,status);ed.changed=true;refreshRecordContact();
   }else if(scope==='client'&&ed.collection==='clients'){
     collectClient();
     if(!C.phoneList(ed.value.phones).some(p=>C.phoneKey(p)===C.phoneKey(phone))){
       ed.value.phones=C.phoneList([...(ed.value.phones||[]),phone]);
       const el=$$('#client-form [name]').find(x=>x.name==='phonesText');if(el)el.value=ed.value.phones.join('\n');
     }
     ed.value.messengers=C.setMessenger(ed.value.messengers||[],phone,channel,status);ed.changed=true;refreshClientContact();
   }
 }catch(e){notify(e.message);}
}
function checkMessenger(channel,phone){
 if(!C.MESSENGER_CHANNELS.includes(channel)||!C.phoneKey(phone))return;
 if(bridge?.checkMessenger)bridge.checkMessenger(channel,C.phoneKey(phone));
 else notify('Проверка номера в мессенджере доступна в Android-версии. Здесь отметьте результат вручную.');
}
function vinResult(vin){return C.lookupVin(vin,state.data.clients,state.data.orders,state.data.estimates);}
function vinHint(v){
 if(!v.vin)return '<p class="muted small">По известному VIN приложение подставит автомобиль и код двигателя из нашей базы.</p>';
 if(!C.validVin(v.vin))return '<p class="muted small">VIN должен содержать 17 символов, без I, O и Q.</p>';
 const result=vinResult(v.vin);
 if(result.status==='not_found')return '<p class="muted small">VIN не найден в нашей базе. Для первой расшифровки нужен внешний VIN-каталог или ручной ввод.</p>';
 if(!result.candidates.length)return '<p class="muted small">VIN найден, но маркировка двигателя в записи отсутствует.</p>';
 return '<div class="vin-result '+(result.status==='conflict'?'vin-warning':'')+'"><b>'+(result.status==='conflict'?'Есть разные сведения об автомобиле. Выберите правильный вариант.':'VIN найден в нашей базе')+'</b>'+
 result.candidates.map((x,i)=>'<div class="vin-candidate"><span>'+h([x.car,x.engine].filter(Boolean).join(' · ')||'Данные автомобиля')+'<small>'+h(x.source)+'</small></span>'+((x.car&&x.car!==v.car)||(x.engine&&x.engine!==v.engine)?'<button class="btn light smallbtn" data-act="apply-vin-info" data-i="'+i+'">Подставить</button>':'')+'</div>').join('')+'<p class="muted small">Это ранее записанные сведения, не проверка заводского VIN. Фактический двигатель мог быть заменён.</p></div>';
}
function recordField(name){
 const form=state.page==='orderEdit'?'#order-form [name]':'#estimate-form [name]';
 return $$(form).find(x=>x.name===name);
}
function setRecordValue(name,value){
 state.editor.value[name]=value;const el=recordField(name);if(el)el.value=value;
}
function refreshRecordVin(input=null){
 if(!['orderEdit','estimateEdit'].includes(state.page)||!state.editor||state.editor.value.convertedOrderId)return;
 const ed=state.editor;collectRecord();const o=ed.value;
 const key=C.vinKey(o.vin);if(input){setRecordValue('vin',key);input.value=key;}
 const old=ed.vinAuto;if(old&&old.vin!==key){
   for(const name of ['car','engine'])if(old[name]&&o[name]===old[name])setRecordValue(name,'');
   ed.vinAuto=null;
 }
 if(input&&C.validVin(key)){
   const r=vinResult(key);
   if(r.status==='found'){
     const used=ed.vinAuto||{vin:key};
     for(const name of ['car','engine'])if(!o[name]&&r[name]){setRecordValue(name,r[name]);used[name]=r[name];}
     ed.vinAuto=used;
   }
 }
 const el=$('#record-vin-hint');if(el)el.innerHTML=vinHint(o);
}
function applyVinInfo(i){
 if(!state.editor)return;collectRecord();const o=state.editor.value,r=vinResult(o.vin),v=r.candidates[i];if(!v)return;
 if(((o.car&&v.car&&o.car!==v.car)||(o.engine&&v.engine&&o.engine!==v.engine))&&!confirm('Заменить введённые данные найденным вариантом?'))return;
 for(const name of ['car','engine'])if(v[name])setRecordValue(name,v[name]);
 state.editor.changed=true;refreshRecordVin();
}
function clientCarField(i,key){return $$('[data-client-car]').find(x=>Number(x.dataset.clientCar)===i&&x.dataset.field===key);}
function refreshClientVin(input){
 if(state.page!=='clientEdit'||!state.editor)return;
 const ed=state.editor;collectClient();const i=Number(input.dataset.clientCar),v=ed.value.vehicles[i];if(!v)return;
 const key=C.vinKey(v.vin);v.vin=key;input.value=key;
 ed.carVinAuto=ed.carVinAuto||{};
 const old=ed.carVinAuto[v.id];
 if(old&&old.vin!==key){
   for(const k of ['car','engine'])if(old[k]&&v[k]===old[k]){v[k]='';const el=clientCarField(i,k);if(el)el.value='';}
   delete ed.carVinAuto[v.id];
 }
 const r=vinResult(key);
 if(C.validVin(key)&&r.status==='found'){
   const used=ed.carVinAuto[v.id]||{vin:key};
   for(const k of ['car','engine'])if(!v[k]&&r[k]){v[k]=r[k];used[k]=r[k];const el=clientCarField(i,k);if(el)el.value=r[k];}
   ed.carVinAuto[v.id]=used;
 }
 const hint=$('#client-vin-hint-'+i);
 if(hint)hint.textContent=r.status==='found'?'VIN найден в нашей базе: '+[r.car,r.engine].filter(Boolean).join(' · '):r.status==='conflict'?'Есть противоречивые записи: проверьте двигатель вручную.':C.validVin(key)?'VIN не найден в нашей базе.':'Введите 17 символов VIN.';
}

function clientPicker(o){
 const c=o.clientId?projectedClient(o.clientId):null,all=projectedClients();
 const attached=c?'<div class="client-linked"><span class="muted small">Карточка клиента</span><b>'+h(c.name)+'</b><button class="btn light smallbtn" data-act="client-view" data-id="'+h(c.id)+'">Открыть</button><button class="btn light smallbtn" data-act="unlink-client">Сменить</button></div>':
 (o.clientId?'<p class="muted small">Связанная карточка ещё не загружена.</p>':'<p class="muted small">Если не выбрать клиента, при сохранении будет создана карточка или найдена существующая по имени и телефону.</p>');
 const phones=c?.phones||[],vehicles=c?.vehicles||[];
 return '<section class="card client-pick"><div class="card-title">Библиотека клиентов</div>'+attached+
 '<label class="field"><span>Найти клиента по имени, телефону или автомобилю</span><input id="client-lookup" autocomplete="off" placeholder="Например, Александр или Nissan" value=""></label>'+
 '<label class="field"><span>Выбрать карточку</span><select id="client-select"><option value="">Не выбрано</option>'+all.slice(0,200).map(x=>'<option value="'+h(x.id)+'"'+(x.id===o.clientId?' selected':'')+'>'+h(clientLabel(x))+'</option>').join('')+'</select></label>'+
 '<button class="btn secondary block" data-act="attach-client">Использовать данные клиента</button>'+
 (phones.length>1?'<label class="field"><span>Телефон из карточки</span><select id="client-phone"><option value="">Выбрать телефон</option>'+phones.map(p=>'<option value="'+h(p)+'">'+h(p)+'</option>').join('')+'</select></label><button class="btn light block smallbtn" data-act="use-client-phone">Подставить телефон</button>':'')+
 (vehicles.length?'<label class="field"><span>Автомобиль из истории клиента</span><select id="client-vehicle"><option value="">Выбрать автомобиль</option>'+vehicles.map((v,i)=>'<option value="'+i+'">'+h(vehicleLabel(v))+'</option>').join('')+'</select></label><button class="btn light block smallbtn" data-act="use-client-car">Подставить автомобиль</button>':'')+'</section>';
}
function collectRecord(){if(state.page==='orderEdit')collectOrder();else if(state.page==='estimateEdit')collectEstimate();}
function setRecordClient(id,replace=true){
 const ed=state.editor;if(!ed||!['orders','estimates'].includes(ed.collection))return;
 const c=projectedClient(id);if(!c){notify('Клиент не найден');return;}
 collectRecord();const o=ed.value;
 o.clientId=c.id;ed.vinAuto=null;
 if(replace){
   o.client=c.name;o.phone=c.phones[0]||'';
   // An explicit choice of a new contact must not retain another person's vehicle by accident.
   o.car='';o.engine='';o.vin='';
   if(c.vehicles.length===1){const v=c.vehicles[0];o.car=v.car;o.engine=v.engine;o.vin=v.vin;}
 }
 ed.changed=true;render();
}
function newForClient(id,estimate=false){
 if(!projectedClient(id)){notify('Клиент не найден');return;}
 if(estimate)openEstimate();else openOrder();
 setRecordClient(id,true);window.scrollTo(0,0);
}
function clientOrderLine(o,estimate=false,possible=false,clientId=''){
 const status=estimate?estimatePill(o):statusPill(o.status);
 return '<button class="order-card" data-act="'+(possible?'link-legacy':estimate?'open-estimate':'open-order')+'" data-id="'+h(o.id)+'"'+(possible?' data-client="'+h(clientId)+'"':'')+'><div class="status-line"><span class="muted">'+h(estimate?estNumber(o):number(o))+' · '+dateLabel(o.acceptedDate)+'</span>'+status+'</div><div class="order-title">'+h([o.car,o.engine].filter(Boolean).join(' · ')||o.detail)+'</div><div class="muted">'+h(o.client)+(o.phone?' · '+h(o.phone):'')+'</div><div class="statline"><span class="muted">'+(possible?'Открыть и привязать':estimate?'Предварительная стоимость':'Стоимость заказа')+'</span><b class="money">'+fmt(C.orderTotal(o))+'</b></div></button>';
}
function renderClients(){
 const all=projectedClients(),list=all.filter(c=>C.clientMatches(c,state.clientSearch));
 const unlinked=state.data.orders.filter(o=>!o.clientId).slice().sort((a,b)=>(b.number||0)-(a.number||0));
 const legacyEstimates=state.data.estimates.filter(o=>!o.clientId&&!o.convertedOrderId).slice().sort((a,b)=>(b.number||0)-(a.number||0));
 return heading('Клиенты','Контакты и история заказов','<button class="btn primary" data-act="new-client">＋ Клиент</button>')+orderTabs('clients')+cloudNotice()+
 '<input class="search" id="client-search" placeholder="Имя, телефон, автомобиль, VIN" value="'+h(state.clientSearch)+'" autocomplete="off"><div class="client-list-count">'+list.length+' из '+all.length+'</div>'+
 (list.length?list.map(c=>{const hist=C.clientHistory(c,state.data.orders,state.data.estimates);return '<button class="order-card client-card" data-act="client-view" data-id="'+h(c.id)+'"><div class="status-line"><span class="order-title">'+h(c.name)+'</span><span class="pill">'+hist.closed.length+' закрыто</span></div><div class="client-phone-list">'+(c.phones.length?c.phones.map(p=>'<span class="phone-with-badges">'+h(p)+messengerBadges(c.messengers,p)+'</span>').join(''):'<span class="muted">Телефон не указан</span>')+'</div><div class="client-cars">'+h(c.vehicles.slice(0,2).map(vehicleLabel).join('; ')||'Автомобили не указаны')+(c.vehicles.length>2?' +'+(c.vehicles.length-2):'')+'</div></button>';}).join(''):empty('♙',all.length?'Клиент не найден':'Клиентов пока нет',all.length?'Измените запрос поиска.':'Карточки создаются при сохранении заказа или вручную.','new-client','Добавить клиента'))+
 (!state.clientSearch&&(unlinked.length||legacyEstimates.length)?'<section class="legacy-section"><h2 class="finance-section-title">Заказы без карточки клиента</h2><p class="muted small">Старые записи не привязываются по одному имени. Откройте заказ и сохраните его — выберите существующую карточку или создайте новую.</p>'+unlinked.map(o=>clientOrderLine(o)).join('')+legacyEstimates.map(o=>clientOrderLine(o,true)).join('')+'</section>':'')+draftCards('clients');
}
function viewClient(id){
 if(state.editor&&state.editor.changed&&!confirm('Покинуть форму без сохранения изменений?'))return;
 if(!getItem('clients',id)){notify('Карточка клиента не найдена');return;}
 state.clientId=id;state.editor=null;state.page='clientView';render();window.scrollTo(0,0);
}
function renderClientView(){
 const c=projectedClient(state.clientId);if(!c)return empty('!','Клиент не найден','Вернитесь в библиотеку клиентов.');
 const hist=C.clientHistory(c,state.data.orders,state.data.estimates);
 const list=(title,arr,kind='order')=>'<section><h2 class="finance-section-title">'+h(title)+'</h2>'+(arr.length?arr.map(o=>clientOrderLine(o,kind==='estimate',kind==='possible',c.id)).join(''):'<p class="muted">Нет записей</p>')+'</section>';
 return '<button class="nav-back" data-act="nav" data-page="clients">Клиенты</button>'+heading(c.name,'Карточка клиента','<button class="btn secondary" data-act="edit-client" data-id="'+h(c.id)+'">Изменить</button>')+
 '<div class="vstack"><section class="card"><div class="card-title">Телефоны</div>'+ (c.phones.length?c.phones.map(p=>'<div class="contact-phone-row"><div class="phone-with-badges"><b>'+h(p)+'</b>'+messengerBadges(c.messengers,p)+'</div><span class="muted small">'+((getItem('clients',c.id).phones||[]).some(x=>(C.phoneKey(x)||C.normalizeName(x))===(C.phoneKey(p)||C.normalizeName(p)))?'В карточке':'Из истории заказов')+'</span>'+checkButtons(p)+'</div>').join(''):'<p class="muted">Телефоны не указаны</p>')+
 '<div class="divider"></div><div class="card-title">Автомобили</div>'+(c.vehicles.length?c.vehicles.map(v=>'<div class="client-vehicle-row"><b>'+h(v.car||'Автомобиль')+'</b><p class="muted">'+h([v.engine,v.vin].filter(Boolean).join(' · ')||'')+'</p></div>').join(''):'<p class="muted">Автомобили не указаны</p>')+(c.notes?'<div class="divider"></div><div class="card-title">Внутренние заметки</div><p class="preserve-notes">'+h(c.notes)+'</p>':'')+'</section>'+
 '<div class="toolbar"><button class="btn primary grow" data-act="client-new-order" data-id="'+h(c.id)+'">＋ Рабочий заказ</button><button class="btn secondary grow" data-act="client-new-estimate" data-id="'+h(c.id)+'">＋ Предварительный</button></div>'+
 list('Закрытые заказ-наряды (выданные)',hist.closed)+
 list('Текущие заказы',hist.active)+
 (hist.estimates.length?list('Предварительные заказ-наряды',hist.estimates,'estimate'):'')+
 (hist.cancelled.length?list('Отменённые заказ-наряды',hist.cancelled):'')+
 (hist.possible.length?'<section>'+banner('Возможное совпадение по телефону. Проверьте владельца до привязки.')+list('Старые заказы без подтверждённой связи',hist.possible,'possible')+'</section>':'')+
 '</div>';
}
function openClient(id,draft=null){
 const existing=id?getItem('clients',id):null;
 if(id&&!existing&&!draft){notify('Клиент не найден');return;}
 state.editor={collection:'clients',value:draft?clone(draft.value):existing?clone(existing):C.blankClient(),base:existing?clone(existing):null,changed:!!draft,draft,conflict:!!draft&&!!existing&&(draft.value.revision!==existing.revision+1||draft.status==='conflict')};
 state.page='clientEdit';render();window.scrollTo(0,0);
}
function renderClientEditor(){
 const ed=state.editor,c=ed.value;
 const vehicles=(c.vehicles||[]).map((v,i)=>'<div class="line-item"><div class="row between"><b>Автомобиль '+(i+1)+'</b><button class="iconbtn" data-act="client-remove-car" data-i="'+i+'" aria-label="Убрать автомобиль">×</button></div><div class="formgrid">'+[['car','Автомобиль'],['engine','Двигатель'],['vin','VIN']].map(([key,label])=>'<label class="field full"><span>'+label+'</span><input data-client-car="'+i+'" data-field="'+key+'" value="'+h(v[key]||'')+'"'+(key==='vin'?' maxlength="24" autocapitalize="characters"':'')+'></label>').join('')+'</div><p class="muted small" id="client-vin-hint-'+i+'">'+(v.vin?'VIN: сведения подставляются из нашей базы при вводе.':'')+'</p></div>').join('');
 return '<button class="nav-back" data-act="nav" data-page="clients">Клиенты</button>'+heading(ed.base?'Редактировать клиента':'Новый клиент','Контактные данные')+
 (ed.conflict?banner('Карточка обновлена на другом устройстве. Сверьте изменения.','bad')+'<div class="toolbar"><button class="btn secondary" data-act="reload-current">Облачная версия</button><button class="btn danger" data-act="rebase">Сверил — использовать черновик</button></div>':'')+
 '<div class="vstack"><section class="card"><div class="formgrid" id="client-form">'+field('name','Имя / организация *',c.name,{full:true})+field('phonesText','Телефоны (каждый с новой строки)',(c.phones||[]).join('\n'),{type:'textarea',full:true,placeholder:'+7 ...'})+'<div class="field full" id="client-messengers">'+clientContactContent(c)+'</div>'+field('notes','Внутренние заметки',c.notes,{type:'textarea',full:true})+'</div></section>'+
 '<section class="card"><div class="card-title">Автомобили клиента</div>'+(vehicles||'<p class="muted">Автомобили пока не добавлены</p>')+'<button class="btn secondary block" data-act="client-add-car">＋ Добавить автомобиль</button></section>'+
 '<button class="btn primary block" data-act="save-client"'+(ed.conflict?' disabled':'')+'>Сохранить клиента</button></div>';
}
function collectClient(){
 if(state.page!=='clientEdit'||!state.editor)return;
 const c=state.editor.value;
 $$('#client-form [name]').forEach(x=>{if(x.name==='phonesText')c.phones=C.phoneList(x.value);else c[x.name]=x.value;});
 $$('[data-client-car]').forEach(x=>{const v=c.vehicles[Number(x.dataset.clientCar)];if(v)v[x.dataset.field]=x.value;});
}
function prepareClientLink(v,ed){
 const all=projectedClients();
 if(v.clientId){
   const existing=getItem('clients',v.clientId);
   if(existing)return null;
   // Same stable id for retry of a local/cloud transaction that did not confirm.
   if(ed.draft?.newClient?.id===v.clientId)return C.validateClient({...C.clientFromRecord(v,v.clientId),createdAt:ed.draft.newClient.createdAt});
   throw Error('Связанная карточка клиента не загружена. Проверьте синхронизацию или смените клиента.');
 }
 if(state.mode==='cloud'&&(!state.meta.clients||state.meta.clients.fromCache)&&!state.data.clients.length)throw Error('Дождитесь загрузки библиотеки клиентов из облака.');
 const same=C.matchClient(v,all);
 if(same){v.clientId=same.id;return null;}
 const candidates=C.phoneCandidates(v,all);
 if(candidates.length&&!confirm('В библиотеке уже есть клиент с таким телефоном, но имя или совпадение неоднозначно. Создать отдельную карточку? Для привязки к существующей выберите её в списке.'))throw Error('Выберите существующего клиента в библиотеке.');
 // Record a new contact together with the actual order (same storage save / cloud transaction).
 const created=C.clientFromRecord(v);
 v.clientId=created.id;return created;
}

function saveEditor(col,stay=false,issued=false){
 const ed=state.editor;if(!ed||ed.collection!==col||ed.quickPending)return;
 if(ed.conflict){notify('Сначала разрешите конфликт версий.');return;}
 try{
  let v=clone(ed.value);
  if(col==='orders'){collectOrder();v=clone(applyWorkStatus(ed.value));if(v.status==='Выдан'&&ed.base?.status!=='Выдан'&&ed.draft?.value?.status!=='Выдан'&&!issued)throw Error('Сохраните готовый заказ и выдайте его через кнопку с оплатой.');if(C.isDone(v)&&!v.completedDate&&(!ed.base||!C.isDone(ed.base)))v.completedDate=C.localDay();v=C.validateOrder(v);}
  else if(col==='estimates'){collectEstimate();v=C.validateEstimate(clone(ed.value));}
  else if(col==='priceItems'){collectPrice();C.title(ed.value.category,'Категория услуги');v=C.validatePrice(clone(ed.value));}
  else if(col==='clients'){collectClient();v=C.validateClient(clone(ed.value));}
  else {collectExpense();v=C.validateExpense(clone(ed.value));if(v.date>C.localDay())throw Error('Укажите дату не позже сегодня');
    if(state.mode==='cloud'&&[v,ed.base].filter(Boolean).some(e=>['contribution','contributionReturn'].includes(C.expenseKind(e)))&&(!state.meta.expenses||state.meta.expenses.fromCache||state.meta.expenses.pending||state.errors.expenses||Object.values(state.drafts).some(d=>d.collection==='expenses'&&d.status==='pending')))throw Error('Дождитесь полной синхронизации финансовых операций перед изменением взносов и возвратов.');
    const affected=[v,ed.base].filter(Boolean).map(e=>C.expenseKind(e)==='obligation'?e.id:C.isLoanPayment(e)?e.loanId:null).filter(Boolean);C.validateExpenseRelations([...state.data.expenses.filter(e=>e.id!==v.id),v],true,affected);}
  const actual=getItem(col,v.id);
  if(col==='estimates'&&actual?.convertedOrderId)throw Error('Смета уже преобразована. Откройте рабочий заказ.');
  if(ed.base&&actual&&actual.revision!==ed.base.revision){
    ed.conflict=true;ed.value=v;if(col==='orders')state.page='orderEdit';
    state.drafts[idKey(col,v.id)]={collection:col,value:C.evolve(ed.base,v),status:'conflict',newClient:ed.draft?.newClient||null,message:'Версия изменилась'};
    persistDrafts();render();notify('Другой телефон изменил запись. Черновик сохранён.');return;
  }
  if(ed.base&&!actual){throw Error('Облачная запись пока не загружена. Проверьте подключение.');}
  if(!ed.base&&actual){throw Error('Запись уже существует. Откройте её из списка.');}
  v=ed.base?C.evolve(ed.base,v):{...v,revision:1,updatedAt:C.timestamp()};
  if(['orders','estimates'].includes(col)&&ed.base)v.number=ed.base.number;
  const newClient=['orders','estimates'].includes(col)?prepareClientLink(v,ed):null;
  const key=idKey(col,v.id);
  if(state.mode==='local'){
    const priorData=clone(state.data),priorCounter=state.counter,priorEstimateCounter=state.estimateCounter;
    if(col==='orders'&&!ed.base)v.number=++state.counter;
    if(col==='estimates'&&!ed.base)v.number=++state.estimateCounter;
    if(newClient)state.data.clients.push(newClient);
    const a=state.data[col];const i=a.findIndex(x=>x.id===v.id);
    if(i>=0)a[i]=v;else a.push(v);
    if(!localSave()){state.data=priorData;state.counter=priorCounter;state.estimateCounter=priorEstimateCounter;throw Error('Сохранение на устройстве не выполнено.');}
    delete state.drafts[key];persistDrafts();notify('Сохранено локально');
  }else{
    if(!state.account)throw Error('Войдите через Google');
    if(state.sending.has(key)||state.drafts[key]?.status==='pending'){notify('Запись уже отправляется. Дождитесь подтверждения.');return;}
    state.drafts[key]={collection:col,value:v,status:'pending',newOrder:['orders','estimates'].includes(col)&&!ed.base,newClient,message:''};
    if(!persistDrafts()){delete state.drafts[key];throw Error('Не удалось сохранить безопасный черновик.');}
    state.sending.add(key);
    bridge.saveEntity(col,v.id,JSON.stringify(v),['orders','estimates'].includes(col)&&!ed.base,newClient?JSON.stringify(newClient):'');
    notify('Черновик сохранён, ожидаем подтверждение облака');
  }
  if(col==='orders'){
    const fromEditor=state.page==='orderEdit';state.page='orderView';
    if(state.mode==='local')state.editor={collection:'orders',value:C.materializeChecklist(clone(v)),base:clone(v),changed:false,draft:null,conflict:false};
    else state.editor={...ed,value:v,changed:false,quickPending:{key,revision:v.revision,updatedAt:v.updatedAt}};
    render();if(fromEditor)window.scrollTo(0,0);return true;
  }
  if(col==='clients')state.clientSearch='';
  state.editor=null;state.page=col==='orders'?'orders':col==='estimates'?'estimates':col==='priceItems'?'price':col==='clients'?'clients':'finance';render();window.scrollTo(0,0);return true;
 }catch(e){notify(e.message||'Не удалось сохранить');}
}
function openDraft(key){
 const d=state.drafts[key];if(!d)return;
 if(d.status==='pending'){notify('Запись ожидает подтверждения. Если она не будет принята, черновик можно открыть после ошибки.');return;}
 if(d.collection==='orders')openOrder(d.value.id,d);
 else if(d.collection==='estimates')openEstimate(d.value.id,d);
 else if(d.collection==='priceItems')openPrice(d.value.id,d);
 else if(d.collection==='clients')openClient(d.value.id,d);
 else openExpense(d.value.id,d);
}
function loadDefaults(){
 const items=C.defaultPrices();
 if(state.mode==='local'){const existing=new Set(state.data.priceItems.map(p=>p.id));state.data.priceItems.push(...items.filter(p=>!existing.has(p.id)));localSave();render();notify('Стартовый прайс загружен');}
 else {bridge.seedPrices(JSON.stringify(items));notify('Создаём стартовый прайс…');}
}
function backup(){
 const payload=JSON.stringify({schemaVersion:BACKUP_SCHEMA,exportedAt:C.timestamp(),mode:state.mode,managerPhone:managerPhone(),orders:state.data.orders,estimates:state.data.estimates,clients:state.data.clients,priceItems:state.data.priceItems,expenses:state.data.expenses,drafts:state.drafts},null,2);
 if(bridge)bridge.exportBackup(payload);else if(previewBridge)previewBridge.beginExport(payload);else{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([payload],{type:'application/json'}));a.download='GBC_CEH_backup_'+C.localDay()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);}
}
function restoreLocalBackup(raw){
 if(state.mode!=='local'){notify('Восстановление доступно только в локальном режиме.');return;}
 try{
   const data=JSON.parse(raw);
   if(!data||![C.SCHEMA,BACKUP_SCHEMA].includes(data.schemaVersion)||data.mode!=='local')throw Error('Это не резервная копия локальной базы ГБЦ ЦЕХ.');
   const cols=['orders','estimates','clients','priceItems','expenses'];
   const next={schemaVersion:C.SCHEMA,counter:0,estimateCounter:0};
   for(const col of cols){
     const rows=data[col];if(!Array.isArray(rows)||rows.length>20000)throw Error('Неверные данные: '+col);
     const ids=new Set(),numbers=new Set();
     for(const r of rows){
       if(!r||typeof r.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(r.id)||ids.has(r.id)||!Number.isInteger(r.revision)||r.revision<1)throw Error('Неверная или повторная запись: '+col);
       ids.add(r.id);
       if(['orders','estimates'].includes(col)){
         if(!Number.isSafeInteger(r.number)||r.number<1||numbers.has(r.number))throw Error('Неверный номер заказа');
         numbers.add(r.number);
         if(col==='orders')C.validateOrder(r);else C.validateEstimate({...r,convertedOrderId:null});
       }else if(col==='clients')C.validateClient(r);
       else if(col==='priceItems')C.validatePrice(r);
       else C.validateExpense(r);
     }
     next[col]=rows;
   }
   C.validateExpenseRelations(next.expenses,true);
   next.counter=Math.max(0,...next.orders.map(o=>o.number));
   next.estimateCounter=Math.max(0,...next.estimates.map(o=>o.number));
   if(!confirm('Восстановить '+next.orders.length+' заказов, '+next.estimates.length+' смет и '+next.clients.length+' клиентов? Текущая локальная база будет заменена.'))return;
   const old=parseStorage(KEY,null);
   if(old&&!putStorage(KEY+'.beforeRestore',old))throw Error('Не удалось создать копию текущей базы.');
   if(!putStorage(KEY,next))throw Error('Не удалось сохранить восстановленную базу.');
   if(data.managerPhone&&C.dialNumber(data.managerPhone))putStorage('gbc.ceh.manager.phone',C.dialNumber(data.managerPhone));
   // Current local drafts stay separate. Full saved records are restored; no queued cloud writes are imported.
   state.editor=null;state.page='orders';openLocal();notify('База восстановлена.');
 }catch(e){notify('Не удалось восстановить: '+e.message);}
}
function refreshOrdersSearch(){const input=$('#order-search');const pos=input.selectionStart;const text=input.value;render();const e=$('#order-search');if(e){e.focus();e.setSelectionRange(pos,pos);e.value=text;}}
function refreshPricesSearch(){const input=$('#price-search');const pos=input.selectionStart;const text=input.value;render();const e=$('#price-search');if(e){e.focus();e.setSelectionRange(pos,pos);e.value=text;}}
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.id==='issue-amount'){updateIssuePayment(t.value);return;}
 if(state.editor&&['orderEdit','estimateEdit'].includes(state.page)&&t.name==='phone'){state.editor.changed=true;refreshRecordContact();return;}
 if(state.editor&&['orderEdit','estimateEdit'].includes(state.page)&&t.name==='vin'){state.editor.changed=true;refreshRecordVin(t);return;}
 if(state.editor&&['orderEdit','estimateEdit'].includes(state.page)&&['engine','car'].includes(t.name)){state.editor.changed=true;refreshRecordVin();return;}
 if(state.page==='clientEdit'&&t.name==='phonesText'){state.editor.changed=true;refreshClientContact();return;}
 if(state.page==='clientEdit'&&t.dataset?.clientCar!==undefined&&t.dataset.field==='vin'){state.editor.changed=true;refreshClientVin(t);return;}

 if(t.id==='order-search'){state.search=t.value;refreshOrdersSearch();return;}
 if(t.id==='price-search'){state.priceSearch=t.value;refreshPricesSearch();return;}
 if(t.id==='client-search'){state.clientSearch=t.value;const pos=t.selectionStart;render();const e=$('#client-search');if(e){e.focus?.();e.setSelectionRange?.(pos,pos);}return;}
 if(t.id==='client-lookup'){const q=t.value;const select=$('#client-select');if(select){select.innerHTML='<option value="">Не выбрано</option>'+projectedClients().filter(x=>C.clientMatches(x,q)).slice(0,200).map(x=>'<option value="'+h(x.id)+'">'+h(clientLabel(x))+'</option>').join('');}return;}
 if(state.editor){state.editor.changed=true;if(state.page==='orderEdit')refreshTotals();else if(state.page==='estimateEdit')refreshEstimateTotals();}
});
document.addEventListener('change',e=>{
 const t=e.target;
 if(state.page==='expenseEdit'&&state.editor&&(t.id==='expense-category'||(C.expenseKind(state.editor.value)==='contributionReturn'&&['partner','date'].includes(t.name)))){
   state.editor.changed=true;collectExpense();
   if(t.id==='expense-category'&&t.value===C.CONTRIBUTION_RETURN_CATEGORY&&!state.editor.base){state.editor.value.kind='contributionReturn';state.editor.value.partner=C.PARTNERS.includes(state.editor.value.partner)?state.editor.value.partner:'Виктор';if(state.financeView!=='operations')state.financeView='cash';}
   render();return;
 }
 if(state.page==='priceEdit'&&state.editor&&t.id==='price-category'){
   state.editor.changed=true;const custom=$('#price-custom-category');
   if(custom)custom.hidden=t.value!=='';
   if(t.value==='')$('#price-category-custom')?.focus?.();
   return;
 }
 if(t.id==='issue-amount'){updateIssuePayment(t.value);return;}
 if(state.page==='orderEdit'&&state.editor&&!state.editor.quickPending&&t.name==='status'){state.editor.changed=true;collectOrder();render();return;}
 if(t.dataset?.messengerScope){markMessenger(t.dataset.messengerScope,t.dataset.messengerPhone,t.dataset.messengerChannel,t.value);return;}
 if(state.editor&&['orderEdit','estimateEdit'].includes(state.page)&&t.name==='vin'){state.editor.changed=true;refreshRecordVin(t);return;}
 if(state.editor&&['orderEdit','estimateEdit'].includes(state.page)&&t.name==='phone'){state.editor.changed=true;refreshRecordContact();return;}
 if(state.page==='clientEdit'&&t.name==='phonesText'){state.editor.changed=true;refreshClientContact();return;}
 if(state.page==='clientEdit'&&t.dataset?.clientCar!==undefined&&t.dataset.field==='vin'){state.editor.changed=true;refreshClientVin(t);return;}

 if(t.id==='report-from'){state.reportFrom=t.value;state.reportPreset='custom';render();}
 else if(t.id==='report-to'){state.reportTo=t.value;state.reportPreset='custom';render();}
 else if(state.editor){state.editor.changed=true;if(state.page==='orderEdit')refreshTotals();else if(state.page==='estimateEdit')refreshEstimateTotals();}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const d=b.dataset;
 if(state.issuePayment&&!['confirm-issue','cancel-issue'].includes(d.act))return;
 switch(d.act){
 case 'nav':go(d.page);break;
 case 'login':bridge?.login();break;
 case 'logout':if(confirm('Выйти из Google-аккаунта на этом телефоне?'))bridge?.logout();break;
 case 'new-order':openOrder();break;
 case 'toggle-work':toggleWorkInEditor(+d.i);break;
 case 'check-messenger':checkMessenger(d.channel,d.phone);break;
 case 'dial-client':dialClient(d.phone);break;
 case 'apply-vin-info':applyVinInfo(+d.i);break;
 case 'client-view':viewClient(d.id);break;
 case 'new-client':openClient();break;
 case 'edit-client':openClient(d.id);break;
 case 'save-client':saveEditor('clients');break;
 case 'client-add-car':collectClient();state.editor.value.vehicles.push({id:C.uid(),car:'',engine:'',vin:''});state.editor.changed=true;render();break;
 case 'client-remove-car':collectClient();state.editor.value.vehicles.splice(+d.i,1);state.editor.changed=true;render();break;
 case 'client-new-order':newForClient(d.id,false);break;
 case 'client-new-estimate':newForClient(d.id,true);break;
 case 'attach-client':{const id=$('#client-select')?.value;if(!id){notify('Выберите клиента');break;}if(!confirm('Подставить контакт и автомобиль из выбранной карточки?'))break;setRecordClient(id,true);break;}
 case 'unlink-client':{collectRecord();if(confirm('Снять привязку к этой карточке? При сохранении будет подобран или создан клиент.')){state.editor.value.clientId=null;state.editor.changed=true;render();}break;}
 case 'use-client-phone':{collectRecord();const phone=$('#client-phone')?.value;if(phone){state.editor.value.phone=phone;state.editor.changed=true;render();}break;}
 case 'use-client-car':{collectRecord();const value=$('#client-vehicle')?.value,c=projectedClient(state.editor.value.clientId);if(value!==''&&value!=null&&c?.vehicles[+value]){const v=c.vehicles[+value];Object.assign(state.editor.value,{car:v.car,engine:v.engine,vin:v.vin});state.editor.vinAuto=null;state.editor.changed=true;render();}break;}
 case 'link-legacy':{const record=getItem('orders',d.id);if(!record||record.clientId||!projectedClient(d.client)){notify('Запись уже привязана или недоступна');break;}if(confirm('Привязать этот старый заказ к выбранному клиенту? Реквизиты самого заказа сохранятся.')){openOrder(d.id,null,true);setRecordClient(d.client,false);notify('Нажмите «Сохранить заказ» для подтверждения связи.');}break;}
 case 'new-estimate':openEstimate();break;
 case 'open-estimate':openEstimate(d.id);break;
 case 'save-estimate':saveEditor('estimates');break;
 case 'estimate-add-service':{collectEstimate();const p=getItem('priceItems',$('#estimate-service-select').value);if(!p){notify('Сначала выберите услугу');break;}state.editor.value.lines.push({...C.snapshotLine(p),kind:'work'});state.editor.changed=true;render();break;}
 case 'estimate-custom':estimateCustom(d.kind);break;
 case 'estimate-remove':collectEstimate();state.editor.value.lines.splice(+d.i,1);state.editor.changed=true;render();break;
 case 'print-estimate':{if(state.editor.changed){notify('Сначала сохраните изменения и дождитесь подтверждения.');break;}state.estimateId=state.editor.value.id;state.editor=null;state.page='estimatePrint';render();window.scrollTo(0,0);break;}
 case 'estimate-pdf':outputEstimate(d.target);break;
 case 'convert-estimate':convertEstimate();break;
 case 'open-converted':openOrder(d.id);break;
 case 'open-order':case 'back-order':openOrder(d.id);break;
 case 'cancel-order-edit':{const ed=state.editor;if(ed?.base&&(!ed.changed||confirm('Отменить несохранённые изменения?')))openOrder(ed.base.id);break;}
 case 'edit-order':{if(!state.drafts[idKey('orders',d.id)])openOrder(d.id,null,true);break;}
 case 'quick-add-part':quickPart();break;
 case 'issue-order':startIssuePayment();break;
 case 'cancel-issue':cancelIssuePayment();break;
 case 'confirm-issue':confirmIssuePayment();break;
 case 'filter':state.filter=d.filter;render();break;
 case 'add-service':{collectOrder();const p=getItem('priceItems',$('#service-select').value);if(!p){notify('Сначала выберите услугу');break;}state.editor.value.lines.push({...C.snapshotLine(p),workDone:false});state.editor.changed=true;render();break;}
 case 'add-custom':customDialog(d.kind);break;
 case 'classify-line':{collectOrder();const l=state.editor.value.lines[+d.i];if(l&&C.lineKind(l)==='unknown'){l.kind=d.kind==='part'?'part':'work';if(l.kind==='part')l.purchasePrice=null;else l.workDone=false;state.editor.changed=true;render();}break;}
 case 'report-period':{const range=C.periodRange(d.period);state.reportFrom=range.from;state.reportTo=range.to;state.reportPreset=d.period;render();break;}
 case 'report-basis':state.reportBasis=d.basis==='accepted'?'accepted':'completed';render();break;
 case 'finance-view':state.financeView=['cash','operations'].includes(d.view)?d.view:'analysis';if(d.view==='operations'){state.operationFilter=d.filter||'all';state.operationScope='all';}render();window.scrollTo(0,0);break;
 case 'operation-filter':if(['all','shared','contribution','contributionReturn','withdrawal','obligation','fund'].includes(d.filter))state.operationFilter=d.filter;render();break;
 case 'operation-scope':state.operationScope=d.scope==='period'?'period':'all';render();break;
 case 'finance-report':openFinanceReport();break;
 case 'finance-pdf':outputFinanceReport(d.target);break;
 case 'remove-line':collectOrder();state.editor.value.lines.splice(+d.i,1);state.editor.changed=true;render();break;
 case 'add-money':collectOrder();state.editor.value[d.kind].push({id:C.uid(),date:C.localDay(),createdAt:C.timestamp(),amount:0,note:'',...(d.kind==='costs'?{category:'Прочее'}:{})});state.editor.changed=true;render();break;
 case 'remove-money':collectOrder();state.editor.value[d.kind].splice(+d.i,1);state.editor.changed=true;render();break;
 case 'save-order':saveEditor('orders');break;
 case 'new-price':openPrice();break;
 case 'open-price':openPrice(d.id);break;
 case 'load-defaults':loadDefaults();break;
 case 'save-price':saveEditor('priceItems');break;
 case 'new-expense':openExpense();break;
 case 'new-withdrawal':openExpense(null,null,'withdrawal',d.partner);break;
 case 'new-contribution':openExpense(null,null,'contribution',d.partner||'Виктор');break;
 case 'new-contribution-return':openExpense(null,null,'contributionReturn',d.partner||'Виктор',C.CONTRIBUTION_RETURN_CATEGORY);break;
 case 'new-fund-in':openExpense(null,null,'fundIn');break;
 case 'new-fund-out':openExpense(null,null,'fundOut');break;
 case 'new-obligation':openExpense(null,null,'obligation');break;
 case 'new-loan-payment':openExpense(null,null,'shared','Виктор',C.LOAN_CATEGORY,d.id);break;
 case 'open-expense':openExpense(d.id);break;
 case 'save-expense':saveEditor('expenses');break;
 case 'open-draft':openDraft(d.key);break;
 case 'reload-current':{const ed=state.editor;if(ed.collection==='orders')openOrder(ed.value.id);else if(ed.collection==='estimates')openEstimate(ed.value.id);else if(ed.collection==='priceItems')openPrice(ed.value.id);else if(ed.collection==='clients')openClient(ed.value.id);else openExpense(ed.value.id);break;}
 case 'rebase':{collectOrder();collectEstimate();collectPrice();collectExpense();collectClient();const ed=state.editor,latest=getItem(ed.collection,ed.value.id);if(!latest){notify('Облачная версия ещё не загружена');break;}if(!confirm('Сохранение черновика заменит облачные поля записи. Вы проверили все изменения?'))break;ed.base=clone(latest);if(['orders','estimates'].includes(ed.collection))ed.value.number=latest.number;ed.conflict=false;ed.changed=true;render();break;}
 case 'print-order':{if(!state.editor||state.editor.changed){notify('Сначала сохраните изменения и дождитесь подтверждения.');break;}state.printId=state.editor.value.id;state.editor=null;state.page='print';render();window.scrollTo(0,0);break;}
 case 'do-print':if(bridge)bridge.printOrder('ГБЦ ЦЕХ — '+number(getItem('orders',state.printId)));else if(previewBridge)previewBridge.printOrder('ГБЦ ЦЕХ — '+number(getItem('orders',state.printId)));else window.print();break;
 case 'share-menu':shareMenu(d.kind,d.id);break;
 case 'document-pdf':outputDocument(d.kind,d.id,d.target);break;
 case 'restore-backup':if(state.mode==='local'&&bridge?.importBackup)bridge.importBackup();else notify('Восстановление файла доступно в локальной Android-версии.');break;
 case 'import-cloud-backup':if(state.mode==='cloud'&&state.account&&bridge?.importCloudBackup)bridge.importCloudBackup();break;
 case 'backup':backup();break;
 default:break;
 }
});
function onEvent(raw){
 let e;try{e=JSON.parse(raw);}catch{return;}
 if(e.type==='backupImport'){restoreLocalBackup(e.payload);return;}
 if(e.type==='messengerIcons'){
   state.messengerIcons=e.icons||{};
   if(state.page==='orderEdit'||state.page==='estimateEdit')refreshRecordContact();
   else if(state.page==='clientEdit')refreshClientContact();
   else if(!state.editor)render();
   return;
 }
 if(e.type==='mode'&&!e.configured){openLocal();return;}
 if(e.type==='account'){state.issuePayment=null;state.financeReport=null;
   state.mode='cloud';state.account=e.signedIn?{uid:e.uid,email:e.email,name:e.name}:null;
   state.data={orders:[],estimates:[],clients:[],priceItems:[],expenses:[]};state.meta={};state.errors={};state.sending=new Set();state.converting=new Set();state.editor=null;state.clientId=null;state.clientSearch='';state.page='orders';state.drafts=state.account?parseStorage(draftKey(),{}):{};render();return;
 }
 if(e.type==='snapshot'){
   const col=e.collection;if(!Object.hasOwn(state.data,col))return;
   state.data[col]=e.items||[];state.meta[col]={fromCache:e.fromCache,pending:e.pending};delete state.errors[col];
   if(!e.fromCache&&!e.pending){
     let dirty=false;
     Object.entries(state.drafts).filter(([,d])=>d.collection===col).forEach(([k,d])=>{
       const item=getItem(col,d.value.id);
       if(item&&item.revision===d.value.revision&&item.updatedAt===d.value.updatedAt){delete state.drafts[k];dirty=true;}
       else if(item&&item.revision>=d.value.revision&&!state.sending.has(k)){d.status='conflict';d.message='Другой телефон сохранил запись';dirty=true;}
       else if(d.status==='pending'&&!state.sending.has(k)&&(!item||item.revision<d.value.revision)){d.status='retry';d.message='Не подтверждено сервером; проверьте и повторите';dirty=true;}
     });if(dirty)persistDrafts();
   }
   if(!finishQuickIfConfirmed()){if(state.page==='orderView'&&state.editor&&!state.editor.changed&&!state.editor.quickPending&&col==='orders'){const fresh=getItem('orders',state.editor.value.id);if(fresh){if(state.issuePayment&&fresh.revision!==state.issuePayment.revision){state.issuePayment=null;notify('Заказ изменён. Проверьте остаток перед выдачей.');}state.editor.value=C.materializeChecklist(clone(fresh));state.editor.base=clone(fresh);}render();}else if(state.editor)renderHeader();else render();}return;
 }
 if(e.type==='conversionOk'){state.converting.delete(e.id);notify('Рабочий заказ создан');if(!state.editor)render();else renderHeader();return;}
 if(e.type==='conversionError'){state.converting.delete(e.id);notify(e.message);if(!state.editor)render();else renderHeader();return;}
 if(e.type==='writePending'){renderHeader();return;}
 if(e.type==='writeOk'){const k=idKey(e.collection,e.id);state.sending.delete(k);delete state.drafts[k];persistDrafts();notify(e.number?'Заказ № '+String(e.number).padStart(4,'0')+' сохранён в облаке':'Сохранено в облаке');if(!finishQuickIfConfirmed()){if(!state.editor)render();else renderHeader();}return;}
 if(e.type==='writeError'){const k=idKey(e.collection,e.id);state.sending.delete(k);if(state.drafts[k]){state.drafts[k].status='retry';state.drafts[k].message=e.message;persistDrafts();}notify(e.message);if(state.editor?.quickPending?.key===k&&state.drafts[k]){openOrder(e.id,state.drafts[k]);}else if(!state.editor)render();else renderHeader();return;}
 if(e.type==='syncError'){state.errors[e.collection]=e.message;renderHeader();notify(e.message);return;}
 if(e.type==='seedOk'){notify('Стартовый прайс сохранён в облаке');return;}
 if(e.type==='error'||e.type==='notice')notify(e.message);
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&state.issuePayment)cancelIssuePayment();});
window.GBCNative={onEvent,back(){if(state.issuePayment){cancelIssuePayment();return;}if(state.page==='financeReport')go('finance');else if(state.page==='print')openOrder(state.printId);else if(state.page==='estimatePrint')openEstimate(state.estimateId);else if(state.page==='orderEdit'&&state.editor?.base){if(!state.editor.changed||confirm('Отменить несохранённые изменения?'))openOrder(state.editor.base.id);}else if(state.page==='estimateEdit')go('estimates');else if(['clientView','clientEdit'].includes(state.page))go('clients');else if(state.page!=='orders')go('orders');else if(previewBridge)previewBridge.closeCourse();}};
if(bridge){render();bridge.ready();}else openLocal();
})();

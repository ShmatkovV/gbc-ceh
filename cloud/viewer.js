/* Partner dashboard. Rendering and filtering only; no editable business records. */
(function(root){
'use strict';
const C=root.GBC,bridge=root.GBCViewerBridge;
const cols=['orders','estimates','clients','priceItems','expenses'];
const fresh=()=>Object.fromEntries(cols.map(k=>[k,[]]));
const state={account:null,loading:true,page:'orders',tab:'orders',filter:'all',search:'',detail:null,data:fresh(),meta:{},error:'',period:'all',from:'',to:'',basis:'completed',financeTab:'summary'};
const h=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const fmt=n=>n===null?'Не рассчитано':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n||0)+' ₽';
const day=d=>d?String(d).slice(0,10).split('-').reverse().join('.'):'—';
const number=(o,est=false)=>o.number?(est?'№ П-':'№ ')+String(o.number).padStart(est?3:4,'0'):'Без номера';
const title=(t,sub='')=>'<div class="section-head"><div class="text"><h1>'+h(t)+'</h1>'+(sub?'<p class="muted">'+h(sub)+'</p>':'')+'</div></div>';
const msg=t=>'<div class="empty"><p>'+h(t)+'</p></div>';
const btn=(action,label,attrs='',cls='btn secondary')=>'<button type="button" class="'+cls+'" data-act="'+action+'" '+attrs+'>'+h(label)+'</button>';
const row=(label,value)=>'<div class="sumrow"><span>'+h(label)+'</span><b>'+h(value)+'</b></div>';
const card=(label,content)=>'<section class="card"><div class="card-title">'+h(label)+'</div>'+content+'</section>';
const metrics=items=>'<div class="metrics">'+items.map(([label,value])=>'<div class="metric"><strong class="money">'+h(value)+'</strong><span>'+h(label)+'</span></div>').join('')+'</div>';
const chips=(action,items,current)=>'<div class="period-chips">'+items.map(([id,label])=>btn(action,label,'data-value="'+h(id)+'"','chip '+(id===current?'active':''))).join('')+'</div>';
const pill=s=>'<span class="pill '+(['Готов','Выдан','Согласован'].includes(s)?'good':s==='Отменён'?'cancel':'')+'">'+h(s||'')+'</span>';
const table=(columns,rows)=>'<div class="report-table-scroll"><table><thead><tr>'+columns.map(c=>'<th scope="col">'+h(c)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>'<'+(i===0?'th scope="row"':'td')+'>'+h(v)+'</'+(i===0?'th':'td')+'>').join('')+'</tr>').join('')+'</tbody></table></div>';
const get=(col,id)=>state.data[col].find(x=>x.id===id);
const searchMatch=(values,q)=>values.some(s=>String(s||'').toLowerCase().includes(q));
function nav(){
 const items=[['orders','Заказы'],['price','Прайс'],['finance','Финансы'],['settings','Настройки']];
 return '<div class="nav-inner">'+items.map(([p,t])=>btn('nav',t,'data-value="'+p+'"',' '+(state.page===p?'active':''))).join('')+'</div>';
}
function orderList(){
 const q=state.search.trim().toLowerCase(),est=state.tab==='estimates',col=est?'estimates':'orders';
 let all=state.data[col].slice().sort((a,b)=>(b.number||0)-(a.number||0));
 const closed=o=>['Выдан','Отменён'].includes(o.status);
 let list=all.filter(o=>est||state.filter==='all'||state.filter==='active'&&!closed(o)&&o.status!=='Готов'||state.filter==='ready'&&o.status==='Готов'||state.filter==='closed'&&closed(o));
 if(q)list=list.filter(o=>searchMatch([o.client,o.car,o.engine,o.vin,o.phone,number(o,est),o.detail],q));
 const stats=est?'':metrics([['В работе',all.filter(o=>!closed(o)&&o.status!=='Готов').length],['Готово',all.filter(o=>o.status==='Готов').length],['К получению',fmt(all.filter(o=>o.status!=='Отменён').reduce((s,o)=>s+Math.max(0,C.balance(o)),0))]]);
 return title(est?'Предварительные заказ-наряды':'Заказы')+chips('tab',[['orders','Рабочие заказы'],['estimates','Предварительные'],['clients','Клиенты']],state.tab)+stats+
 '<input class="search" id="viewer-search" placeholder="Клиент, автомобиль, номер, VIN" value="'+h(state.search)+'">'+(est?'':chips('filter',[['all','Все'],['active','В работе'],['ready','Готовые'],['closed','Закрытые']],state.filter))+
 (list.length?list.map(o=>'<button class="order-card" data-act="detail" data-col="'+col+'" data-id="'+h(o.id)+'"><div class="status-line"><span class="muted">'+h(number(o,est))+' · '+day(o.acceptedDate)+'</span>'+pill(o.status)+'</div><div class="order-title">'+h([o.car,o.engine,o.detail].filter(Boolean).join(' · '))+'</div><p class="muted">'+h(o.client)+'</p><div class="statline"><span class="muted">'+(est?'Стоимость':C.balance(o)>0?'К получению '+fmt(C.balance(o)):'Оплачено '+fmt(C.payments(o)))+'</span><b class="money">'+fmt(C.orderTotal(o))+'</b></div></button>').join(''):msg('Нет записей по заданному фильтру.'));
}
function orderDetail(o,est){
 const m=C.orderMoney(o),lines=(o.lines||[]),work=lines.filter(l=>C.lineKind(l)==='work'),parts=lines.filter(l=>C.lineKind(l)==='part'),other=lines.filter(l=>!['work','part'].includes(C.lineKind(l)));
 return btn('back','← К списку','','nav-back')+title((est?'Предварительный заказ-наряд ':'Заказ ')+number(o,est),o.status)+
 '<div class="vstack">'+card('Заказчик',row('Клиент',o.client)+row('Телефон',o.phone||'—')+row('Автомобиль',[o.car,o.engine].filter(Boolean).join(' · ')||'—')+row('VIN',o.vin||'—')+row('Деталь',o.detail||'—')+row('Принят',day(o.acceptedDate))+row('Срок',day(o.dueDate))+(!est?row('Дата выполнения',day(o.completedDate))+row('Выдан',day(o.issuedDate)):'')+(o.clientId&&get('clients',o.clientId)?btn('detail','Карточка клиента','data-col="clients" data-id="'+h(o.clientId)+'"','btn light smallbtn'):'')+(o.notes?'<p class="preserve-notes"><b>Примечания:</b> '+h(o.notes)+'</p>':''))+
 card('Работы',work.length?work.map(l=>'<div class="compact-work-row">'+(!est?'<span class="view-work '+(C.workIsDone(l,o)?'done':'todo')+'" aria-label="'+(C.workIsDone(l,o)?'Выполнено':'Не выполнено')+'">'+(C.workIsDone(l,o)?'✓':'■')+'</span>':'')+'<span class="grow">'+h(l.name)+' · '+h(l.quantity)+' шт.</span><b class="money">'+fmt(l.quantity*l.price)+'</b></div>').join(''):'<p class="muted">Нет работ</p>')+
 card('Запчасти',parts.length?table(['Деталь','Кол-во','Продажа','Закупка'],parts.map(l=>[l.name,l.quantity+' шт.',fmt(l.quantity*l.price),C.hasPurchase(l)?fmt(l.quantity*l.purchasePrice):'Не указана'])):'<p class="muted">Нет запчастей</p>')+
 (other.length?card('Другие позиции',table(['Позиция','Количество','Стоимость'],other.map(l=>[l.name,l.quantity+' шт.',fmt(l.quantity*l.price)]))):'')+
 card('Расчёт',row('Работы',fmt(m.works))+row('Продажа запчастей',fmt(m.parts))+row('Себестоимость запчастей',m.missingPurchase?'Не указана':fmt(m.partCost))+row('Прямые расходы',fmt(m.otherCosts))+row('Прибыль по заказу',fmt(m.profit))+'<div class="total-box"><span>Всего клиенту</span><strong class="money">'+fmt(m.total)+'</strong></div>'+(!est?row('Оплачено',fmt(C.payments(o)))+row('К получению',fmt(C.balance(o))):''))+
 (!est&&o.payments?.length?card('Оплаты',table(['Дата','Назначение','Сумма'],o.payments.map(p=>[day(p.date),p.note||'Оплата',fmt(p.amount)]))):'')+
 (!est&&o.costs?.length?card('Прямые расходы',table(['Дата','Назначение','Сумма'],o.costs.map(p=>[day(p.date),p.note||p.category||'Расход',fmt(p.amount)]))):'')+
 (est&&o.convertedOrderId&&get('orders',o.convertedOrderId)?btn('detail','Открыть рабочий заказ','data-col="orders" data-id="'+h(o.convertedOrderId)+'"'):'')+'</div>';
}
function clients(){
 const q=state.search.trim().toLowerCase(),list=state.data.clients.filter(c=>C.clientMatches(c,q)).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 return title('Клиенты')+chips('tab',[['orders','Рабочие заказы'],['estimates','Предварительные'],['clients','Клиенты']],state.tab)+'<input class="search" id="viewer-search" placeholder="Имя, телефон, автомобиль" value="'+h(state.search)+'">'+(list.length?list.map(c=>'<button class="order-card" data-act="detail" data-col="clients" data-id="'+h(c.id)+'"><div class="order-title">'+h(c.name)+'</div><div class="muted">'+h((c.phones||[]).join(' · '))+'</div><div>'+h((c.vehicles||[]).map(v=>[v.car,v.engine].filter(Boolean).join(' · ')).join('; '))+'</div></button>').join(''):msg('Нет клиентов.'));
}
function clientDetail(c){
 const o=state.data.orders.filter(x=>x.clientId===c.id),e=state.data.estimates.filter(x=>x.clientId===c.id);
 return btn('back','← К списку','','nav-back')+title(c.name)+card('Телефоны',(c.phones||[]).map(x=>'<p>'+h(x)+'</p>').join('')||'<p class="muted">Нет телефонов</p>')+card('Автомобили',(c.vehicles||[]).map(v=>'<div class="sumrow"><b>'+h([v.car,v.engine].filter(Boolean).join(' · '))+'</b><span>'+h(v.vin||'')+'</span></div>').join('')||'<p class="muted">Нет автомобилей</p>')+(c.notes?card('Заметки','<p class="preserve-notes">'+h(c.notes)+'</p>'):'')+card('Заказ-наряды',[...o.map(x=>['orders',x]),...e.map(x=>['estimates',x])].map(([col,x])=>'<div class="sumrow"><span>'+h(number(x,col==='estimates'))+' · '+day(x.acceptedDate)+' · '+h(x.status)+'</span>'+btn('detail','Открыть','data-col="'+col+'" data-id="'+h(x.id)+'"','btn light smallbtn')+'</div>').join('')||'<p class="muted">Нет связанных заказов.</p>');
}
function prices(){
 const q=state.search.trim().toLowerCase(),groups=Object.create(null);
 state.data.priceItems.filter(p=>!q||searchMatch([p.name,p.category,p.unit],q)).slice().sort((a,b)=>String(a.category).localeCompare(String(b.category),'ru')||String(a.name).localeCompare(String(b.name),'ru')).forEach(p=>(groups[p.category||'Прочее']??=[]).push(p));
 return title('Прайс','Действующие тарифы цеха')+'<input class="search" id="viewer-search" placeholder="Найти услугу или раздел" value="'+h(state.search)+'">'+(Object.keys(groups).length?Object.entries(groups).map(([category,items])=>'<div class="category-head">'+h(category)+'</div><div class="card flush">'+items.map(p=>'<div class="price-row"><div class="grow"><div class="name">'+h(p.name)+'</div><span class="muted">'+h(p.unit||'шт.')+(!p.active?' · отключена':'')+'</span></div><b class="money">'+fmt(p.price)+'</b></div>').join('')+'</div>').join(''):msg('Нет услуг.'));
}
function finance(){
 let report,ledger;
 try{report=C.financeReportData(state.data.orders,state.data.expenses,state.from,state.to,state.basis);ledger=C.partnerLedger(state.data.orders,state.data.expenses,state.from,state.to);}
 catch(e){return title('Финансы')+msg(e.message);}
 const filters=card('Период',chips('period',[['today','Сегодня'],['week','Неделя'],['month','Месяц'],['year','Год'],['all','Всё время']],state.period)+'<div class="formgrid"><label class="field"><span>С</span><input id="viewer-from" type="date" value="'+h(state.from)+'"></label><label class="field"><span>По</span><input id="viewer-to" type="date" value="'+h(state.to)+'"></label></div>');
 const operations=state.data.expenses.filter(e=>C.inPeriod(e.date,state.from,state.to)).slice().sort((a,b)=>b.date.localeCompare(a.date));
 return title('Финансы','Единая касса и накопительные счета')+
 metrics([['Остаток кассы',report.summary.cashCurrent],...ledger.accounts.map(a=>[a.name+' · 50%',fmt(a.current)])])+filters+chips('finance-tab',[['summary','Финансы'],['operations','Операции']],state.financeTab)+
 (state.financeTab==='operations'?card('Журнал операций',operations.length?table(['Дата','Статья / назначение','Сумма','Статус'],operations.map(e=>{const kind=C.expenseKind(e),label=kind==='contribution'?'Взнос · '+e.partner:kind==='contributionReturn'?'Возврат · '+e.partner:kind==='withdrawal'?'Выдача · '+e.partner:kind==='obligation'?'Кредит / заём':kind==='fundIn'?'Поступление из Фонда':kind==='fundOut'?'Передача средств в Фонд':C.expenseCategory(e.category);return [day(e.date),[label,e.name].filter(Boolean).join(' · '),(['contribution','fundIn'].includes(kind)?'+':kind==='obligation'?'':'−')+fmt(e.amount),e.active===false?'Отменена':'Проведена'];})):'<p class="muted">Нет операций за период.</p>'):
 chips('basis',[['completed','По выполненным'],['accepted','По принятым']],state.basis)+'<div class="vstack">'+report.sections.map(s=>card(s.title,table(s.columns,s.rows)+(s.note?'<p class="muted small finance-note">'+h(s.note)+'</p>':''))).join('')+(report.notes.length?card('Примечания',report.notes.map(n=>'<p class="muted small">'+h(n)+'</p>').join('')):'')+'</div>');
}
function settings(){return title('Настройки')+card('Аккаунт',row('Режим','Только просмотр')+row('Имя',state.account.name)+row('Google',state.account.email)+btn('logout','Выйти','','btn secondary block'));}
function content(){
 if(!cols.every(c=>state.meta[c]!==undefined))return msg('Ожидаем данные из облака…');
 if(state.detail){const {col,id}=state.detail,item=get(col,id);return item?(col==='clients'?clientDetail(item):orderDetail(item,col==='estimates')):btn('back','← К списку','','nav-back')+msg('Запись недоступна.');}
 return state.page==='orders'?(state.tab==='clients'?clients():orderList()):state.page==='price'?prices():state.page==='finance'?finance():settings();
}
function render(){
 const synced=cols.every(c=>state.meta[c]===true),header=document.getElementById('header'),main=document.getElementById('main');
 header.innerHTML='<div class="header-inner"><div class="brand"><div class="brand-symbol">ГБЦ</div><div><div class="brand-name">ГБЦ ЦЕХ</div><div class="brand-sub">Кабинет партнёра</div></div></div><div class="sync"><i class="dot '+(synced?'good':'warn')+'"></i>'+(state.account?(synced?'Только просмотр · синхронизировано':'Только просмотр · загрузка / офлайн'):'Только просмотр')+'</div></div>';
 document.getElementById('nav').innerHTML=state.account?nav():'';
 if(!state.account){main.innerHTML='<div class="login"><div class="brand-symbol">ГБЦ</div><h1>ГБЦ ЦЕХ</h1><p>Кабинет партнёра · только просмотр</p>'+(state.loading?'<p>Подключение…</p>':btn('login','Войти через Google','','btn primary'))+(state.error?'<p class="banner bad">'+h(state.error)+'</p>':'')+'</div>';return;}
 main.innerHTML=(state.error?'<div class="banner bad">'+h(state.error)+'</div>':'')+content();
}
function reset(){state.data=fresh();state.meta={};state.detail=null;state.page='orders';state.tab='orders';state.search='';state.error='';}
root.GBCViewer={event(e){
 if(e.type==='account'){const prevError=state.error;reset();if(!e.signedIn)state.error=prevError;state.account=e.signedIn?{name:e.name,email:e.email}:null;state.loading=false;}
 else if(e.type==='snapshot'&&state.account&&cols.includes(e.collection)){state.data[e.collection]=e.items||[];state.meta[e.collection]=!e.fromCache;}
 else if(e.type==='syncError'&&state.account){state.meta[e.collection]=false;state.error=e.message;}
 else if(e.type==='error'){state.error=e.message;state.loading=false;}
 render();
}};
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;const d=b.dataset;
 if(d.act==='login'&&!state.account){bridge.login();return;}
 if(d.act==='logout'&&state.account){bridge.logout();return;}
 if(!state.account)return;
 // Explicitly whitelisted local navigation and filters, never record mutations.
 if(d.act==='nav'&&['orders','price','finance','settings'].includes(d.value)){state.page=d.value;state.detail=null;state.search='';}
 else if(d.act==='tab'&&['orders','estimates','clients'].includes(d.value)){state.tab=d.value;state.detail=null;state.search='';}
 else if(d.act==='filter'&&['all','active','ready','closed'].includes(d.value))state.filter=d.value;
 else if(d.act==='detail'&&['orders','estimates','clients'].includes(d.col)&&get(d.col,d.id))state.detail={col:d.col,id:d.id};
 else if(d.act==='back')state.detail=null;
 else if(d.act==='period'&&['today','week','month','year','all'].includes(d.value)){state.period=d.value;const p=C.periodRange(d.value);state.from=p.from;state.to=p.to;}
 else if(d.act==='basis'&&['completed','accepted'].includes(d.value))state.basis=d.value;
 else if(d.act==='finance-tab'&&['summary','operations'].includes(d.value))state.financeTab=d.value;
 else return;
 render();root.scrollTo(0,0);
});
document.addEventListener('input',e=>{if(!state.account||e.target.id!=='viewer-search')return;state.search=e.target.value;const pos=e.target.selectionStart;render();const i=document.getElementById('viewer-search');i?.focus();i?.setSelectionRange(pos,pos);});
document.addEventListener('change',e=>{if(!state.account)return;if(e.target.id==='viewer-from')state.from=e.target.value;else if(e.target.id==='viewer-to')state.to=e.target.value;else return;state.period='custom';render();});
render();bridge.ready();
})(window);

const assert=require('node:assert/strict'), vm=require('node:vm'), fs=require('node:fs'), path=require('node:path');
const src=path.join(__dirname,'../app/src/main/assets');
const code=fs.readFileSync(path.join(src,'core.js'),'utf8')+'\n'+fs.readFileSync(path.join(src,'app.js'),'utf8');
const storage=new Map();
const decode=s=>(s||'').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
function env(cloud){
 const map={},handlers={},fields=[];
 const element=id=>{
   if(map[id])return map[id];
   let html='',text='',value='';
   return map[id]={id,get value(){return value},set value(x){value=String(x)},get innerHTML(){return html},set innerHTML(x){html=x;if(id==='main')parse(x)},get textContent(){return text},set textContent(x){text=x},hidden:false,focus(){},setSelectionRange(){},click(){}};
 };
 for(const id of ['header','main','nav','toast'])element(id);
 function parse(html){
   fields.length=0;
   for(const k of Object.keys(map))if(!['header','main','nav','toast'].includes(k))delete map[k];
   const re=/<(input|select|textarea)(\s+[^>]*?)>([\s\S]*?)(?:<\/(?:select|textarea)>|(?=<[^>])|$)/g;
   // Parse input separately; select/textarea include content.
   const collect=(tag,attr,body)=>{
      const attrs={};for(const m of attr.matchAll(/([\w-]+)="([^"]*)"/g))attrs[m[1]]=decode(m[2]);
      let value=attrs.value||'';
      if(tag==='select'){let m=body.match(/<option value="([^"]*)" selected>/)||body.match(/<option value="([^"]*)"/);value=decode(m?.[1]||'');}
      if(tag==='textarea')value=decode(body);
      const el={name:attrs.name||'',type:attrs.type||tag,value,checked:/\bchecked\b/.test(attr),dataset:{}};
      for(const [k,v] of Object.entries(attrs))if(k.startsWith('data-'))el.dataset[k.slice(5).replace(/-([a-z])/g,(_,x)=>x.toUpperCase())]=v;
      if(attrs.name||el.dataset.line!==undefined||el.dataset.moneykind||el.dataset.clientCar!==undefined)fields.push(el);
      if(attrs.id){map[attrs.id]=el;el.id=attrs.id;}
   };
   for(const m of html.matchAll(/<input\b([^>]*)>/g))collect('input',m[1],'');
   for(const m of html.matchAll(/<(select|textarea)\b([^>]*)>([\s\S]*?)<\/\1>/g))collect(m[1],m[2],m[3]);
   for(const m of html.matchAll(/id="([^"]*)"/g))if(!map[m[1]])element(m[1]);
 }
 const document={querySelector(q){return map[q.slice(1)]||null},
   querySelectorAll(q){if(q.includes('[name]'))return fields.filter(f=>f.name);if(q==='[data-line]')return fields.filter(f=>f.dataset.line!==undefined);if(q==='[data-moneykind]')return fields.filter(f=>f.dataset.moneykind!==undefined);if(q==='[data-client-car]')return fields.filter(f=>f.dataset.clientCar!==undefined);return[];},
   addEventListener(event,fn){handlers[event]=fn;},createElement(){return {click(){}};}
 };
 const calls=[],prompts=[];
 const ctx={document,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},Intl,Date,JSON,console,Math,crypto:require('node:crypto').webcrypto,confirm:()=>true,prompt:()=>prompts.length?prompts.shift():null,setTimeout:()=>1,clearTimeout(){},Blob,URL,location:{href:""},window:null,scrollTo(){},print(){}};
 ctx.window=ctx;ctx.globalThis=ctx;
 if(cloud)ctx.GBCBridge={ready(){calls.push(['ready']);},saveEntity(...v){calls.push(['save',...v]);},login(){},logout(){},seedPrices(){},printOrder(){},exportBackup(){},estimatePdf(...v){calls.push(['pdf',...v]);},documentPdf(...v){calls.push(['pdf',...v]);},financePdf(...v){calls.push(['finance-pdf',...v]);},convertEstimate(...v){calls.push(['convert',...v]);},checkMessenger(...v){calls.push(['check-messenger',...v]);},dialPhone(...v){calls.push(['dial',...v]);}};
 vm.createContext(ctx);vm.runInContext(code,ctx);
 return {ctx,map,calls,rendered:()=>map.main.innerHTML,
 click:(act,data={})=>handlers.click({target:{closest:()=>({dataset:{act,...data}})}}),
 check:(name,checked)=>{const f=fields.find(x=>x.name===name);assert.ok(f,'missing field '+name);f.checked=checked;handlers.change({target:f});},
 set:(name,value)=>{const f=fields.find(x=>x.name===name);assert.ok(f,'missing field '+name);f.value=String(value);handlers.input({target:f});},
 promptWith:(...items)=>prompts.push(...items),
 setCar:(i,key,value)=>{const f=fields.find(x=>x.dataset.clientCar===String(i)&&x.dataset.field===key);assert.ok(f,'missing car field '+key);f.value=String(value);handlers.input({target:f});},
 mark:(scope,phone,channel,status)=>handlers.change({target:{dataset:{messengerScope:scope,messengerPhone:phone,messengerChannel:channel},value:status}}),
 getField:name=>fields.find(x=>x.name===name)?.value,
 setLine:(i,key,value)=>{const f=fields.find(x=>x.dataset.line===String(i)&&x.dataset.field===key);assert.ok(f,'missing line field '+key);f.value=String(value);handlers.input({target:f});},
 setMoney:(k,i,key,value)=>{const f=fields.find(x=>x.dataset.moneykind===k&&x.dataset.i===String(i)&&x.dataset.field===key);assert.ok(f,'missing payment field '+key);f.value=String(value);handlers.input({target:f});},
 inputId:(id,value)=>{const f=map[id];assert.ok(f,id);f.value=String(value);handlers.input({target:f});},
 changeId:(id,value)=>{const f=map[id];assert.ok(f,id);f.value=String(value);handlers.change({target:f});},
 choose:(id,value)=>{assert.ok(map[id],id);map[id].value=String(value);},
 event:e=>ctx.GBCNative.onEvent(JSON.stringify(e))};
}
let a=env(false);
assert.match(a.rendered(),/Заказов пока нет/);
const local=()=>JSON.parse(storage.get('gbc.ceh.preview.v1'));
assert.equal(local().priceItems.length,9);
a.click('new-order');a.set('client','Первый тест');a.set('engine','TD27T');a.choose('service-select','pressure');a.click('add-service');a.click('save-order');
let data=local();
assert.equal(data.orders.length,1);assert.equal(data.orders[0].number,1);assert.equal(data.orders[0].lines[0].price,2500);
a.click('nav',{page:'price'});a.click('open-price',{id:'pressure'});a.set('price',2800);a.click('save-price');
data=local();assert.equal(data.priceItems.find(x=>x.id==='pressure').price,2800);assert.equal(data.orders[0].lines[0].price,2500);
a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Второй тест');a.choose('service-select','pressure');a.click('add-service');a.click('save-order');
assert.equal(local().orders[1].number,2);assert.equal(local().orders[1].lines[0].price,2800);
a=env(false);assert.match(a.rendered(),/Первый тест/);assert.match(a.rendered(),/Второй тест/);
a.click('open-order',{id:local().orders[0].id});a.click('print-order');assert.match(a.rendered(),/Акт приёмки детали/);
let b=env(true);assert.deepEqual(b.calls,[['ready']]);b.event({type:'account',signedIn:false});assert.match(b.rendered(),/Войти через Google/);
b.event({type:'account',signedIn:true,uid:'uid-test',email:'test@example.invalid'});
b.event({type:'snapshot',collection:'orders',items:[],fromCache:false,pending:false});
b.event({type:'snapshot',collection:'priceItems',items:local().priceItems,fromCache:false,pending:false});
b.event({type:'snapshot',collection:'expenses',items:[],fromCache:false,pending:false});
b.event({type:'snapshot',collection:'clients',items:[],fromCache:false,pending:false});
b.click('new-order');b.set('client','Облачный тест');b.choose('service-select','pressure');b.click('add-service');b.click('save-order');
const req=b.calls.find(c=>c[0]==='save');assert.ok(req);assert.equal(req[1],'orders');assert.equal(req[4],true);
const o=JSON.parse(req[3]);const createdClient=JSON.parse(req[5]);assert.equal(o.clientId,createdClient.id);b.event({type:'snapshot',collection:'clients',items:[createdClient],fromCache:false,pending:false});const dkey='gbc.ceh.drafts.v1.uid-test';assert.equal(Object.keys(JSON.parse(storage.get(dkey))).length,1);
b.event({type:'snapshot',collection:'orders',items:[{...o,number:1}],fromCache:false,pending:false});
b.event({type:'writeOk',collection:'orders',id:o.id,number:1});
assert.equal(Object.keys(JSON.parse(storage.get(dkey))).length,0);
assert.match(b.rendered(),/Облачный тест/);
b.event({type:'account',signedIn:true,uid:'second-uid',email:'other@example.invalid'});
assert.doesNotMatch(b.rendered(),/Облачный тест/);
// Existing local orders migrate without resetting data; estimates have their own counter.
a=env(false);a.click('nav',{page:'estimates'});a.click('new-estimate');
a.set('client','Клиент для сметы');a.set('car','Hyundai Solaris');a.set('engine','G4FC');
a.choose('estimate-service-select','pressure');a.click('estimate-add-service');
a.click('estimate-custom',{kind:'part'});a.setLine(1,'name','Комплект колпачков');a.setLine(1,'price',1800);
a.setLine(1,'purchasePrice',1573);a.set('notes','Согласовать после дефектовки');a.click('save-estimate');
let est=local().estimates[0];
assert.equal(est.number,1);assert.equal(local().orders.length,2);
assert.equal(est.lines.length,2);assert.equal(est.lines[0].price,2800);assert.equal(est.lines[1].kind,'part');assert.equal(est.lines[1].purchasePrice,1573);
a=env(false);a.click('nav',{page:'estimates'});assert.match(a.rendered(),/Клиент для сметы/);
a.click('open-estimate',{id:est.id});a.click('print-estimate');assert.match(a.rendered(),/ПРЕДВАРИТЕЛЬНЫЙ ЗАКАЗ-НАРЯД/);
assert.match(a.rendered(),/Поделиться/);a.click('share-menu',{kind:'estimates',id:est.id});assert.match(a.rendered(),/data-target="max"/);assert.match(a.rendered(),/data-target="telegram"/);
assert.match(a.rendered(),/ЗАПЧАСТИ И РАСХОДНЫЕ МАТЕРИАЛЫ/);
assert.doesNotMatch(a.rendered(),/purchasePrice|Закупка|1[\s\u00a0]573/);assert.doesNotMatch(a.rendered(),/VIN/);assert.doesNotMatch(a.rendered(),/Аванс/);
a.click('open-estimate',{id:est.id});a.set('status','Согласован');a.click('save-estimate');
a.click('open-estimate',{id:est.id});a.click('convert-estimate');
assert.equal(local().orders.length,3);assert.equal(local().orders[2].number,3);assert.equal(local().orders[2].lines[1].purchasePrice,1573);
assert.equal(local().estimates[0].convertedOrderId,est.id);
a.click('nav',{page:'estimates'});a.click('open-estimate',{id:est.id});assert.match(a.rendered(),/Рабочий заказ создан/);
assert.doesNotMatch(a.rendered(),/Создать рабочий заказ/);
assert.equal(local().orders.length,3);
b=env(true);b.event({type:'account',signedIn:true,uid:'uid-estimate'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='priceItems'?local().priceItems:[],fromCache:false,pending:false});
b.click('nav',{page:'estimates'});b.click('new-estimate');b.set('client','Облачная смета');b.choose('estimate-service-select','pressure');b.click('estimate-add-service');b.set('status','Согласован');b.click('save-estimate');
const er=b.calls.find(c=>c[0]==='save');assert.equal(er[1],'estimates');assert.equal(er[4],true);
const ve={...JSON.parse(er[3]),number:1};const quoteClient=JSON.parse(er[5]);b.event({type:'snapshot',collection:'clients',items:[quoteClient],fromCache:false,pending:false});
b.event({type:'snapshot',collection:'estimates',items:[ve],fromCache:false,pending:false});
b.event({type:'writeOk',collection:'estimates',id:ve.id,number:1});
b.click('open-estimate',{id:ve.id});b.click('print-estimate');
for(const target of ['max','telegram','save'])b.click('estimate-pdf',{target});
assert.deepEqual(b.calls.filter(c=>c[0]==='pdf').map(c=>c[2]),['max','telegram','save']);
assert.ok(b.calls.filter(c=>c[0]==='pdf').every(c=>!c[1].includes('purchasePrice')&&!c[1].includes('purchasePaidDate')));
b.click('open-estimate',{id:ve.id});b.click('convert-estimate');
const conv=b.calls.find(c=>c[0]==='convert');assert.equal(conv[1],ve.id);assert.equal(conv[2],ve.revision);assert.equal(JSON.parse(conv[3]).clientId,quoteClient.id);
console.log('PASS: preliminary list, number isolation, parts, PDF preview, PDF/share bridge calls and local/cloud conversion.');
console.log('PASS: simulated UI events, create order, edit price, preserve old estimate, second order, restart persistence, print layout, cloud draft/ack and account isolation.');

// Real UI paths: standalone order part, purchase price, completion, periods and forecast.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Финансовый заказ');
a.set('acceptedDate','2025-03-01');a.choose('service-select','pressure');a.click('add-service');a.setLine(0,'price',10000);
a.click('add-custom',{kind:'part'});a.setLine(1,'name','Втулки');a.setLine(1,'price',500);
a.setLine(1,'quantity',16);a.setLine(1,'purchasePrice',375);
a.set('status','В работе');a.click('toggle-work',{i:'0'});a.set('completedDate','2025-03-10');
a.click('save-order');
const finalOrder=local().orders.find(x=>x.client==='Финансовый заказ');
assert.equal(finalOrder.completedDate,'2025-03-10');assert.equal(finalOrder.lines[1].purchasePrice,375);
a.click('nav',{page:'finance'});a.click('report-period',{period:'all'});assert.equal(a.map['report-from'].value,'');assert.equal(a.map['report-to'].value,'');
a.changeId('report-from','2025-03-10');a.changeId('report-to','2025-03-10');
assert.match(a.rendered(),/Финансовый заказ/);assert.match(a.rendered(),/Виктор · 50%/);assert.match(a.rendered(),/Тимур · 50%/);assert.match(a.rendered(),/6[\s\u00a0]000/);
a.click('report-basis',{basis:'accepted'});assert.doesNotMatch(a.rendered(),/Финансовый заказ/);assert.match(a.rendered(),/прогноз/);
a.changeId('report-from','2025-03-11');assert.match(a.rendered(),/Проверьте границы периода/);
a.click('report-period',{period:'month'});assert.ok(a.map['report-from'].value.endsWith('-01'));
a.click('open-order',{id:finalOrder.id});a.click('print-order');assert.doesNotMatch(a.rendered(),/purchasePrice|Закупка|375/);
console.log('PASS: real input paths, private cost data, finance date filters and inclusive endpoints.');

// Directory UI and persisted stable links.
a=env(false);a.click('nav',{page:'clients'});assert.match(a.rendered(),/Клиенты/);
assert.ok(local().clients.length>=3,'saved orders automatically create clients');
a.click('new-client');a.set('name','Клиент Библиотека');a.set('phonesText','+7 900 123-45-67\n8 904 111-22-33');
a.click('client-add-car');a.setCar(0,'car','Nissan Terrano');a.setCar(0,'engine','TD27T');a.setCar(0,'vin','X1234567890123456');
a.click('client-add-car');a.setCar(1,'car','BMW X5');a.setCar(1,'engine','M57');
a.click('save-client');const contact=local().clients.find(x=>x.name==='Клиент Библиотека');
assert.equal(contact.phones.length,2);assert.equal(contact.vehicles.length,2);
a=env(false);a.click('nav',{page:'clients'});a.inputId('client-search','90411122');
assert.match(a.rendered(),/Клиент Библиотека/);assert.doesNotMatch(a.rendered(),/Первый тест/);
a.click('client-view',{id:contact.id});assert.match(a.rendered(),/Nissan Terrano/);assert.match(a.rendered(),/BMW X5/);
a.click('client-new-order',{id:contact.id});a.choose('client-vehicle','1');a.click('use-client-car');
a.choose('client-phone','8 904 111-22-33');a.click('use-client-phone');
a.choose('service-select','pressure');a.click('add-service');a.click('save-order');a.click('toggle-work',{i:'0'});a.click('issue-order');a.inputId('issue-amount','0');a.click('confirm-issue');
let linkedOrder=local().orders.filter(o=>o.clientId===contact.id).at(-1);
assert.equal(linkedOrder.car,'BMW X5');assert.equal(linkedOrder.engine,'M57');assert.equal(linkedOrder.phone,'8 904 111-22-33');assert.equal(linkedOrder.status,'Выдан');
a.click('nav',{page:'clients'});a.click('client-view',{id:contact.id});
assert.match(a.rendered(),/Закрытые заказ-наряды/);assert.match(a.rendered(),new RegExp(linkedOrder.id));
a.click('open-order',{id:linkedOrder.id});assert.match(a.rendered(),/Карточка клиента/);
a.click('print-order');assert.doesNotMatch(a.rendered(),new RegExp(contact.id));
const clientsBefore=local().clients.length;
a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Клиент Библиотека');a.set('phone','+7 (904) 1112233');a.set('car','Hyundai Solaris');a.click('save-order');
assert.equal(local().clients.length,clientsBefore);assert.equal(local().orders.at(-1).clientId,contact.id);
a.click('nav',{page:'clients'});a.click('client-view',{id:contact.id});assert.match(a.rendered(),/Hyundai Solaris/);
a.click('client-new-estimate',{id:contact.id});a.choose('estimate-service-select','pressure');a.click('estimate-add-service');a.set('status','Согласован');a.click('save-estimate');
const cq=local().estimates.at(-1);assert.equal(cq.clientId,contact.id);
a.click('open-estimate',{id:cq.id});a.click('convert-estimate');
assert.equal(local().orders.find(o=>o.id===cq.id).clientId,contact.id);
// Legacy record linked explicitly by matching phone; do not overwrite old customer details.
let legacyData=local();const legacy={...linkedOrder,id:'legacy-only-order',number:legacyData.counter+1,clientId:null,client:'Старое имя',phone:'+7 904 111-22-33'};legacyData.counter++;legacyData.orders.push(legacy);
storage.set('gbc.ceh.preview.v1',JSON.stringify(legacyData));
a=env(false);a.click('nav',{page:'clients'});a.click('client-view',{id:contact.id});
assert.match(a.rendered(),/Старые заказы без подтверждённой связи/);
a.click('link-legacy',{id:legacy.id,client:contact.id});a.click('save-order');
const linkedLegacy=local().orders.find(x=>x.id===legacy.id);
assert.equal(linkedLegacy.clientId,contact.id);assert.equal(linkedLegacy.client,'Старое имя');assert.equal(linkedLegacy.phone,legacy.phone);
a.click('nav',{page:'clients'});a.click('client-view',{id:contact.id});a.click('edit-client',{id:contact.id});a.set('name','Клиент Библиотека обновлён');a.click('save-client');
assert.equal(local().clients.find(x=>x.id===contact.id).name,'Клиент Библиотека обновлён');
assert.equal(local().orders.find(x=>x.id===linkedOrder.id).client,'Клиент Библиотека');
a.click('client-view',{id:contact.id});assert.match(a.rendered(),/Закрытые заказ-наряды/);
// cloud existing-client selection: the record includes a clientId and no extra create payload.
b=env(true);b.event({type:'account',signedIn:true,uid:'uid-directory'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='clients'?[contact]:col==='priceItems'?local().priceItems:[],fromCache:false,pending:false});
b.click('nav',{page:'clients'});b.click('client-view',{id:contact.id});b.click('client-new-order',{id:contact.id});b.click('save-order');
const linkedReq=b.calls.find(c=>c[0]==='save');assert.ok(linkedReq);assert.equal(JSON.parse(linkedReq[3]).clientId,contact.id);assert.equal(linkedReq[5],'');
b.event({type:'account',signedIn:true,uid:'other-directory'});b.click('nav',{page:'clients'});assert.doesNotMatch(b.rendered(),/Клиент Библиотека/);
console.log('PASS: client editor, multiple cars and phones, search, closed order links, automatic matching, reuse, legacy linking and cloud identity.');

// Real form paths, lookup uses only exact VIN records and leaves manual model untouched.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','VIN тест');
a.set('vin','x1234567890123456');assert.equal(a.getField('vin'),'X1234567890123456');
assert.equal(a.getField('engine'),'TD27T');assert.equal(a.getField('car'),'Nissan Terrano');
a.set('vin','Z1234567890123456');assert.equal(a.getField('engine'),'');assert.equal(a.getField('car'),'');
a.set('engine','Установлен другой мотор');a.set('vin','X1234567890123456');assert.equal(a.getField('engine'),'Установлен другой мотор');
a.set('phone','+7 901 555-44-33');assert.doesNotMatch(a.map['record-messengers'].innerHTML,/messenger-scope|check-messenger/);a.click('save-order');
const smart=local().orders.at(-1),smartClient=local().clients.find(x=>x.id===smart.clientId);
assert.equal(smart.engine,'Установлен другой мотор');
assert.equal(smart.messengers.length,0);
a=env(false);a.click('nav',{page:'clients'});a.click('client-view',{id:smartClient.id});assert.doesNotMatch(a.rendered(),/check-messenger|messenger-badges/);
a.click('client-new-estimate',{id:smartClient.id});assert.doesNotMatch(a.rendered(),/messenger-scope|check-messenger/);
a.choose('estimate-service-select','pressure');a.click('estimate-add-service');a.click('save-estimate');const smartQuote=local().estimates.at(-1);
a.click('open-estimate',{id:smartQuote.id});a.click('print-estimate');assert.doesNotMatch(a.rendered(),/check-messenger|messenger-badges/);
console.log('PASS: VIN autofill, stale clearing/manual preservation, no redundant messenger controls.');

// Order work flags are persisted after tapping, do not affect parts, and reopen on undo/quantity change.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Контроль работ');
a.choose('service-select','pressure');a.click('add-service');a.choose('service-select','wash');a.click('add-service');
a.click('add-custom',{kind:'part'});a.setLine(2,'name','Запчасть');a.setLine(2,'price',1500);a.setLine(2,'purchasePrice',1000);
a.set('status','В работе');a.click('save-order');
let co=local().orders.at(-1),orderId=co.id;const currentOrder=()=>local().orders.find(x=>x.id===orderId);
assert.equal(co.status,'В работе');assert.equal(co.lines[0].workDone,false);assert.equal(co.lines[1].workDone,false);
a.click('open-order',{id:orderId});assert.match(a.rendered(),/id="work-toggle-0"/);assert.match(a.rendered(),/id="work-toggle-1"/);assert.doesNotMatch(a.rendered(),/id="work-toggle-2"/);
a.click('toggle-work',{i:'0'});co=currentOrder();assert.equal(co.status,'В работе');assert.equal(co.lines[0].workDone,true);assert.match(a.rendered(),/work-toggle done/);
a.click('toggle-work',{i:'1'});co=currentOrder();assert.equal(co.status,'Готов');assert.ok(co.completedDate);assert.ok(co.lines.slice(0,2).every(x=>x.workDone));assert.equal(co.lines[2].workDone,undefined);
assert.match(a.rendered(),/2 \/ 2 выполнено/);
a.click('toggle-work',{i:'0'});co=currentOrder();assert.equal(co.status,'В работе');assert.equal(co.completedDate,'');
a.click('toggle-work',{i:'0'});assert.equal(currentOrder().status,'Готов');
a.click('edit-order',{id:orderId});a.setLine(0,'quantity',2);assert.equal(a.getField('status'),'В работе');a.click('save-order');co=currentOrder();assert.equal(co.status,'В работе');assert.equal(co.lines[0].workDone,false);assert.equal(co.lines[0].quantity,2);
a=env(false);a.click('open-order',{id:orderId});assert.match(a.rendered(),/work-toggle todo/);assert.match(a.rendered(),/work-toggle done/);
a.click('print-order');assert.doesNotMatch(a.rendered(),/work-toggle|workDone/);

// Cloud acknowledgements in either order; quick tap remains in the same editor after confirmation.
b=env(true);b.event({type:'account',signedIn:true,uid:'checklist-cloud'});
const clientForChecklist=local().clients.find(c=>c.id===co.clientId);
const cloudOrder={...co,lines:co.lines.map(l=>l.kind==='work'?{...l,workDone:false}:l)};
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='orders'?[cloudOrder]:col==='clients'?[clientForChecklist]:col==='priceItems'?local().priceItems:[],fromCache:false,pending:false});
b.click('open-order',{id:orderId});b.click('toggle-work',{i:'0'});
let v=JSON.parse(b.calls.filter(c=>c[0]==='save').at(-1)[3]);assert.equal(v.lines[0].workDone,true);assert.equal(v.status,'В работе');assert.match(b.rendered(),/Ожидаем подтверждение облака/);
b.event({type:'snapshot',collection:'orders',items:[v],fromCache:false,pending:false});b.event({type:'writeOk',collection:'orders',id:orderId,number:v.number});
assert.match(b.rendered(),/compact-order/);assert.doesNotMatch(b.rendered(),/id="order-form"/);
b.click('toggle-work',{i:'1'});v=JSON.parse(b.calls.filter(c=>c[0]==='save').at(-1)[3]);assert.equal(v.status,'Готов');assert.ok(v.completedDate);
b.event({type:'writeOk',collection:'orders',id:orderId,number:v.number});assert.match(b.rendered(),/Ожидаем подтверждение облака/);
b.event({type:'snapshot',collection:'orders',items:[v],fromCache:false,pending:false});assert.match(b.rendered(),/2 \/ 2 выполнено/);assert.match(b.rendered(),/Готов/);
console.log('PASS: compact operation controls, instant local save, ready and reopen, persistence, price/quantity changes, simulated cloud confirmation.');

// Dial from the currently displayed order, including edits and multiple numbers; no write on calling.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Звонок тест');
a.set('phone','8 (978) 555-12-34');
assert.match(a.map['record-messengers'].innerHTML,/data-act="dial-client" data-phone="\+79785551234"/);
a.click('dial-client',{phone:'+79785551234'});assert.equal(a.ctx.location.href,'tel:+79785551234');
a.set('phone','+49 69 1234 5678; 8 978 555-12-35');
assert.match(a.map['record-messengers'].innerHTML,/data-phone="\+496912345678"/);
assert.match(a.map['record-messengers'].innerHTML,/data-phone="\+79785551235"/);
a.click('dial-client',{phone:'+79785551234'});assert.equal(a.ctx.location.href,'tel:+79785551234','stale number rejected');
a.click('dial-client',{phone:'+496912345678'});assert.equal(a.ctx.location.href,'tel:+496912345678');
a.set('phone','не указан');assert.doesNotMatch(a.map['record-messengers'].innerHTML,/dial-client/);
a.set('phone','+7 978 555-12-35');a.click('save-order');const dialOrder=local().orders.at(-1);
a.click('open-order',{id:dialOrder.id});assert.match(a.rendered(),/dial-client/);
a.ctx.location.href='';a.click('dial-client',{phone:'+79785551235'});assert.equal(a.ctx.location.href,'tel:+79785551235');
a.click('print-order');assert.doesNotMatch(a.rendered(),/dial-client/);
b=env(true);b.event({type:'account',signedIn:true,uid:'dial-test'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='orders'?[dialOrder]:col==='priceItems'?local().priceItems:[],fromCache:false,pending:false});
b.click('open-order',{id:dialOrder.id});b.click('dial-client',{phone:'+79785551235'});
assert.deepEqual(b.calls.filter(c=>c[0]==='dial'),[['dial','+79785551235']]);
assert.equal(b.calls.filter(c=>c[0]==='save').length,0);
b.click('edit-order',{id:dialOrder.id});b.set('phone','+7 978 555-12-36');b.click('dial-client',{phone:'+79785551235'});
assert.equal(b.calls.filter(c=>c[0]==='dial').length,1);
b.click('dial-client',{phone:'+79785551236'});assert.equal(b.calls.filter(c=>c[0]==='dial').at(-1)[1],'+79785551236');
b.click('nav',{page:'estimates'});b.click('new-estimate');b.set('phone','+7 978 555-12-37');
b.click('dial-client',{phone:'+79785551237'});assert.equal(b.calls.filter(c=>c[0]==='dial').at(-1)[1],'+79785551237');
console.log('PASS: order/estimate handset, number changes and multiple phones, no call or write automatically, browser tel and native bridge, print unchanged.');

// Compact workflow from a default accepted order: no manual status change needed.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Компактный контроль');a.set('phone','+79785551111');
a.click('add-custom',{kind:'work'});a.setLine(0,'name','Моя работа');a.setLine(0,'price',2000);
a.click('add-custom',{kind:'part'});a.setLine(1,'name','Материал');a.setLine(1,'quantity',2);a.setLine(1,'purchasePrice',100);a.setLine(1,'price',180);
assert.equal(a.map['order-margin'].textContent.replace(/\s/g,''),'160₽');
a.click('save-order');const compact=local().orders.at(-1);
assert.equal(compact.status,'Принят');assert.equal(compact.lines[0].unit,'шт.');assert.equal(compact.lines[1].unit,'шт.');
assert.match(a.rendered(),/compact-order/);assert.doesNotMatch(a.rendered(),/id="order-form"|data-line=|messenger-fields|check-messenger/);
assert.match(a.rendered(),/1 шт\./);assert.match(a.rendered(),/2 шт\./);assert.match(a.rendered(),/Себестоимость запчастей/);assert.doesNotMatch(a.rendered(),/Расчётная прибыль|Прибыль до общих расходов|Виктор 50%/);
a.click('toggle-work',{i:'0'});assert.equal(local().orders.at(-1).status,'Готов');assert.match(a.rendered(),/Выдать заказ/);assert.doesNotMatch(a.rendered(),/id="order-form"/);
a.click('toggle-work',{i:'0'});assert.equal(local().orders.at(-1).status,'В работе');
a.click('edit-order',{id:compact.id});assert.match(a.rendered(),/id="order-form"/);a.click('cancel-order-edit');assert.match(a.rendered(),/compact-order/);

b=env(true);b.event({type:'account',signedIn:true,uid:'document-test'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='orders'?[local().orders.at(-1)]:col==='priceItems'?local().priceItems:[],fromCache:false,pending:false});
b.click('nav',{page:'settings'});assert.doesNotMatch(b.rendered(),/manager-phone|Менеджер/);
b.click('open-order',{id:compact.id});assert.doesNotMatch(b.rendered(),/share-manager|Менеджер/);b.click('share-menu',{kind:'orders',id:compact.id});assert.match(b.rendered(),/data-target="max"/);assert.match(b.rendered(),/data-target="telegram"/);
for(const target of ['max','telegram','save','share'])b.click('document-pdf',{kind:'orders',id:compact.id,target});
b.click('document-pdf',{kind:'orders',id:compact.id,target:'manager'});
const pdfs=b.calls.filter(c=>c[0]==='pdf');assert.deepEqual(pdfs.map(c=>c[2]),['max','telegram','save','share']);
assert.ok(pdfs.every(call=>call[3]===''));for(const call of pdfs){const o=JSON.parse(call[1]);assert.equal(o.documentType,'order');assert.equal(o.lines[1].price,180);assert.equal(o.lines[1].quantity,2);assert.ok(!call[1].includes('purchasePrice')&&!call[1].includes('profit')&&!call[1].includes('79785559999'));}
console.log('PASS: compact order on initial save, inline custom work and part, profit, automatic completion and PDF sharing without duplicate manager button or private data.');

// Import an exported local database without losing order numbers.
const remembered=local();const copy=JSON.stringify({...remembered,mode:'local',managerPhone:'+79785559999'});
const orderCount=remembered.orders.length;
storage.delete('gbc.ceh.preview.v1');a=env(false);assert.equal(local().orders.length,0);
a.event({type:'backupImport',payload:copy});assert.equal(local().orders.length,orderCount);
assert.equal(local().counter,Math.max(...remembered.orders.map(x=>x.number)));
a.event({type:'backupImport',payload:'{"schemaVersion":1,"mode":"local","orders":[]}'});assert.equal(local().orders.length,orderCount);
console.log('PASS: local JSON restore, preserved numbers, invalid backup rejected.');

// Issuance records the actual receipt once, after confirmation, with a remaining debt.
a=env(false);a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Выдача тест');
a.click('add-custom',{kind:'work'});a.setLine(0,'name','Работа');a.setLine(0,'price',4000);
a.click('add-custom',{kind:'part'});a.setLine(1,'name','Запчасть');a.setLine(1,'price',1000);a.setLine(1,'purchasePrice',600);
a.click('add-money',{kind:'payments'});a.setMoney('payments',0,'amount',1000);a.setMoney('payments',0,'note','Аванс');
assert.doesNotMatch(a.rendered(),/data-field="purchasePaidDate"|name="diagnostics"|id="order-profit"/);
a.click('save-order');a.click('toggle-work',{i:'0'});const readyForIssue=local().orders.at(-1);
assert.equal(readyForIssue.status,'Готов');assert.equal(readyForIssue.payments[0].amount,1000);
a.click('issue-order');assert.match(a.rendered(),/role="dialog"/);assert.equal(a.map['issue-amount'].value,'4000');
a.click('cancel-issue');assert.equal(local().orders.at(-1).status,'Готов');assert.equal(local().orders.at(-1).payments.length,1);
a.click('issue-order');a.inputId('issue-amount','-5');assert.equal(a.map['issue-confirm'].disabled,true);a.click('confirm-issue');assert.equal(local().orders.at(-1).status,'Готов');
a.inputId('issue-amount','2000');assert.match(a.map['issue-remaining'].textContent,/Остаток долга/);a.click('confirm-issue');
let issuedOrder=local().orders.at(-1);
assert.equal(issuedOrder.status,'Выдан');assert.equal(issuedOrder.payments.length,2);assert.equal(issuedOrder.payments[1].amount,2000);assert.equal(issuedOrder.payments[1].note,'Оплата при выдаче');
assert.equal(issuedOrder.payments.reduce((sum,p)=>sum+p.amount,0),3000);
assert.equal(issuedOrder.completedDate,readyForIssue.completedDate);assert.doesNotMatch(a.rendered(),/role="dialog"|data-act="issue-order"/);
a.click('confirm-issue');assert.equal(local().orders.at(-1).payments.length,2);
a.click('edit-order',{id:issuedOrder.id});assert.equal(a.getField('status'),'Выдан');a.click('save-order');assert.equal(local().orders.at(-1).payments.length,2);
// The cloud write also includes both state and payment in one request.
b=env(true);b.event({type:'account',signedIn:true,uid:'issue-test'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:col==='orders'?[readyForIssue]:col==='priceItems'?local().priceItems:col==='clients'?local().clients:[],fromCache:false,pending:false});
b.click('open-order',{id:readyForIssue.id});b.click('issue-order');assert.equal(b.map['issue-amount'].value,'4000');b.click('confirm-issue');
const issueRequests=b.calls.filter(c=>c[0]==='save');assert.equal(issueRequests.length,1);
const cloudIssued=JSON.parse(issueRequests[0][3]);assert.equal(cloudIssued.status,'Выдан');assert.equal(cloudIssued.payments.length,2);assert.equal(cloudIssued.payments[1].amount,4000);
b.click('confirm-issue');assert.equal(b.calls.filter(c=>c[0]==='save').length,1);
b.event({type:'snapshot',collection:'orders',items:[cloudIssued],fromCache:false,pending:false});b.event({type:'writeOk',collection:'orders',id:cloudIssued.id,number:cloudIssued.number});
assert.doesNotMatch(b.rendered(),/data-act="issue-order"|role="dialog"/);
console.log('PASS: issue payment modal, advance, partial settlement, invalid input, cancel, one atomic local/cloud write.');

// Price categories: dropdown for existing/default categories, plus a custom category.
a=env(false);a.click('nav',{page:'price'});a.click('open-price',{id:'pressure'});
assert.match(a.rendered(),/<select name="category" id="price-category">/);
assert.equal(a.getField('category'),'Диагностика');
for(const cat of ['Подготовка','Диагностика','Механическая обработка','Клапаны','Прочее'])assert.match(a.rendered(),new RegExp('value="'+cat+'"'));
a.changeId('price-category','Прочее');a.set('price',3000);a.click('save-price');
assert.equal(local().priceItems.find(p=>p.id==='pressure').category,'Прочее');
assert.equal(local().priceItems.find(p=>p.id==='pressure').price,3000);
assert.match(a.rendered(),/category-head">Прочее/);
a.click('new-price');assert.equal(a.getField('category'),'Прочее');a.set('name','Ремонт резьбы');a.set('price',1200);
a.changeId('price-category','');assert.equal(a.map['price-custom-category'].hidden,false);
a.click('save-price');assert.equal(local().priceItems.some(p=>p.name==='Ремонт резьбы'),false);
a.inputId('price-category-custom','Ремонт резьбы');a.click('save-price');
const customPrice=local().priceItems.find(p=>p.name==='Ремонт резьбы');assert.equal(customPrice.category,'Ремонт резьбы');
a.click('open-price',{id:customPrice.id});assert.equal(a.getField('category'),'Ремонт резьбы');
a.click('nav',{page:'price'});a.click('new-price');assert.match(a.rendered(),/value="Ремонт резьбы"/);
a.changeId('price-category','');a.inputId('price-category-custom','Другая категория');a.changeId('price-category','Клапаны');assert.equal(a.map['price-custom-category'].hidden,true);
a.set('name','Проверка клапана');a.set('price',100);a.click('save-price');
assert.equal(local().priceItems.find(p=>p.name==='Проверка клапана').category,'Клапаны');
console.log('PASS: existing, standard and new service categories; selection persistence, blank rejection and grouping.');

// Actual accumulated partner accounts; cash and expenses remain independent of analysis.
storage.delete('gbc.ceh.preview.v1');a=env(false);
a.click('new-order');a.set('client','Учёт партнёров');a.click('add-custom',{kind:'work'});a.setLine(0,'name','Работа');a.setLine(0,'price',5000);
a.click('save-order');a.click('toggle-work',{i:'0'});
const ledgerId=local().orders[0].id;
const accountValues=()=>Array.from(a.rendered().matchAll(/class="account-balance money">([^<]+)</g),m=>Number(m[1].replace(/[^\d.,-]/g,'').replace(',','.')));
a.click('nav',{page:'finance'});assert.deepEqual(accountValues(),[0,0]);
a.click('open-order',{id:ledgerId});a.click('issue-order');assert.equal(a.map['issue-amount'].value,'5000');a.click('confirm-issue');
assert.ok(local().orders[0].issuedDate);
a.click('nav',{page:'finance'});assert.deepEqual(accountValues(),[2500,2500]);
a.click('new-withdrawal',{partner:'Виктор'});assert.equal(a.getField('partner'),'Виктор');a.set('amount','1000');a.click('save-expense');
assert.equal(local().expenses[0].kind,'withdrawal');assert.equal(local().expenses[0].partner,'Виктор');assert.deepEqual(accountValues(),[1500,2500]);
a.click('new-expense');assert.match(a.rendered(),/<select name="category"/);a.set('category','Оборудование');a.set('amount','1000');a.click('save-expense');
assert.equal(local().expenses[1].kind,'shared');assert.equal(local().expenses[1].category,'Оборудование');assert.deepEqual(accountValues(),[1000,2000]);
a.click('finance-view',{view:'cash'});assert.match(a.rendered(),/История начислений и списаний/);assert.match(a.rendered(),/Личная выдача · Виктор/);assert.match(a.rendered(),/Оборудование/);
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">3[\s\u00a0]000 ₽/);
a.click('report-period',{period:'today'});assert.deepEqual(accountValues(),[1000,2000]);
a.changeId('report-from','2020-01-01');a.changeId('report-to','2020-12-31');assert.deepEqual(accountValues(),[1000,2000]);assert.match(a.rendered(),/Нет операций за этот период/);
a=env(false);a.click('nav',{page:'finance'});assert.deepEqual(accountValues(),[1000,2000]);
a.click('nav',{page:'orders'});a.click('new-order');a.set('client','Проверка статьи');a.click('add-custom',{kind:'work'});a.setLine(0,'name','Работа');a.setLine(0,'price',5000);
a.click('add-money',{kind:'costs'});a.setMoney('costs',0,'category','Сторонние работы');a.setMoney('costs',0,'amount',600);a.click('save-order');
assert.equal(local().orders.at(-1).costs[0].category,'Сторонние работы');
console.log('PASS: partner dashboard, issue, individual payout, shared category dropdown, cash and period filter, persisted balances and order cost category.');

// Loan and capital accounting in the cash section, including backup/reopen.
storage.delete('gbc.ceh.preview.v1');a=env(false);a.click('nav',{page:'finance'});a.click('finance-view',{view:'cash'});
a.click('new-expense');assert.match(a.rendered(),/value="Зарплата"/);assert.match(a.rendered(),/value="Погашение кредита"/);
assert.doesNotMatch(a.rendered(),/value="Аренда"|value="Налоги и сборы"/);
a.changeId('expense-category','Погашение кредита');assert.match(a.rendered(),/Сначала добавьте кредит/);a.click('nav',{page:'finance'});
a.click('new-contribution');a.set('partner','Виктор');a.set('amount','20000');a.click('save-expense');assert.deepEqual(accountValues(),[0,0]);
a.click('new-contribution');a.set('partner','Тимур');a.set('amount','10000');a.click('save-expense');assert.deepEqual(accountValues(),[0,0]);
a.click('new-obligation');a.set('name','Строительство цеха');a.set('amount','100000');a.set('priorPaid','10000');a.click('save-expense');
assert.equal(local().expenses[2].kind,'obligation');assert.equal(local().expenses[2].priorPaid,10000);
assert.deepEqual(accountValues(),[0,0]);assert.match(a.rendered(),/Остаток долга<\/span><strong class="money">90[\s\u00a0]000 ₽/);
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">30[\s\u00a0]000 ₽/);
const loanId=local().expenses[2].id;
a.click('new-loan-payment',{id:loanId});assert.equal(a.getField('loanId'),loanId);assert.equal(a.getField('category'),'Погашение кредита');
assert.doesNotMatch(a.rendered(),/name="principal"|[Пп]роцент/);
a.set('amount','91000');a.click('save-expense');assert.equal(local().expenses.length,3);
a.set('amount','6000');a.click('save-expense');assert.equal(local().expenses[3].loanId,loanId);assert.equal(local().expenses[3].principal,6000);
assert.deepEqual(accountValues(),[0,0]);assert.match(a.rendered(),/Остаток долга<\/span><strong class="money">84[\s\u00a0]000 ₽/);
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">24[\s\u00a0]000 ₽/);
assert.match(a.rendered(),/Возвратные взносы партнёров/);assert.match(a.rendered(),/Погашен основной долг/);
a.click('new-expense');a.set('category','Зарплата');a.set('amount','4000');a.click('save-expense');assert.deepEqual(accountValues(),[0,0]);
a.click('open-expense',{id:loanId});a.set('amount','11000');a.click('save-expense');assert.equal(local().expenses[2].amount,100000);
a.click('nav',{page:'finance'});assert.match(a.rendered(),/84[\s\u00a0]000 ₽/);
const backupV112=JSON.stringify({...local(),mode:'local',expenses:local().expenses.map(e=>e.loanId?{...e,principal:5000}:e)});storage.delete('gbc.ceh.preview.v1');a=env(false);
a.event({type:'backupImport',payload:backupV112});a.click('nav',{page:'finance'});a.click('finance-view',{view:'cash'});
assert.deepEqual(accountValues(),[0,0]);assert.match(a.rendered(),/Остаток долга<\/span><strong class="money">84[\s\u00a0]000 ₽/);
a.click('new-expense');a.changeId('expense-category','Погашение кредита');assert.match(a.rendered(),/name="loanId"/);a.set('loanId',loanId);a.set('amount','1000');a.click('save-expense');
assert.deepEqual(accountValues(),[0,0]);assert.match(a.rendered(),/Остаток долга<\/span><strong class="money">83[\s\u00a0]000 ₽/);
console.log('PASS: category changes, contributions by partner, credit opening, repayment validation, debt and cash, payroll, backup restore, repayment via dropdown.');

// Finance preview on both tabs; save/share sends the same frozen report snapshot to Android, not customer PDF.
a=env(false);a.click('nav',{page:'finance'});a.click('report-period',{period:'all'});
a.click('finance-report');assert.match(a.rendered(),/ФИНАНСОВЫЙ ОТЧЁТ/);assert.match(a.rendered(),/Всё время/);assert.match(a.rendered(),/Остаток в кассе на/);assert.match(a.rendered(),/Затраты на инструмент и оборудование/);assert.ok(a.rendered().indexOf('Остаток в кассе на')<a.rendered().indexOf('Финансовый результат'));
assert.match(a.rendered(),/Общие обязательства цеха/);assert.match(a.rendered(),/Строительство цеха/);
assert.match(a.rendered(),/Сохранить PDF/);assert.match(a.rendered(),/Поделиться/);assert.match(a.rendered(),/Накопительные счета партнёров/);
a.ctx.GBCNative.back();assert.match(a.rendered(),/PDF-отчёт за период/);
b=env(true);b.event({type:'account',signedIn:true,uid:'report-user'});
for(const col of ['orders','estimates','clients','expenses','priceItems'])b.event({type:'snapshot',collection:col,items:local()[col]||[],fromCache:false,pending:false});
b.click('nav',{page:'finance'});b.click('finance-view',{view:'cash'});b.click('report-period',{period:'all'});b.click('finance-report');
assert.match(b.rendered(),/ФИНАНСОВЫЙ ОТЧЁТ/);assert.match(b.rendered(),/Сформирован/);assert.match(b.rendered(),/Общие списания по статьям/);
b.click('finance-pdf',{target:'save'});
let pc=b.calls.filter(c=>c[0]==='finance-pdf');assert.equal(pc.length,1);assert.equal(pc[0][2],'save');
const report=JSON.parse(pc[0][1]);assert.equal(report.documentType,'finance');assert.equal(report.from,'');assert.equal(report.to,'');assert.equal(report.sections.length,6);assert.equal(report.summary.spendingRows.length,3);assert.ok(report.summary.cashCurrent);assert.ok(report.summary.cashClosing);
b.click('finance-pdf',{target:'share'});pc=b.calls.filter(c=>c[0]==='finance-pdf');assert.equal(pc.length,2);assert.equal(pc[1][2],'share');assert.equal(pc[0][1],pc[1][1]);
b.click('finance-pdf',{target:'manager'});assert.equal(b.calls.filter(c=>c[0]==='finance-pdf').length,2);
assert.equal(b.calls.filter(c=>c[0]==='pdf').length,0);
b.event({type:'account',signedIn:true,uid:'another-user'});b.click('finance-pdf',{target:'save'});assert.equal(b.calls.filter(c=>c[0]==='finance-pdf').length,2);
b.click('nav',{page:'finance'});b.click('finance-report');assert.match(b.rendered(),/report-cash-warning[^>]*>[^<]*не полностью синхронизированные данные/);
console.log('PASS: finance PDF preview, period filter, native save and share, fixed snapshot, no client PDF or cross-account data.');

// Operation journal: existing contributions, repayment creation via expense category,
// independent cash/debt, editing, cancellation, and JSON backup/restore.
storage.delete('gbc.ceh.preview.v1');a=env(false);a.click('nav',{page:'finance'});a.click('finance-view',{view:'cash'});
a.click('new-contribution');a.set('partner','Виктор');a.set('amount','50000');a.set('name','На оборудование');a.click('save-expense');
a.click('new-contribution');a.set('partner','Тимур');a.set('amount','30000');a.click('save-expense');
assert.deepEqual(accountValues(),[0,0]);
assert.match(a.rendered(),/Цех должен по взносам<\/span><strong class="money">80[\s\u00a0]000 ₽/);
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">80[\s\u00a0]000 ₽/);
a.click('new-expense');assert.match(a.rendered(),/value="Возврат взноса партнёру"/);
a.changeId('expense-category','Возврат взноса партнёру');assert.match(a.rendered(),/Долг по взносам на дату операции/);
a.set('amount','50001');a.click('save-expense');assert.equal(local().expenses.length,2);
a.set('amount','20000');a.click('save-expense');assert.equal(local().expenses.length,3);
const refundId=local().expenses[2].id,depositId=local().expenses[0].id;
assert.equal(local().expenses[2].kind,'contributionReturn');
assert.deepEqual(accountValues(),[0,0]);
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">60[\s\u00a0]000 ₽/);
assert.match(a.rendered(),/Цех должен по взносам<\/span><strong class="money">60[\s\u00a0]000 ₽/);
a.click('finance-view',{view:'operations',filter:'contribution'});
assert.match(a.rendered(),/Взнос · Виктор/);assert.match(a.rendered(),/На оборудование/);
assert.match(a.rendered(),/data-id="[^"]+">Изменить/);assert.doesNotMatch(a.rendered(),/Возврат взноса · Виктор/);
a.click('open-expense',{id:depositId});a.set('amount','10000');a.click('save-expense');
assert.equal(local().expenses[0].amount,50000);
a.check('active',false);a.click('save-expense');assert.equal(local().expenses[0].active,true);
a.click('nav',{page:'finance'});a.click('operation-filter',{filter:'contributionReturn'});
assert.match(a.rendered(),/Возврат взноса · Виктор/);assert.doesNotMatch(a.rendered(),/Взнос · Тимур/);
a.click('open-expense',{id:refundId});assert.equal(a.getField('partner'),'Виктор');assert.equal(a.getField('amount'),'20000');
a.set('amount','25000');a.click('save-expense');assert.equal(local().expenses[2].amount,25000);assert.match(a.rendered(),/Возврат взноса · Виктор/);
a.click('finance-view',{view:'cash'});assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">55[\s\u00a0]000 ₽/);
assert.deepEqual(accountValues(),[0,0]);
a.click('finance-report');assert.match(a.rendered(),/Возвратные взносы партнёров/);assert.match(a.rendered(),/Возвращено взносов партнёрам/);
a.ctx.GBCNative.back();
a.click('finance-view',{view:'operations',filter:'contributionReturn'});a.click('open-expense',{id:refundId});a.check('active',false);a.click('save-expense');
assert.equal(local().expenses[2].active,false);assert.match(a.rendered(),/отменено/);
a.click('finance-view',{view:'cash'});assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">80[\s\u00a0]000 ₽/);
const backup166=JSON.stringify({...local(),schemaVersion:2,mode:'local'});storage.delete('gbc.ceh.preview.v1');a=env(false);
a.event({type:'backupImport',payload:backup166});a.click('nav',{page:'finance'});a.click('finance-view',{view:'operations',filter:'contributionReturn'});
assert.match(a.rendered(),/Возврат взноса · Виктор/);assert.match(a.rendered(),/отменено/);
a.click('open-expense',{id:refundId});a.check('active',true);a.click('save-expense');a.click('finance-view',{view:'cash'});
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">55[\s\u00a0]000 ₽/);assert.deepEqual(accountValues(),[0,0]);
console.log('PASS: contribution history, return dropdown, edit/void checks, restored operations, return-only cash/debt, PDF and persistence.');

// Cash-only Fund operations: add, filter, edit, cancel and PDF.
storage.delete('gbc.ceh.preview.v1');a=env(false);a.click('nav',{page:'finance'});a.click('finance-view',{view:'cash'});
assert.match(a.rendered(),/Из Фонда/);assert.match(a.rendered(),/В Фонд/);
a.click('new-fund-in');assert.match(a.rendered(),/Поступление из Фонда/);assert.doesNotMatch(a.rendered(),/name="partner"|name="category"/);
a.set('name','На оборудование');a.set('amount','10000');a.click('save-expense');
a.click('new-fund-out');assert.match(a.rendered(),/Передача средств в Фонд/);
a.set('amount','4000');a.click('save-expense');
assert.equal(local().expenses[0].kind,'fundIn');assert.equal(local().expenses[1].kind,'fundOut');
assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">6[\s\u00a0]000 ₽/);
assert.deepEqual(accountValues(),[0,0]);
a.click('finance-view',{view:'operations',filter:'fund'});
assert.match(a.rendered(),/Поступление из Фонда/);assert.match(a.rendered(),/Передача средств в Фонд/);assert.match(a.rendered(),/На оборудование/);
a.click('open-expense',{id:local().expenses[1].id});a.set('amount','3000');a.click('save-expense');
assert.equal(local().expenses[1].amount,3000);
a.click('finance-view',{view:'cash'});assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">7[\s\u00a0]000 ₽/);
a.click('finance-report');assert.match(a.rendered(),/Поступление из Фонда/);assert.match(a.rendered(),/Передано в Фонд/);
a.ctx.GBCNative.back();
a.click('finance-view',{view:'operations',filter:'fund'});a.click('open-expense',{id:local().expenses[1].id});a.check('active',false);a.click('save-expense');
assert.equal(local().expenses[1].active,false);
a.click('finance-view',{view:'cash'});assert.match(a.rendered(),/Учтённый остаток сейчас<\/span><strong class="money">10[\s\u00a0]000 ₽/);
assert.deepEqual(accountValues(),[0,0]);console.log('PASS: Fund cash controls, journal filter, edit, cancel, PDF and partner accounts.');

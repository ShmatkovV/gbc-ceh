/* Cloud transport for the shared Android/Windows UI. No admin credentials or tokens in the bundle. */
(function(root){
'use strict';
const COLS=['orders','estimates','clients','priceItems','expenses'];
const clone=x=>JSON.parse(JSON.stringify(x));
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id);
const numbered=col=>col==='orders'||col==='estimates';
const counterName=col=>col==='orders'?'orderCounter':'estimateCounter';
const invariant=(ok,msg)=>{if(!ok)throw Error(msg);};
function validateImport(data,C){
 invariant(data&&[C.SCHEMA,2].includes(data.schemaVersion)&&data.mode==='local','Выберите резервную копию локальной базы ГБЦ ЦЕХ.');
 const result={};let count=0;
 for(const col of COLS){
  const list=data[col];invariant(Array.isArray(list),'Неверный раздел: '+col);count+=list.length;
  const ids=new Set(),numbers=new Set();
  result[col]=list.map(row=>{
   invariant(row&&validId(row.id)&&!ids.has(row.id)&&row.schemaVersion===C.SCHEMA&&Number.isSafeInteger(row.revision)&&row.revision>=1&&typeof row.createdAt==='string'&&typeof row.updatedAt==='string','Некорректная запись: '+col);
   ids.add(row.id);
   if(numbered(col)){invariant(Number.isSafeInteger(row.number)&&row.number>0&&!numbers.has(row.number),'Повторный или неверный номер: '+col);numbers.add(row.number);}
   if(col==='orders')C.validateOrder(clone(row));else if(col==='estimates')C.validateEstimate({...clone(row),convertedOrderId:null});else if(col==='clients')C.validateClient(clone(row));else if(col==='priceItems')C.validatePrice(clone(row));else C.validateExpense(clone(row));
   return clone(row);
  });
 }
 invariant(count<=350,'Слишком много записей для единого безопасного переноса (максимум 350). Обратитесь за отдельным переносом.');
 invariant(count>0,'В резервной копии нет записей.');
 const clients=new Set(result.clients.map(x=>x.id)),orders=new Map(result.orders.map(x=>[x.id,x])),estimates=new Map(result.estimates.map(x=>[x.id,x]));
 for(const row of [...result.orders,...result.estimates])invariant(row.clientId==null||clients.has(row.clientId),'Отсутствует связанный клиент: '+row.number);
 for(const row of result.orders)if(row.sourceEstimateId!=null){const e=estimates.get(row.sourceEstimateId);invariant(e&&e.id===row.id&&e.convertedOrderId===row.id&&e.number===row.sourceEstimateNumber,'Нарушена связь сметы и заказа: '+row.number);}
 for(const row of result.estimates)if(row.convertedOrderId!=null){const o=orders.get(row.convertedOrderId);invariant(o&&o.id===row.id&&o.sourceEstimateId===row.id,'Нарушена связь сметы: '+row.number);}
 C.validateExpenseRelations(result.expenses,true);
 const drafts=Object.keys(data.drafts||{}).length;
 return {data:result,count,drafts,orderCounter:Math.max(0,...result.orders.map(x=>x.number)),estimateCounter:Math.max(0,...result.estimates.map(x=>x.number))};
}
function transactionEngine(F,db,uid,C){
 const doc=(col,id)=>{invariant((COLS.includes(col)||col==='meta')&&validId(id),'Неверный идентификатор');return F.doc(db,'users',uid,col,id);};
 const coll=col=>F.collection(db,'users',uid,col);
 const epochRef=doc('meta','writeRevision');
 const readEpoch=async()=>{const snap=await F.getDocFromServer(epochRef);return snap.exists()?snap.data().last:0;};
 const epoch=async tx=>{const snap=await tx.get(epochRef),last=snap.exists()?snap.data().last:0;invariant(Number.isSafeInteger(last)&&last>=0,'Неверная версия базы');return last;};
 const bump=(tx,n)=>tx.set(epochRef,{last:n+1});
 const matchRetry=(prior,v)=>prior.exists()&&prior.data().revision===v.revision&&prior.data().updatedAt===v.updatedAt;
 const checkNew=v=>invariant(v.schemaVersion===1&&v.revision===1&&validId(v.id),'Некорректная новая запись');
 const checkChange=(prior,v)=>{const prev=prior.data();invariant(prev.revision+1===v.revision&&prev.id===v.id&&prev.createdAt===v.createdAt&&prev.schemaVersion===v.schemaVersion,'Запись изменилась на другом устройстве.');};
 async function save(col,id,v,isNewNumber,client){
  invariant(COLS.includes(col)&&validId(id)&&v.id===id,'Неверная запись');
  if(isNewNumber)invariant(numbered(col),'Неверный номер');
  if(client){invariant(numbered(col)&&v.clientId===client.id,'Неверная карточка клиента');checkNew(client);}
  // Read a fresh complete financial snapshot bracketed by the common epoch. Every writer
  // advances the epoch in its transaction; if another device changes anything, retry safely.
  let captured=null,expenses=null;
  if(col==='expenses'){
   captured=await readEpoch();expenses=(await F.getDocsFromServer(coll(col))).docs.map(d=>d.data());
   invariant(await readEpoch()===captured,'Финансы изменились. Повторите после синхронизации.');
  }
  return F.runTransaction(db,async tx=>{
   const last=await epoch(tx),ref=doc(col,id),prior=await tx.get(ref);
   if(matchRetry(prior,v))return prior.data().number??null;
   if(col==='expenses'){
    invariant(last===captured,'Финансы изменились на другом устройстве. Повторите операцию.');
    const old=prior.exists()?prior.data():null;const affected=[v,old].filter(Boolean).map(e=>C.expenseKind(e)==='obligation'?e.id:C.isLoanPayment(e)?e.loanId:null).filter(Boolean);
    C.validateExpenseRelations([...expenses.filter(e=>e.id!==id),C.validateExpense(clone(v))],true,affected);
   }
   if(prior.exists()){
    invariant(!isNewNumber,'Запись с этим ID уже существует.');checkChange(prior,v);
    if(numbered(col))invariant(v.number===prior.data().number,'Нельзя менять номер записи.');
   }else{checkNew(v);invariant(!numbered(col)||isNewNumber,'Не найден исходный заказ.');}
   const clRef=client?doc('clients',client.id):null,cl=clRef?await tx.get(clRef):null;
   if(cl&&cl.exists())invariant(cl.data().createdAt===client.createdAt,'Конфликт карточки клиента.');
   const ctr=isNewNumber?doc('meta',counterName(col)):null,cs=ctr?await tx.get(ctr):null;
   const item=clone(v);if(ctr)item.number=(cs.exists()?cs.data().last:0)+1;
   if(clRef&&!cl.exists())tx.set(clRef,client);
   if(ctr)tx.set(ctr,{last:item.number});
   tx.set(ref,item);bump(tx,last);return item.number??null;
  });
 }
 async function seed(items){
  invariant(Array.isArray(items)&&items.length<=100,'Прайс слишком большой');
  // Small transactions avoid Firestore rule access-call and request size limits.
  for(const item of items){checkNew(item);await F.runTransaction(db,async tx=>{const last=await epoch(tx),ref=doc('priceItems',item.id),prior=await tx.get(ref);if(prior.exists())return;tx.set(ref,item);bump(tx,last);});}
 }
 async function convert(id,revision,supplied){
  invariant(validId(id)&&supplied.id===id&&supplied.sourceEstimateId===id,'Испорченная смета');
  return F.runTransaction(db,async tx=>{
   const last=await epoch(tx),er=doc('estimates',id),or=doc('orders',id),cr=doc('meta','orderCounter');
   const e=await tx.get(er),o=await tx.get(or);invariant(e.exists(),'Смета не найдена');const source=e.data();
   if(source.convertedOrderId===id&&o.exists()&&o.data().sourceEstimateId===id)return o.data().number;
   invariant(!o.exists()&&source.convertedOrderId==null&&source.revision===revision&&source.status==='Согласован','Смета изменилась');
   const counter=await tx.get(cr);const order=C.orderFromEstimate(source);Object.assign(order,{id,lines:clone(source.lines),number:(counter.exists()?counter.data().last:0)+1,createdAt:supplied.createdAt,updatedAt:supplied.updatedAt,acceptedDate:supplied.acceptedDate});
   tx.set(cr,{last:order.number});tx.set(or,order);tx.update(er,{convertedOrderId:id,revision:revision+1,updatedAt:supplied.updatedAt});bump(tx,last);return order.number;
  });
 }
 async function importEmpty(plan){
  // The write epoch prevents concurrent writes while an EMPTY cloud base is being restored.
  invariant(await readEpoch()===0,'Облако уже используется. Автоматический перенос запрещён.');
  for(const col of COLS){const s=await F.getDocsFromServer(coll(col));invariant(s.empty,'В облаке уже есть записи: '+col);}
  const mr=doc('meta','migration'),oc=doc('meta','orderCounter'),ec=doc('meta','estimateCounter');
  // One transaction; no partial import. All document writes are creates, never overwrites.
  await F.runTransaction(db,async tx=>{
   const last=await epoch(tx),m=await tx.get(mr),o=await tx.get(oc),e=await tx.get(ec);
   invariant(last===0&&!m.exists()&&!o.exists()&&!e.exists(),'Облачная база уже используется. Перенос остановлен.');
   tx.set(mr,{version:1,count:plan.count,at:C.timestamp()});bump(tx,0);
   for(const col of COLS)for(const item of plan.data[col])tx.set(doc(col,item.id),item);
   if(plan.orderCounter)tx.set(oc,{last:plan.orderCounter});if(plan.estimateCounter)tx.set(ec,{last:plan.estimateCounter});
  });
 }
 return {save,seed,convert,importEmpty};
}
if(typeof module==='object'&&module.exports){module.exports={transactionEngine,validateImport};return;}
let F,db,auth,stop=[],user=null,writes=0,ready=false;
const C=root.GBC;
const emit=(event)=>root.GBCNative?.onEvent(JSON.stringify(event));
const notice=message=>emit({type:'notice',message});
const error=message=>emit({type:'error',message});
let generation=0;
const clearListeners=()=>{generation++;for(const f of stop)f();stop=[];user=null;};
const sdk=async()=>{
 const base='https://www.gstatic.com/firebasejs/11.10.0/';
 const [app,a,f]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
 F={...app,...a,...f};const firebaseApp=F.initializeApp(root.GBCFirebaseConfig);
 auth=F.getAuth(firebaseApp);await F.setPersistence(auth,F.browserLocalPersistence);
 db=F.initializeFirestore(firebaseApp,{localCache:F.memoryLocalCache()});
 F.onAuthStateChanged(auth,async account=>{
  clearListeners();const current=generation;
  if(!account){emit({type:'account',signedIn:false});return;}
  try{
   // Read a harmless document before presenting any workspace. Rules enforce the exact owner.
   await F.getDocFromServer(F.doc(db,'users',account.uid,'meta','writeRevision'));
   if(current!==generation)return;
   user=account;emit({type:'account',signedIn:true,uid:user.uid,email:user.email,name:user.displayName});
   for(const col of COLS){stop.push(F.onSnapshot(F.collection(db,'users',user.uid,col),{includeMetadataChanges:true},snap=>{
    if(current===generation)emit({type:'snapshot',collection:col,items:snap.docs.map(d=>d.data()),fromCache:snap.metadata.fromCache,pending:snap.metadata.hasPendingWrites});
   },err=>{if(current===generation)emit({type:'syncError',collection:col,message:'Не удалось получить данные: '+(err.code||'ошибка связи')});}));}
  }catch(e){if(current!==generation)return;await F.signOut(auth);error('Доступ не подтверждён. Войдите под разрешённым аккаунтом при наличии интернета.');}
 });
};
let loginBusy=false;
function ensure(){invariant(user&&db&&auth?.currentUser?.uid===user.uid,'Войдите в разрешённый аккаунт.');return transactionEngine(F,db,user.uid,C);}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);}
function inputFile(){document.getElementById('cloud-import').value='';document.getElementById('cloud-import').click();}
root.GBCBridge={
 ready(){if(ready)return;ready=true;sdk().catch(()=>{emit({type:'account',signedIn:false});error('Не удалось подключить облако. Проверьте интернет и обновите страницу.');});},
 async login(){if(loginBusy)return;if(!auth){error('Firebase не загрузился. Обновите страницу.');return;}loginBusy=true;try{const p=new F.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await F.signInWithPopup(auth,p);}catch(e){error('Вход не выполнен. Проверьте интернет, разрешение всплывающих окон и аккаунт.');}finally{loginBusy=false;}},
 async logout(){if(writes){error('Дождитесь сохранения операций.');return;}if(auth)await F.signOut(auth);},
 async saveEntity(collection,id,payload,newOrder,clientPayload){let active=user?.uid;writes++;emit({type:'writePending',collection,id});try{const number=await ensure().save(collection,id,JSON.parse(payload),newOrder,clientPayload?JSON.parse(clientPayload):null);if(user?.uid===active)emit({type:'writeOk',collection,id,number});}catch(e){if(user?.uid===active)emit({type:'writeError',collection,id,message:'Сервер не подтвердил запись. Черновик сохранён. '+(e.message||'')});}finally{writes--; }},
 async seedPrices(raw){writes++;try{await ensure().seed(JSON.parse(raw));emit({type:'seedOk'});}catch(e){error('Прайс не сохранён. '+(e.message||''));}finally{writes--; }},
 async convertEstimate(id,revision,raw){writes++;const active=user?.uid;try{const number=await ensure().convert(id,revision,JSON.parse(raw));if(user?.uid===active)emit({type:'conversionOk',id,number});}catch(e){if(user?.uid===active)emit({type:'conversionError',id,message:'Смета не перенесена. '+(e.message||'')});}finally{writes--; }},
 printOrder(name){const old=document.title;document.title=name||'ГБЦ ЦЕХ';try{root.print();}finally{document.title=old;}},
 exportBackup(raw){download('GBC_CEH_backup_'+C.localDay()+'.json',raw,'application/json;charset=utf-8');},
 importCloudBackup:inputFile,
 dialPhone(number){if(/^\+?[0-9]{7,15}$/.test(number))root.location.href='tel:'+number;},
 requestMessengerIcons(){},checkMessenger(){notice('На компьютере откройте нужный мессенджер самостоятельно.');}
};
if('serviceWorker' in navigator&&root.isSecureContext)navigator.serviceWorker.register('/sw.js').catch(()=>{});
document.getElementById('cloud-import').addEventListener('change',async e=>{
 const file=e.target.files?.[0];e.target.value='';if(!file)return;
 if(file.size>32*1024*1024){error('Резервная копия слишком большая.');return;}
 try{const engine=ensure(),plan=validateImport(JSON.parse(await file.text()),C);const description=COLS.map((col,i)=>['Заказы','Сметы','Клиенты','Прайс','Финансовые операции'][i]+': '+plan.data[col].length).join('\n');
 if(!root.confirm('Перенести в ПУСТОЕ облако, сохранив номера и суммы?\n'+description+(plan.drafts?'\nНесохранённых черновиков: '+plan.drafts+'. Они останутся в исходной копии.':'')+'\nНе закрывайте программу до подтверждения.'))return;
 writes++;try{await engine.importEmpty(plan);notice('Перенос подтверждён сервером. Проверьте заказы и итог кассы.');}finally{writes--;}
 }catch(e){error('Перенос не выполнен: '+(e.message||''));}
});
})(typeof window==='undefined'?globalThis:window);

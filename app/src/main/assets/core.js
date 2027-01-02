(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.GBC=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const ESTIMATE_STATUSES=['Черновик','На согласовании','Согласован'];
const PARTNERS=['Виктор','Тимур'];
const LOAN_CATEGORY='Погашение кредита';
const CONTRIBUTION_RETURN_CATEGORY='Возврат взноса партнёру';
const EXPENSE_CATEGORIES=['Оборудование','Инструмент','Расходные материалы','Зарплата','Коммунальные услуги','Транспорт и доставка','Ремонт и обслуживание',LOAN_CATEGORY,'Прочее'];
const LEGACY_EXPENSE_CATEGORIES=['Аренда','Налоги и сборы'];
const DIRECT_COST_CATEGORIES=['Материалы','Сторонние работы','Расходные материалы','Транспорт и доставка','Прочее'];
const expenseKind=e=>['withdrawal','contribution','contributionReturn','obligation','fundIn','fundOut'].includes(e.kind)?e.kind:'shared';
const expenseCategory=(value,categories=EXPENSE_CATEGORIES)=>(categories.includes(value)||(categories===EXPENSE_CATEGORIES&&LEGACY_EXPENSE_CATEGORIES.includes(value)))?value:'Прочее';
const isFundTransfer=e=>['fundIn','fundOut'].includes(expenseKind(e));
const isLoanPayment=e=>expenseKind(e)==='shared'&&e.category===LOAN_CATEGORY;
const loanPrincipal=e=>isLoanPayment(e)?integer(e.amount,'Сумма платежа'):0;
const SCHEMA=1,STATUSES=['Принят','Дефектовка','Ожидает согласования','В работе','Ожидает запчасти','Готов','Выдан','Отменён'];
const CATALOG=[
 ['wash','Мойка ГБЦ','ГБЦ',1500,'Подготовка'],
 ['assembly','Разборка / сборка ГБЦ','ГБЦ',1500,'Подготовка'],
 ['pressure','Опрессовка ГБЦ','ГБЦ',2500,'Диагностика'],
 ['grind','Шлифовка ГБЦ','ГБЦ',2000,'Механическая обработка'],
 ['guide','Замена направляющей втулки','шт.',600,'Клапаны'],
 ['seat','Обработка фаски седла','шт.',300,'Клапаны'],
 ['valve','Обработка фаски клапана','шт.',150,'Клапаны'],
 ['lap','Притирка клапана','шт.',250,'Клапаны'],
 ['seal','Замена маслосъёмного колпачка','шт.',100,'Клапаны']
];
const timestamp=()=>new Date().toISOString();
const localDay=(d=new Date())=>{const t=new Date(d); if(Number.isNaN(t.getTime()))return '';return new Date(t.getTime()-t.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const uid=()=>globalThis.crypto?.randomUUID?.()||'id-'+Date.now().toString(36)+'-'+Array.from(globalThis.crypto?.getRandomValues?.(new Uint32Array(2))||[Math.random()*1e9,Math.random()*1e9],n=>Math.floor(n).toString(36)).join('-');
const integer=(n,label='Сумма',max=1000000000)=>{if(n===''||n===null||n===undefined||!Number.isSafeInteger(Number(n))||Number(n)<0||Number(n)>max)throw new Error(label+': укажи целое число от 0 до '+max);return Number(n)};
const title=(s,label='Наименование')=>{s=String(s??'').trim();if(!s)throw new Error(label+': заполните поле');return s.slice(0,200)};
const fresh=(id=uid())=>({id,schemaVersion:SCHEMA,revision:1,createdAt:timestamp(),updatedAt:timestamp()});
const evolve=(prev,data)=>({...data,id:prev.id,schemaVersion:prev.schemaVersion||SCHEMA,revision:prev.revision+1,createdAt:prev.createdAt,updatedAt:timestamp()});
const defaultPrices=()=>CATALOG.map(([id,name,unit,price,category])=>({...fresh(id),name,unit,price,category,active:true}));
const snapshotLine=(price,qty=1)=>({id:uid(),kind:'work',serviceId:price.id||null,name:title(price.name),unit:'шт.',quantity:integer(qty,'Количество',10000),price:integer(price.price)});
const totalLines=(lines=[])=>lines.reduce((s,l)=>s+integer(l.price)*integer(l.quantity,'Количество',10000),0);
const payments=(o)=> (o.payments||[]).reduce((s,p)=>s+integer(p.amount),0);
const directCosts=(o)=> (o.costs||[]).reduce((s,p)=>s+integer(p.amount),0);
const orderTotal=o=>totalLines(o.lines||[]);
const balance=o=>orderTotal(o)-payments(o);
const blankOrder=()=>({...fresh(),number:null,acceptedDate:localDay(),dueDate:'',completedDate:'',issuedDate:'',clientId:null,client:'',phone:'',messengers:[],car:'',engine:'',vin:'',detail:'ГБЦ',status:'Принят',notes:'',diagnostics:'',lines:[],payments:[],costs:[]});
const lineKind=l=>l.kind==='part'?'part':l.kind==='work'||(!l.kind&&!!l.serviceId)?'work':'unknown';
const hasPurchase=l=>l.purchasePrice!==null&&l.purchasePrice!==undefined&&l.purchasePrice!==''&&Number.isSafeInteger(Number(l.purchasePrice))&&Number(l.purchasePrice)>=0&&Number(l.purchasePrice)<=1000000000;
const isDone=o=>['Готов','Выдан'].includes(o.status);
/** Historical ready/issued records without per-line flags retain their completed status. */
const workIsDone=(line,order)=>lineKind(line)==='work'&&(typeof line.workDone==='boolean'?line.workDone:isDone(order));
function materializeChecklist(order){
 return {...order,lines:(order.lines||[]).map(l=>{
   if(lineKind(l)==='work')return {...l,workDone:workIsDone(l,order)};
   const next={...l};delete next.workDone;return next;
 })};
}
function workProgress(order){
 const works=(order.lines||[]).filter(l=>lineKind(l)==='work');
 const done=works.filter(l=>workIsDone(l,order)).length;
 const unknown=(order.lines||[]).filter(l=>lineKind(l)==='unknown').length;
 return {total:works.length,done,unknown,allDone:works.length>0&&done===works.length&&unknown===0};
}
function reconcileWorkStatus(order,today=localDay()){
 const p=workProgress(order);
 if(order.status==='В работе'&&p.allDone)return {...order,status:'Готов',completedDate:today};
 // A checked operation can be undone before issue. New/expanded work reopens a ready order.
 if(order.status==='Готов'&&p.done<p.total)return {...order,status:'В работе',completedDate:''};
 return order;
}
function toggleWork(order,index,today=localDay()){
 if(['Выдан','Отменён'].includes(order.status))throw Error('Заказ закрыт');
 let v=materializeChecklist(order);
 const l=v.lines[index];if(!l||lineKind(l)!=='work')throw Error('Отмечать можно только работу');
 l.workDone=!l.workDone;
 if(v.status!=='Готов')v.status='В работе';
 return reconcileWorkStatus(v,today);
}

const validDate=d=>{if(typeof d!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d))return false;const ms=Date.parse(d+'T00:00:00Z');return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,10)===d;};
const inPeriod=(d,from='',to='')=>validDate(d)&&(!from||d>=from)&&(!to||d<=to);
function validateLine(l){
 const kind=lineKind(l);
 const v={...l,kind,name:title(l.name),unit:'шт.',quantity:integer(l.quantity,'Количество',10000),price:integer(l.price)};
 if(kind==='part'){
   v.purchasePrice=l.purchasePrice===null||l.purchasePrice===undefined||l.purchasePrice===''?null:integer(l.purchasePrice,'Закупочная цена');
   v.purchasePaidDate=String(l.purchasePaidDate||'');
   if(v.purchasePaidDate&&(!inPeriod(v.purchasePaidDate,'',localDay())||v.purchasePrice===null))throw Error('Для оплаты закупки укажите закупочную цену и дату не позже сегодня');
 }else{
   delete v.purchasePrice;delete v.purchasePaidDate;
 }
 return v;
}
function validateOrder(o){
 const next={...o,client:title(o.client,'Клиент / сервис'),detail:title(o.detail,'Деталь'),car:String(o.car||'').trim().slice(0,150),engine:String(o.engine||'').trim().slice(0,120),vin:vinKey(o.vin),phone:String(o.phone||'').slice(0,80),notes:String(o.notes||'').slice(0,10000),diagnostics:String(o.diagnostics||'').slice(0,10000)};
 if(next.clientId!==null&&next.clientId!==undefined&&!/^[A-Za-z0-9_-]{1,100}$/.test(next.clientId))throw Error('Некорректная ссылка на клиента');
 next.clientId=next.clientId||null;
 if(!STATUSES.includes(next.status))throw new Error('Проверь статус');
 if(!validDate(next.acceptedDate))throw new Error('Укажи дату приёмки');
 if(next.dueDate&&(!validDate(next.dueDate)||next.dueDate<next.acceptedDate))throw new Error('Проверь срок выдачи');
 if(next.vin&&!validVin(next.vin))throw new Error('VIN: 17 символов, без I, O и Q (или оставьте пустым)');
 next.messengers=allowedMessengers(o.messengers,o.phone);
 next.lines=materializeChecklist({...next,lines:(next.lines||[]).map(validateLine)}).lines;
 Object.assign(next,reconcileWorkStatus(next));
 next.completedDate=isDone(next)?String(next.completedDate||''):'';
 if(next.completedDate&&!inPeriod(next.completedDate,next.acceptedDate,localDay()))throw Error('Дата выполнения должна быть от даты приёмки до сегодняшнего дня');
 next.issuedDate=next.status==='Выдан'?String(next.issuedDate||''):'';
 if(next.status!=='Выдан')delete next.issuedAt;
 if(next.issuedDate&&!inPeriod(next.issuedDate,next.acceptedDate,localDay()))throw Error('Неверная дата выдачи');
 if(next.lines.length>500)throw Error('В заказе не более 500 строк');
 if(next.lines.some(l=>l.quantity===0))throw new Error('Количество работ должно быть больше нуля');
 for(const k of ['payments','costs'])next[k]=(next[k]||[]).map(p=>({...p,amount:integer(p.amount,'Сумма'),date:p.date||localDay(),note:String(p.note||'').slice(0,200),...(k==='costs'?{category:expenseCategory(p.category,DIRECT_COST_CATEGORIES)}:{})})).filter(p=>p.amount>0);
 return next;
}
const blankEstimate=()=>({...blankOrder(),status:'Черновик',convertedOrderId:null});
function validateEstimate(o){
 if(!ESTIMATE_STATUSES.includes(o.status))throw new Error('Проверь статус предварительного заказ-наряда');
 if(o.convertedOrderId)throw new Error('Предварительный заказ-наряд уже преобразован');
 const v=validateOrder({...o,status:'Принят',payments:[],costs:[]});
 v.status=o.status;v.convertedOrderId=null;
 if(v.lines.length>500)throw new Error('В смете не более 500 строк');
 v.lines=v.lines.map(l=>{const x={...l,kind:l.kind==='part'?'part':'work'};delete x.purchasePaidDate;delete x.workDone;return x;});
 return v;
}
/** Record the last payment and issue the ready order as a single transaction. */
function issueOrder(o,amount,date=localDay()){
 if(o.status!=='Готов')throw Error('Выдать можно только готовый заказ');
 const sum=integer(amount,'Оплата клиента');
 if(!inPeriod(date,o.acceptedDate,localDay()))throw Error('Неверная дата оплаты / выдачи');
 const issuedAt=timestamp();
 const next={...o,status:'Выдан',issuedDate:date,issuedAt,payments:(o.payments||[]).map(p=>({...p}))};
 if(sum>0)next.payments.push({id:uid(),date,createdAt:issuedAt,amount:sum,note:'Оплата при выдаче'});
 return validateOrder(next);
}
function orderMoney(o){
 let works=0,parts=0,unknownRevenue=0,partCost=0,missingPurchase=0,unknownLines=0;
 for(const l of o.lines||[]){
   const value=integer(l.price)*integer(l.quantity,'Количество',10000);
   if(lineKind(l)==='part'){
     parts+=value;
     if(hasPurchase(l))partCost+=integer(l.purchasePrice,'Закупочная цена')*integer(l.quantity,'Количество',10000);
     else missingPurchase++;
   }else if(lineKind(l)==='work')works+=value;
   else{unknownRevenue+=value;unknownLines++;}
 }
 const otherCosts=directCosts(o);
 const total=works+parts+unknownRevenue;
 return {works,parts,unknownRevenue,partCost,missingPurchase,unknownLines,total,otherCosts,partMargin:missingPurchase?null:parts-partCost,profit:missingPurchase||unknownLines?null:total-partCost-otherCosts};
}
function periodRange(kind,now=new Date()){
 const end=new Date(now);const to=localDay(end);let start=new Date(end);
 switch(kind){
 case 'today':break;
 case 'week':start.setDate(start.getDate()-((start.getDay()+6)%7));break;
 case 'month':start.setDate(1);break;
 case 'year':start.setMonth(0,1);break;
 case 'all':return {from:'',to:''};
 default:throw Error('Неизвестный период');
 }
 return {from:localDay(start),to};
}
function financialAnalysis(orders,expenses,from='',to='',basis='completed'){
 if((from&&!inPeriod(from))||(to&&!inPeriod(to))||(from&&to&&from>to))throw Error('Проверьте границы периода');
 const base=report(orders,expenses,from,to);
 const active=orders.filter(o=>o.status!=='Отменён');
 const completed=active.filter(isDone);
 const undatedCompleted=completed.filter(o=>!inPeriod(o.completedDate)).length;
 const picked=(basis==='accepted'?active:completed).filter(o=>inPeriod(basis==='accepted'?o.acceptedDate:o.completedDate,from,to));
 const sums={works:0,parts:0,unknownRevenue:0,partCost:0,missingPurchase:0,unknownLines:0,total:0,otherCosts:0};
 for(const o of picked){const a=orderMoney(o);for(const k of Object.keys(sums))sums[k]+=a[k];}
 const partMargin=sums.missingPurchase||sums.unknownLines?null:sums.parts-sums.partCost;
 const profit=sums.missingPurchase||sums.unknownLines?null:sums.total-sums.partCost-sums.otherCosts-base.overhead;
 // Only purchases with an explicit actual payment date enter the cash ledger.
 let paidPurchases=0,purchasesWithoutDate=0,unknownPurchaseAll=0;
 for(const o of orders)for(const l of o.lines||[])if(lineKind(l)==='part'){
   if(!hasPurchase(l)){unknownPurchaseAll++;continue;}
   const amount=integer(l.purchasePrice)*integer(l.quantity,'Количество',10000);
   if(!amount)continue;
   if(!inPeriod(l.purchasePaidDate)){purchasesWithoutDate++;continue;}
   if(inPeriod(l.purchasePaidDate,from,to))paidPurchases+=amount;
 }
 return {...base,...sums,picked,undatedCompleted,partMargin,profit,partnerShare:profit===null?null:Math.max(profit,0)/2,paidPurchases,purchasesWithoutDate,unknownPurchaseAll,cashNet:base.netCash-paidPurchases};
}
const estimateTotals=o=>{const works=totalLines((o.lines||[]).filter(l=>l.kind!=='part')),parts=totalLines((o.lines||[]).filter(l=>l.kind==='part'));return {works,parts,total:works+parts};};
function orderFromEstimate(estimate){
 const e=validateEstimate(estimate);
 if(e.status!=='Согласован')throw new Error('Сначала согласуйте предварительный заказ-наряд');
 if(!e.number)throw new Error('Сначала сохраните предварительный заказ-наряд');
 if(!e.lines.length)throw new Error('Добавьте работы или запчасти');
 return validateOrder({...blankOrder(),id:e.id,clientId:e.clientId||null,client:e.client,phone:e.phone,messengers:e.messengers||[],car:e.car,engine:e.engine,vin:e.vin,detail:e.detail,notes:e.notes,diagnostics:e.diagnostics,lines:e.lines.map(l=>({...l})),sourceEstimateId:e.id,sourceEstimateNumber:e.number});
}
function validatePrice(p){return {...p,name:title(p.name),unit:title(p.unit,'Единица'),price:integer(p.price,'Цена'),category:title(p.category||'Прочее'),active:!!p.active}}
function report(orders,expenses,from='',to=''){
 const matchDate=d=>(!from||d>=from)&&(!to||d<=to);
 const noncancel=orders.filter(o=>o.status!=='Отменён');
 const invoiced=noncancel.filter(o=>matchDate(o.acceptedDate)).reduce((s,o)=>s+orderTotal(o),0);
 const receipts=orders.flatMap(o=>o.payments||[]).filter(p=>matchDate(p.date)).reduce((s,p)=>s+integer(p.amount),0);
 const orderCosts=orders.flatMap(o=>o.costs||[]).filter(p=>matchDate(p.date)).reduce((s,p)=>s+integer(p.amount),0);
 const activeExpenses=expenses.filter(e=>e.active!==false&&matchDate(e.date));
 const shared=activeExpenses.filter(e=>expenseKind(e)==='shared');
 const principal=shared.reduce((s,e)=>s+loanPrincipal(e),0);
 const overhead=shared.reduce((s,e)=>s+integer(e.amount),0)-principal;
 const withdrawals=activeExpenses.filter(e=>expenseKind(e)==='withdrawal').reduce((s,e)=>s+integer(e.amount),0);
 const contributions=activeExpenses.filter(e=>expenseKind(e)==='contribution').reduce((s,e)=>s+integer(e.amount),0);
 const contributionReturns=activeExpenses.filter(e=>expenseKind(e)==='contributionReturn').reduce((s,e)=>s+integer(e.amount),0);
 const fundIn=activeExpenses.filter(e=>expenseKind(e)==='fundIn').reduce((s,e)=>s+integer(e.amount),0);
 const fundOut=activeExpenses.filter(e=>expenseKind(e)==='fundOut').reduce((s,e)=>s+integer(e.amount),0);
 const receivables=noncancel.reduce((s,o)=>s+Math.max(0,balance(o)),0);
 return {invoiced,receipts,orderCosts,overhead,withdrawals,contributions,contributionReturns,fundIn,fundOut,loanPrincipal:principal,netCash:receipts+contributions+fundIn-orderCosts-overhead-principal-withdrawals-contributionReturns-fundOut,receivables,orders:noncancel.filter(o=>matchDate(o.acceptedDate)).length};
}

/** Opening obligations are records of existing debt, not current cash receipts. */
function validateExpense(e){
 const kind=expenseKind(e),amount=integer(e.amount,'Сумма'),personal=['withdrawal','contribution','contributionReturn'].includes(kind),active=e.active!==false;
 if(!validDate(e.date))throw Error('Укажите корректную дату');
 if(personal&&(!PARTNERS.includes(e.partner)||amount<=0))throw Error('Выберите партнёра и укажите сумму больше нуля');
 if(isFundTransfer(e)&&amount<=0)throw Error('Укажите сумму перевода больше нуля');
 const v={...e,kind,category:kind==='shared'?expenseCategory(e.category):kind==='withdrawal'?'Личная выдача':kind==='contribution'?'Взнос партнёра':kind==='contributionReturn'?CONTRIBUTION_RETURN_CATEGORY:kind==='fundIn'?'Поступление из Фонда':kind==='fundOut'?'Передача средств в Фонд':'Кредит / заём',
   partner:personal?e.partner:null,amount,active};
 delete v.loanId;delete v.principal;delete v.priorPaid;
 if(kind==='obligation'){
   if(amount<=0)throw Error('Укажите первоначальную сумму кредита больше нуля');
   v.name=title(e.name,'Название кредита');
   v.priorPaid=integer(e.priorPaid??0,'Погашено до начала учёта');
   if(v.priorPaid>amount)throw Error('Уже погашенный долг не может превышать сумму кредита');
 }else{
   v.name=String(e.name||'').trim().slice(0,200)||(kind==='withdrawal'?'Выдача '+e.partner:kind==='contribution'?'Взнос '+e.partner:kind==='contributionReturn'?'Возврат взноса: '+e.partner:v.category);
   if(isLoanPayment(v)){
     if(!/^[A-Za-z0-9_-]{1,100}$/.test(String(e.loanId||'')))throw Error('Выберите кредит из общих обязательств');
     v.loanId=e.loanId;v.principal=amount; // legacy v1.12 field retained as a mirror only
     if(amount<=0)throw Error('Укажите сумму платежа больше нуля');
   }
 }
 return v;
}
/** Interest-free workshop debt: every recorded repayment reduces the principal in full. */
function obligationSummary(expenses,today=localDay()){
 const active=expenses.filter(e=>e.active!==false&&inPeriod(e.date,'',today));
 const obligations=active.filter(e=>expenseKind(e)==='obligation').map(e=>{
   const payments=active.filter(x=>isLoanPayment(x)&&x.loanId===e.id);
   const priorPaid=integer(e.priorPaid??0),principal=payments.reduce((sum,p)=>sum+loanPrincipal(p),0),amount=integer(e.amount);
   return {...e,amount,priorPaid,principal,paid:priorPaid+principal,remaining:amount-priorPaid-principal,payments};
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const sum=k=>obligations.reduce((s,x)=>s+x[k],0);
 return {obligations,total:sum('amount'),paid:sum('paid'),remaining:sum('remaining')};
}
/** Refundable partner contributions are a cash liability, not a profit accrual.
 * All existing contribution records retain their immutable ids and dates. */
function partnerContributionSummary(expenses,from='',to='',today=localDay()){
 if(!validDate(today)||(from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to))throw Error('Проверьте границы периода');
 const active=expenses.filter(e=>e.active!==false&&inPeriod(e.date,'',today)&&['contribution','contributionReturn'].includes(expenseKind(e)));
 const sum=(rows,kind)=>rows.filter(e=>expenseKind(e)===kind).reduce((a,e)=>a+integer(e.amount),0);
 const accounts=PARTNERS.map(name=>{
   const rows=active.filter(e=>e.partner===name),selected=rows.filter(e=>inPeriod(e.date,from,to)),before=from?rows.filter(e=>e.date<from):[];
   const contributed=sum(rows,'contribution'),returned=sum(rows,'contributionReturn');
   const opening=sum(before,'contribution')-sum(before,'contributionReturn'),periodContributed=sum(selected,'contribution'),periodReturned=sum(selected,'contributionReturn');
   return {name,contributed,returned,remaining:contributed-returned,opening,periodContributed,periodReturned,closing:opening+periodContributed-periodReturned};
 });
 const total=key=>accounts.reduce((a,e)=>a+e[key],0);
 return {accounts,contributed:total('contributed'),returned:total('returned'),remaining:total('remaining'),opening:total('opening'),periodContributed:total('periodContributed'),periodReturned:total('periodReturned'),closing:total('closing')};
}
/** Date-only ledger: contributions and returns on the same day are netted together.
 * Validate the entire projected history, including edits and cancellations. */
function validateContributionRelations(rows){
 for(const partner of PARTNERS){
   const days=new Map();
   for(const e of rows){
     if(e.active===false||e.partner!==partner)continue;
     const kind=expenseKind(e);
     if(kind!=='contribution'&&kind!=='contributionReturn')continue;
     if(!validDate(e.date))throw Error('Укажите корректную дату взноса или возврата');
     days.set(e.date,(days.get(e.date)||0)+(kind==='contribution'?1:-1)*integer(e.amount));
   }
   let debt=0;
   for(const day of [...days.keys()].sort()){
     debt+=days.get(day);
     if(debt<0)throw Error('Возврат взноса превышает задолженность перед партнёром «'+partner+'» на дату '+day+'. Проверьте сумму, дату и предыдущие взносы.');
   }
 }
 return true;
}
function validateExpenseRelations(rows,allowLegacyOverpayment=false,affectedLoanIds=null){
 validateContributionRelations(rows);
 const active=rows.filter(e=>e.active!==false),loans=new Map(active.filter(e=>expenseKind(e)==='obligation').map(e=>[e.id,e])),principal=new Map();
 for(const p of active.filter(isLoanPayment)){
   const loan=loans.get(p.loanId);
   if(!loan)throw Error('Платёж должен быть связан с действующим кредитом. Нельзя отменить кредит с проведёнными платежами.');
   if(p.date<loan.date)throw Error('Дата платежа не может быть раньше даты кредита');
   const total=(principal.get(loan.id)||0)+loanPrincipal(p);
   if(total+integer(loan.priorPaid??0)>integer(loan.amount)){
     const legacy=active.filter(e=>isLoanPayment(e)&&e.loanId===loan.id);
     const oldValid=allowLegacyOverpayment&&(!affectedLoanIds||!affectedLoanIds.includes(loan.id))&&legacy.every(e=>Number.isSafeInteger(Number(e.principal))&&Number(e.principal)>=0&&Number(e.principal)<=Number(e.amount))&&legacy.reduce((sum,e)=>sum+Number(e.principal),integer(loan.priorPaid??0))<=integer(loan.amount);
     if(!oldValid)throw Error('Сумма платежей превышает остаток по кредиту «'+loan.name+'»');
   }
   principal.set(loan.id,total);
 }
 return true;
}
/** Date of payment of the entire order total (not including a customer's overpayment). */
function fullPaymentDate(o,today=localDay()){
 const target=orderTotal(o);
 if(target===0)return '';
 let total=0;
 const rows=(o.payments||[]).filter(p=>inPeriod(p.date,'',today)).slice().sort((a,b)=>a.date.localeCompare(b.date));
 for(const p of rows){total+=integer(p.amount);if(total>=target)return p.date;}
 return null;
}
/** Account credits use confirmed issued and fully paid orders. An old issued
 * order without an exact issuance date has a clearly marked dated estimate. */
function partnerLedger(orders,expenses,from='',to='',today=localDay()){
 if(!validDate(today)||(from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to))throw Error('Проверьте границы периода');
 const entries=[],pending={unpaid:0,unpriced:0,undated:0,legacy:0};
 for(const o of orders){
   if(o.status!=='Выдан')continue;
   if(balance(o)>0){pending.unpaid++;continue;}
   const payDate=fullPaymentDate(o,today);
   if(payDate===null){pending.undated++;continue;}
   const dates=[o.issuedDate,o.completedDate,payDate].filter(d=>inPeriod(d,'',today));
   if(!dates.length||!inPeriod(o.issuedDate,'',today)&&!inPeriod(o.completedDate,'',today)&&!payDate){pending.undated++;continue;}
   const date=dates.sort().at(-1);
   const m=orderMoney(o);
   if(m.profit===null){pending.unpriced++;continue;}
   const estimated=!inPeriod(o.issuedDate,'',today);
   if(estimated)pending.legacy++;
   // The accounting day is independent of when a historical record was entered.
   // Preserve the actual recording order within that day where possible.
   const times=[];
   if(o.issuedDate===date&&Number.isFinite(Date.parse(o.issuedAt)))times.push(Date.parse(o.issuedAt));
   if(payDate===date){
     let paid=0;
     const rows=(o.payments||[]).filter(p=>inPeriod(p.date,'',date)).slice().sort((a,b)=>a.date.localeCompare(b.date)||(Date.parse(a.createdAt)||0)-(Date.parse(b.createdAt)||0));
     for(const p of rows){
       paid+=integer(p.amount);
       if(paid>=orderTotal(o)){if(Number.isFinite(Date.parse(p.createdAt)))times.push(Date.parse(p.createdAt));break;}
     }
   }
   entries.push({type:'profit',id:o.id,date,at:times.length?Math.max(...times):null,amount:m.profit,vik:m.profit/2,tim:m.profit/2,estimated,number:o.number,client:o.client});
 }
 for(const e of expenses){
   if(e.active===false||!inPeriod(e.date,'',today))continue;
   const kind=expenseKind(e);if(!['shared','withdrawal'].includes(kind))continue;
   const amount=integer(e.amount);
   if(kind==='withdrawal'){
     if(!PARTNERS.includes(e.partner)){pending.undated++;continue;}
     const delta=-amount;
     entries.push({type:kind,id:e.id,date:e.date,at:Number.isFinite(Date.parse(e.createdAt))?Date.parse(e.createdAt):null,amount,partner:e.partner,name:e.name,vik:e.partner==='Виктор'?delta:0,tim:e.partner==='Тимур'?delta:0});
   }else entries.push({type:'shared',id:e.id,date:e.date,at:Number.isFinite(Date.parse(e.createdAt))?Date.parse(e.createdAt):null,amount,category:expenseCategory(e.category),name:e.name,loanId:e.loanId,principal:isLoanPayment(e)?loanPrincipal(e):null,vik:-amount/2,tim:-amount/2});
 }
 // Apply each transaction to the running balance, with no negative carry.
 // For legacy date-only records, apply unknown-time deductions before all
 // timestamped entries and unknown-time credits after them. Use stable IDs
 // to break ties. Never subtract more than is already on an account.
 const sortTime=e=>e.at===null?(e.vik<0||e.tim<0?-Infinity:Infinity):e.at;
 entries.sort((a,b)=>a.date.localeCompare(b.date)||(sortTime(a)-sortTime(b))||a.id.localeCompare(b.id));
 const running={vik:0,tim:0};
 for(const e of entries){
   for(const key of ['vik','tim']){
     e[key+'Requested']=e[key];
     e[key]=Math.max(-running[key],e[key])||0;
     running[key]+=e[key];
   }
 }
 const selected=entries.filter(e=>inPeriod(e.date,from,to)).reverse();
 const before=from?entries.filter(e=>e.date<from):[];
 const sums=(list,key)=>list.reduce((s,e)=>s+e[key],0);
 const byPartner=(name,key)=>{
   const opening=sums(before,key),delta=sums(selected,key);
   return {name,current:sums(entries,key),opening,credits:sums(selected.filter(e=>e.type==='profit'),key),shared:-sums(selected.filter(e=>e.type==='shared'),key)||0,withdrawn:-sums(selected.filter(e=>e.type==='withdrawal'),key)||0,closing:opening+delta};
 };
 const shared=selected.filter(e=>e.type==='shared');
 const categories=[...EXPENSE_CATEGORIES,...LEGACY_EXPENSE_CATEGORIES].map(category=>({category,amount:sums(shared.filter(e=>e.category===category),'amount')})).filter(e=>e.amount>0);
 return {accounts:[byPartner('Виктор','vik'),byPartner('Тимур','tim')],entries:selected,pending,categories,
   grossProfit:sums(selected.filter(e=>e.type==='profit'),'amount'),sharedTotal:sums(shared,'amount'),
   withdrawalTotal:sums(selected.filter(e=>e.type==='withdrawal'),'amount')};
}
/** One data snapshot for the on-screen printable report and the native PDF. No client records. */
function financeReportData(orders,expenses,from='',to='',basis='completed',today=localDay()){
 if(!validDate(today)||!['completed','accepted'].includes(basis))throw Error('Проверьте параметры отчёта');
 const r=financialAnalysis(orders,expenses,from,to,basis),all=financialAnalysis(orders,expenses,'',today,'completed'),ledger=partnerLedger(orders,expenses,from,to,today),loans=obligationSummary(expenses,today),deposits=partnerContributionSummary(expenses,from,to,today);
 const fmtMoney=n=>n===null?'Не рассчитано':new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n||0)+' ₽';
 const money=(label,value)=>[label,fmtMoney(value)];
 const sections=[];
 const table=(title,columns,rows,note='',widths=null)=>sections.push({title,columns,rows,note,widths});
 const two=['Показатель','Значение'];
 const before=from?new Date(Date.parse(from+'T00:00:00Z')-86400000).toISOString().slice(0,10):'';
 const opening=before?financialAnalysis(orders,expenses,'',before,'completed').cashNet:0;
 // Cash is independent of the order-profit calculation basis. Spend is taken
 // from active cash expense records, not from partner accruals or estimates.
 const spend=(category,start,end)=>expenses.filter(e=>e.active!==false&&expenseKind(e)==='shared'&&expenseCategory(e.category)===category&&inPeriod(e.date,start,end)).reduce((sum,e)=>sum+integer(e.amount),0);
 const equipment=spend('Оборудование',from,to),instrument=spend('Инструмент',from,to);
 const equipmentAll=spend('Оборудование','',today),instrumentAll=spend('Инструмент','',today);
 const cashNote='По зарегистрированным поступлениям и списаниям; не результат пересчёта наличных.';
 const cashWarning=all.purchasesWithoutDate||all.unknownPurchaseAll?'Остаток может быть завышен: есть запчасти без даты оплаты поставщику или без закупочной цены.':'';
 const summary={
   cashCurrent:fmtMoney(all.cashNet),cashClosing:fmtMoney(opening+r.cashNet),
   cashNote,cashWarning,
   spendingRows:[
     ['Оборудование',fmtMoney(equipment),fmtMoney(equipmentAll)],
     ['Инструмент',fmtMoney(instrument),fmtMoney(instrumentAll)],
     ['Итого инструмент и оборудование',fmtMoney(equipment+instrument),fmtMoney(equipmentAll+instrumentAll)]
   ]
 };
 table('Финансовый результат',two,[
   ['Принято заказов',String(r.orders)],money('Сумма принятых заказов',r.invoiced),
   ['Заказов в расчёте',String(r.picked.length)],money('Выручка за работы',r.works),money('Продажа запчастей',r.parts),
   ...(r.unknownLines?[money('Выручка без определённого типа',r.unknownRevenue)]:[]),
   money('Сумма заказов в расчёте',r.total),money(r.missingPurchase?'Известная себестоимость запчастей':'Себестоимость запчастей',-r.partCost),money('Маржа на запчастях',r.partMargin),
   money('Прочие прямые расходы',-r.otherCosts),money('Общие расходы за период',-r.overhead),money(basis==='accepted'?'Расчётный результат (прогноз)':'Расчётный результат после расходов',r.profit)
 ],basis==='accepted'?'По дате приёмки, включая незавершённые заказы: это прогноз, не начисленная прибыль.':'По дате выполнения, включая готовые и выданные заказы с задолженностью. Это расчёт, а не начисления партнёрам.');
 table('Движение кассы',two,[
   money('Учтённый остаток на начало',opening),money('Получено от клиентов',r.receipts),money('Внесено партнёрами',r.contributions),money('Возвращено взносов партнёрам',-r.contributionReturns),
   money('Поступление из Фонда',r.fundIn),money('Передано в Фонд',-r.fundOut),
   money('Оплачено за запчасти',-r.paidPurchases),money('Прямые расходы заказов',-r.orderCosts),money('Общие расходы',-r.overhead),
   money('Погашение кредитов',-r.loanPrincipal),money('Личные выдачи партнёрам',-r.withdrawals),money('Движение за период',r.cashNet),
   money('Учтённый остаток на конец периода',opening+r.cashNet),money('Учтённый остаток на дату отчёта',all.cashNet),money('Долги клиентов (все даты)',all.receivables)
 ],'Касса отражает зарегистрированные оплаты. Погашение кредита, взносы, возвраты взносов и переводы между цехом и Фондом не относятся к прибыли цеха.');
 const accounts=ledger.accounts;
 table('Накопительные счета партнёров',['Показатель',...accounts.map(a=>a.name)],[
   ['Остаток на начало',...accounts.map(a=>fmtMoney(a.opening))],['Начислено по оплаченным и выданным заказам',...accounts.map(a=>fmtMoney(a.credits))],
   ['Общие списания (вкл. кредиты)',...accounts.map(a=>fmtMoney(-a.shared))],
   ['Личные выдачи',...accounts.map(a=>fmtMoney(-a.withdrawn))],['Остаток на конец периода',...accounts.map(a=>fmtMoney(a.closing))],['Текущий остаток на дату отчёта',...accounts.map(a=>fmtMoney(a.current))]
 ],'Общие расходы и платежи по кредитам распределяются 50/50 в пределах остатка. Личные выдачи уменьшают счёт получателя. Счета не уходят в минус; превышение остатка не переносится. Взносы и возвраты учитываются только в кассе и долгах по взносам. Переводы с Фондом изменяют только кассу.',[0.52,0.24,0.24]);
 table('Общие списания по статьям',two,[
   ...(ledger.categories.length?ledger.categories.map(e=>money(e.category,e.amount)):[['Нет списаний за период','0 ₽']]),money('Общие списания всего',ledger.sharedTotal),money('Списано со счёта Виктора',accounts[0].shared),money('Списано со счёта Тимура',accounts[1].shared)
 ],'Полные суммы операций в кассе, включая кредиты. С накопительных счетов списывается только доступный остаток; погашение кредитов не является расходом при расчёте прибыли.');
 const depositAccounts=deposits.accounts;
 table('Возвратные взносы партнёров',['Показатель',...depositAccounts.map(a=>a.name)],[
   ['Долг по взносам на начало',...depositAccounts.map(a=>fmtMoney(a.opening))],
   ['Внесено за период',...depositAccounts.map(a=>fmtMoney(a.periodContributed))],
   ['Возвращено за период',...depositAccounts.map(a=>fmtMoney(a.periodReturned))],
   ['Долг на конец периода',...depositAccounts.map(a=>fmtMoney(a.closing))],
   ['Всего внесено до даты отчёта',...depositAccounts.map(a=>fmtMoney(a.contributed))],
   ['Всего возвращено до даты отчёта',...depositAccounts.map(a=>fmtMoney(a.returned))],
   ['Осталось вернуть на дату отчёта',...depositAccounts.map(a=>fmtMoney(a.remaining))]
 ],'Общий долг по взносам: '+fmtMoney(deposits.remaining)+'. Возвраты не уменьшают прибыль и накопительные счета.',[0.52,0.24,0.24]);
 const loanRows=loans.obligations.map(o=>[o.name,fmtMoney(o.amount),fmtMoney(o.paid),fmtMoney(o.remaining),fmtMoney(o.payments.filter(p=>inPeriod(p.date,from,to)).reduce((sum,p)=>sum+integer(p.amount),0))]);
 table('Общие обязательства цеха',['Кредит / заём','Сумма','Погашено','Остаток','Платежи за период'],[
   ...loanRows,['ИТОГО',fmtMoney(loans.total),fmtMoney(loans.paid),fmtMoney(loans.remaining),fmtMoney(r.loanPrincipal)]
 ],'Сумма, погашено и остаток — на дату отчёта; платежи — за выбранный период. Кредиты беспроцентные. Долг по кредитам и взносам вместе: '+fmtMoney(loans.remaining+deposits.remaining)+'.',[0.32,0.17,0.17,0.17,0.17]);
 const notes=[];
 if(r.missingPurchase||r.unknownLines)notes.push('Прибыль не рассчитана полностью: '+r.missingPurchase+' поз. без закупочной цены; '+r.unknownLines+' поз. без определённого типа.');
 if(r.undatedCompleted&&basis==='completed')notes.push('В базе '+r.undatedCompleted+' выполненных заказов без даты выполнения.');
 if(all.purchasesWithoutDate||all.unknownPurchaseAll)notes.push('Касса неполная: '+all.purchasesWithoutDate+' поз. без даты оплаты поставщику и '+all.unknownPurchaseAll+' поз. без закупочной цены (вся база). Известная себестоимость учтена в расчёте прибыли.');
 if(ledger.pending.unpaid||ledger.pending.unpriced||ledger.pending.undated)notes.push('Не начислено партнёрам (вся база): '+ledger.pending.unpaid+' выданных заказов с долгом; '+ledger.pending.unpriced+' без полной себестоимости; '+ledger.pending.undated+' без достоверной даты или данных.');
 if(ledger.pending.legacy)notes.push('У '+ledger.pending.legacy+' старых выданных заказов дата начисления расчётная.');
 if(loans.obligations.some(o=>o.remaining<0))notes.push('Есть кредит с переплатой: проверьте историю платежей.');
 return {documentType:'finance',generatedDate:today,from,to,basis,summary,sections,notes};
}
const normalizeName=s=>String(s||'').trim().toLocaleLowerCase('ru-RU').replace(/\s+/g,' ');
function phoneKey(s){
 let digits=String(s||'').replace(/\D/g,'');
 if(digits.length===11&&digits[0]==='8')digits='7'+digits.slice(1);
 if(digits.length===10)digits='7'+digits;
 return digits.length>=7&&digits.length<=15?digits:'';
}
// Strict, dialable number. Unlike the matching key, a typed international prefix is preserved.
function dialNumber(raw){
 const value=String(raw||'').trim();
 if(!/^\+?[0-9\s().-]+$/.test(value))return '';
 let digits=value.replace(/\D/g,'');
 const plus=value.startsWith('+');
 if(!plus&&digits.startsWith('00')){digits=digits.slice(2);return /^[1-9][0-9]{6,14}$/.test(digits)?'+'+digits:'';}
 if(plus)return /^[1-9][0-9]{6,14}$/.test(digits)?'+'+digits:'';
 if(digits.length===11&&/^[78]/.test(digits))return '+7'+digits.slice(1);
 if(digits.length===10)return '+7'+digits;
 return /^[0-9]{7,15}$/.test(digits)?digits:'';
}
function phoneList(s){
 const vals=Array.isArray(s)?s:String(s||'').split(/[;,\n]+/);
 const seen=new Set(),out=[];
 for(const raw of vals){const v=String(raw||'').trim().slice(0,80);if(!v)continue;const k=phoneKey(v)||normalizeName(v);if(!seen.has(k)){seen.add(k);out.push(v);}}
 return out;
}
const blankClient=()=>({...fresh(),name:'',phones:[],messengers:[],vehicles:[],notes:''});
const vehicleKey=v=>v.vin?'vin:'+String(v.vin).trim().toUpperCase():'car:'+normalizeName(v.car)+'|'+normalizeName(v.engine);
function validateClient(o){
 const next={...o,name:title(o.name,'Имя / организация'),phones:phoneList(o.phones),notes:String(o.notes||'').trim().slice(0,2000)};
 if(next.phones.length>20)throw Error('Не более 20 телефонов в карточке');
 next.messengers=allowedMessengers(o.messengers,next.phones);
 const vehicleIds=new Set(),vehicleKeys=new Set();
 next.vehicles=(o.vehicles||[]).map(v=>({id:v.id||uid(),car:String(v.car||'').trim().slice(0,150),engine:String(v.engine||'').trim().slice(0,120),vin:vinKey(v.vin)})).filter(v=>v.car||v.engine||v.vin).map(v=>{
    if(v.vin&&!validVin(v.vin))throw Error('VIN: 17 символов, без I, O и Q (или оставьте пустым)');
    if(vehicleIds.has(v.id))throw Error('Повтор идентификатора автомобиля');vehicleIds.add(v.id);return v;
 }).filter(v=>{const key=vehicleKey(v);if(vehicleKeys.has(key))return false;vehicleKeys.add(key);return true;});
 if(next.vehicles.length>50)throw Error('Не более 50 автомобилей в карточке');
 return next;
}
function clientFromRecord(o,id){
 const vehicles=(o.car||o.engine||o.vin)?[{id:uid(),car:o.car||'',engine:o.engine||'',vin:o.vin||''}]:[];
 return validateClient({...blankClient(),...(id?{id}:{}),name:o.client,phones:phoneList(o.phone),messengers:allowedMessengers(o.messengers,o.phone),vehicles});
}
const linkedRecords=(client,orders,estimates=[])=>[...orders,...estimates].filter(o=>o.clientId===client.id);
function clientProjection(client,orders,estimates=[]){
 const related=linkedRecords(client,orders,estimates);
 const phones=phoneList([...(client.phones||[]),...related.flatMap(o=>phoneList(o.phone))]);
 const vehicles=[],seen=new Set();
 const all=[...(client.vehicles||[]),...related.filter(o=>o.car||o.engine||o.vin).map(o=>({id:'record-'+o.id,car:o.car||'',engine:o.engine||'',vin:o.vin||''}))];
 for(const v of all){const key=vehicleKey(v);if(!seen.has(key)){seen.add(key);vehicles.push(v);}}
 const messengers=allowedMessengers(mergeMessengers(client.messengers||[],...related.map(o=>allowedMessengers(o.messengers,o.phone))),phones);
 return {...client,phones,vehicles,messengers};
}
function phoneCandidates(record,clients){
 const keys=new Set(phoneList(record.phone).map(phoneKey).filter(Boolean));
 if(!keys.size)return [];
 return clients.filter(c=>(c.phones||[]).some(p=>keys.has(phoneKey(p))));
}
function matchClient(record,clients){
 const candidates=phoneCandidates(record,clients).filter(c=>normalizeName(c.name)===normalizeName(record.client));
 return candidates.length===1?candidates[0]:null;
}
function clientMatches(c,query){
 const q=normalizeName(query);if(!q)return true;
 const words=[c.name,...(c.phones||[]),...(c.vehicles||[]).flatMap(v=>[v.car,v.engine,v.vin])];
 if(words.some(x=>normalizeName(x).includes(q)))return true;
 if(/^[+\d\s()-]+$/.test(q)){
   const digits=q.replace(/\D/g,'');
   return !!digits&&(c.phones||[]).some(p=>String(p).replace(/\D/g,'').includes(digits)||(phoneKey(p)||'').includes(phoneKey(q)||digits));
 }
 return false;
}
function clientHistory(client,orders,estimates=[]){
 const sorted=xs=>xs.slice().sort((a,b)=>String(b.acceptedDate||'').localeCompare(String(a.acceptedDate||''))||(b.number||0)-(a.number||0));
 const own=orders.filter(o=>o.clientId===client.id);
 return {closed:sorted(own.filter(o=>o.status==='Выдан')),cancelled:sorted(own.filter(o=>o.status==='Отменён')),active:sorted(own.filter(o=>!['Выдан','Отменён'].includes(o.status))),estimates:sorted(estimates.filter(o=>o.clientId===client.id)),possible:sorted(orders.filter(o=>!o.clientId&&phoneCandidates(o,[client]).length===1))};
}

const VIN_PATTERN=/^[A-HJ-NPR-Z0-9]{17}$/;
const vinKey=s=>String(s||'').toUpperCase().replace(/[\s-]/g,'');
const validVin=s=>VIN_PATTERN.test(vinKey(s));
function lookupVin(vin,clients=[],orders=[],estimates=[]){
 const key=vinKey(vin);
 if(!validVin(key))return {status:'invalid',candidates:[],car:'',engine:''};
 const matches=[];
 for(const client of clients)for(const v of client.vehicles||[])if(vinKey(v.vin)===key)matches.push({car:v.car||'',engine:v.engine||'',source:'Карточка клиента'});
 for(const o of orders)if(vinKey(o.vin)===key&&o.status!=='Отменён')matches.push({car:o.car||'',engine:o.engine||'',source:'Рабочий заказ'});
 for(const o of estimates)if(vinKey(o.vin)===key)matches.push({car:o.car||'',engine:o.engine||'',source:'Предварительный заказ'});
 if(!matches.length)return {status:'not_found',candidates:[],car:'',engine:''};
 const unique=(key)=>{const a=new Map();for(const m of matches){if(m[key])a.set(normalizeName(m[key]),m[key]);}return [...a.values()];};
 const cars=unique('car'),engines=unique('engine'),candidates=[],seen=new Set();
 for(const m of matches){const k=normalizeName(m.car)+'|'+normalizeName(m.engine);if((m.car||m.engine)&&!seen.has(k)){seen.add(k);candidates.push(m);}}
 return {status:cars.length>1||engines.length>1?'conflict':'found',candidates,car:cars.length===1?cars[0]:'',engine:engines.length===1?engines[0]:''};
}
const MESSENGER_CHANNELS=['max','telegram'];
const MESSENGER_STATES=['unknown','yes','not_found','no'];
function mergeMessengers(...lists){
 const map=new Map();
 for(const list of lists)for(const e of (Array.isArray(list)?list:[])){
   const key=phoneKey(e.phoneKey);
   if(!key)continue;
   if(!map.has(key))map.set(key,{phoneKey:key});
   const target=map.get(key);
   for(const channel of MESSENGER_CHANNELS){
     const x=e[channel];
     if(!x||!MESSENGER_STATES.includes(x.status)||typeof x.updatedAt!=='string'||!Number.isFinite(Date.parse(x.updatedAt)))continue;
     const at=new Date(x.updatedAt).toISOString();
     if(!target[channel]||at>=target[channel].updatedAt)target[channel]={status:x.status,updatedAt:at};
   }
 }
 return [...map.values()].filter(e=>MESSENGER_CHANNELS.some(channel=>e[channel]));
}
function messengerForPhone(entries,phone){
 const key=phoneKey(phone);
 const row=key?mergeMessengers(entries).find(x=>x.phoneKey===key):null;
 return {phoneKey:key,max:row?.max?.status||'unknown',telegram:row?.telegram?.status||'unknown'};
}
function setMessenger(entries,phone,channel,status,at=timestamp()){
 const key=phoneKey(phone);
 if(!key||!MESSENGER_CHANNELS.includes(channel)||!MESSENGER_STATES.includes(status))throw Error('Проверьте номер и статус мессенджера');
 return mergeMessengers(entries,[{phoneKey:key,[channel]:{status,updatedAt:at}}]);
}
function allowedMessengers(entries,phones){
 const valid=new Set(phoneList(phones).map(phoneKey).filter(Boolean));
 return mergeMessengers(entries).filter(e=>valid.has(e.phoneKey)).slice(0,20);
}
function knownMessengers(phone,clientId,clients){
 const key=phoneKey(phone);if(!key)return [];
 if(clientId){
   const c=clients.find(x=>x.id===clientId);
   return c?allowedMessengers(c.messengers||[],[phone]):[];
 }
 const contacts=clients.filter(c=>(c.phones||[]).some(p=>phoneKey(p)===key));
 return contacts.length===1?allowedMessengers(contacts[0].messengers||[],[phone]):[];
}

return {SCHEMA,STATUSES,ESTIMATE_STATUSES,CATALOG,PARTNERS,EXPENSE_CATEGORIES,LEGACY_EXPENSE_CATEGORIES,LOAN_CATEGORY,CONTRIBUTION_RETURN_CATEGORY,DIRECT_COST_CATEGORIES,expenseKind,expenseCategory,isFundTransfer,isLoanPayment,validateExpense,validateExpenseRelations,validateContributionRelations,obligationSummary,partnerContributionSummary,fullPaymentDate,partnerLedger,financeReportData,timestamp,localDay,uid,integer,title,fresh,evolve,defaultPrices,snapshotLine,totalLines,payments,directCosts,orderTotal,balance,blankOrder,validateOrder,issueOrder,blankEstimate,validateEstimate,estimateTotals,orderFromEstimate,validatePrice,report,lineKind,hasPurchase,isDone,inPeriod,orderMoney,periodRange,financialAnalysis,normalizeName,phoneKey,dialNumber,phoneList,blankClient,validateClient,clientFromRecord,clientProjection,phoneCandidates,matchClient,clientMatches,clientHistory,vinKey,validVin,lookupVin,MESSENGER_CHANNELS,MESSENGER_STATES,mergeMessengers,messengerForPhone,setMessenger,allowedMessengers,knownMessengers,workIsDone,materializeChecklist,workProgress,reconcileWorkStatus,toggleWork};
});

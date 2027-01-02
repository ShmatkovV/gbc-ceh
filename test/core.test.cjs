const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/core.js');
const prices=C.defaultPrices();
assert.equal(prices.length,9);
assert.equal(prices.find(p=>p.id==='guide').price,600);
let o=C.blankOrder();o.client='Виктор / тест';o.car='Nissan';o.engine='TD27T';
o.lines=[C.snapshotLine(prices.find(p=>p.id==='pressure')),C.snapshotLine(prices.find(p=>p.id==='guide'),16),C.snapshotLine(prices.find(p=>p.id==='wash'))];
o=C.validateOrder(o);assert.equal(C.orderTotal(o),13600);
const oldLine=o.lines.find(l=>l.serviceId==='guide');
const nextPrice=C.evolve(prices.find(p=>p.id==='guide'),{...prices.find(p=>p.id==='guide'),price:800});
assert.equal(oldLine.price,600);
assert.equal(C.snapshotLine(nextPrice,16).price,800);assert.equal(C.orderTotal(o),13600);
o.payments=[{amount:5000,date:o.acceptedDate,note:'Аванс'}];o.costs=[{amount:700,date:o.acceptedDate,note:'Запчасти'}];
assert.equal(C.balance(o),8600);assert.equal(C.directCosts(o),700);
const e={...C.fresh(),name:'Расход',date:o.acceptedDate,amount:900,active:true};
const r=C.report([o],[e],o.acceptedDate,o.acceptedDate);
assert.deepEqual(r,{invoiced:13600,receipts:5000,orderCosts:700,overhead:900,withdrawals:0,contributions:0,contributionReturns:0,fundIn:0,fundOut:0,loanPrincipal:0,netCash:3400,receivables:8600,orders:1});
assert.equal(C.report([{...o,status:'Отменён'}],[],o.acceptedDate,o.acceptedDate).invoiced,0);
assert.equal(C.report([{...o,status:'Отменён'}],[],o.acceptedDate,o.acceptedDate).receipts,5000);
const changed=C.evolve(o,{...o,client:'Другой'});assert.equal(changed.revision,2);assert.equal(o.id,changed.id);assert.equal(o.createdAt,changed.createdAt);
assert.throws(()=>C.validatePrice({...prices[0],price:-1}));
assert.throws(()=>C.validateOrder({...o,vin:'123'}));
assert.throws(()=>C.validateOrder({...o,lines:[{...o.lines[0],quantity:0}]}));
assert.equal(C.validatePrice({...prices[0],price:'2500'}).price,2500);
assert.equal(C.report([o],[e],'2050-01-01','2050-01-31').receipts,0);
console.log('PASS: checks on catalog, immutable price snapshots, validation, payments, expenses, dates, revision.');
let estimate=C.blankEstimate();estimate.client='Клиент';estimate.number=7;
estimate.lines=[{...C.snapshotLine(prices[0]),kind:'work'},{...C.snapshotLine({name:'Комплект',price:1800,unit:'шт.'}),kind:'part'}];
estimate=C.validateEstimate(estimate);
assert.deepEqual(C.estimateTotals(estimate),{works:1500,parts:1800,total:3300});
assert.throws(()=>C.orderFromEstimate(estimate),/согласуйте/);
assert.throws(()=>C.validateEstimate({...estimate,status:'Готов'}));
assert.throws(()=>C.validateEstimate({...estimate,convertedOrderId:'already'}));
estimate.status='Согласован';
const converted=C.orderFromEstimate(estimate);
assert.equal(converted.id,estimate.id);assert.equal(converted.number,null);
assert.equal(converted.sourceEstimateNumber,7);assert.equal(converted.status,'Принят');
assert.equal(C.orderTotal(converted),3300);assert.equal(converted.lines[1].kind,'part');
assert.notEqual(converted.lines,estimate.lines);
assert.equal(C.report([],[],estimate.acceptedDate,estimate.acceptedDate).invoiced,0);
console.log('PASS: preliminary statuses, separated totals, conversion, immutable copied line items.');
// Finance: completed work is counted on completion, actual payments on their own dates.
const done=C.validateOrder({...C.blankOrder(),number:8,client:'Клиент для отчёта',acceptedDate:'2025-03-01',status:'Готов',completedDate:'2025-03-10',
 lines:[{...C.snapshotLine({name:'Работы',unit:'ГБЦ',price:10000}),kind:'work'},
 {...C.snapshotLine({name:'Втулки',unit:'шт.',price:500},16),kind:'part',purchasePrice:375,purchasePaidDate:'2025-03-05'}],
 costs:[{amount:300,date:'2025-03-04'}],payments:[{amount:10000,date:'2025-03-10'},{amount:8000,date:'2025-04-01'}]});
const exp=[{name:'Газ',amount:700,date:'2025-03-10',active:true},{name:'Аренда',amount:1000,date:'2025-04-01',active:true}];
const m=C.orderMoney(done);
assert.equal(m.works,10000);assert.equal(m.parts,8000);assert.equal(m.partCost,6000);assert.equal(m.partMargin,2000);assert.equal(m.profit,11700);
let f=C.financialAnalysis([done],exp,'2025-03-10','2025-03-10');
assert.equal(f.picked.length,1);assert.equal(f.profit,11000);assert.equal(f.partnerShare,5500);
assert.equal(f.receipts,10000);assert.equal(f.paidPurchases,0);assert.equal(f.cashNet,9300);
f=C.financialAnalysis([done],exp,'2025-03-01','2025-03-31');
assert.equal(f.profit,11000);assert.equal(f.paidPurchases,6000);assert.equal(f.cashNet,3000);
assert.equal(f.partnerShare*2,f.profit);
f=C.financialAnalysis([done],exp,'2025-04-01','2025-04-30');assert.equal(f.picked.length,0);assert.equal(f.receipts,8000);assert.equal(f.profit,-1000);assert.equal(f.partnerShare,0);assert.equal(f.cashNet,7000);
assert.equal(C.financialAnalysis([done],[],'2025-03-01','2025-03-01','accepted').picked.length,1);
assert.equal(C.financialAnalysis([done],[],'2025-03-01','2025-03-01','completed').picked.length,0);
const missing={...done,lines:[...done.lines.slice(0,1),{...done.lines[1],purchasePrice:null,purchasePaidDate:''}]};
assert.equal(C.financialAnalysis([missing],[],'2025-03-01','2025-03-31').partnerShare,null);
assert.equal(C.financialAnalysis([{...done,completedDate:''}],[],'','').undatedCompleted,1);
assert.equal(C.financialAnalysis([{...done,status:'Отменён'}],[],'2025-03-01','2025-03-31').picked.length,0);
assert.equal(C.financialAnalysis([{...done,status:'Отменён'}],[],'2025-03-01','2025-03-31').paidPurchases,6000);
assert.equal(C.orderMoney({...done,lines:[{name:'Неизвестный тип',quantity:1,price:50}]}).profit,null);
assert.equal(C.orderMoney({...done,lines:[{name:'Нулевая закупка',quantity:1,price:50,kind:'part',purchasePrice:0}],costs:[]}).profit,50);
assert.equal(C.financialAnalysis([{...done,lines:[{name:'Пример',quantity:1,price:101,kind:'work'}],costs:[]}],[],'','').partnerShare,50.5);
assert.throws(()=>C.validateOrder({...done,lines:[{...done.lines[1],purchasePrice:null}]}),/закупочную цену/);
assert.throws(()=>C.validateOrder({...done,lines:[{...done.lines[1],purchasePrice:-1}]}));
assert.throws(()=>C.financialAnalysis([],[],'2025-03-11','2025-03-10'));
assert.throws(()=>C.financialAnalysis([],[],'2025-02-31','2025-03-10'));
const date=new Date(2025,2,12,12);
assert.deepEqual(C.periodRange('today',date),{from:'2025-03-12',to:'2025-03-12'});
assert.deepEqual(C.periodRange('week',date),{from:'2025-03-10',to:'2025-03-12'});
assert.deepEqual(C.periodRange('month',date),{from:'2025-03-01',to:'2025-03-12'});
assert.deepEqual(C.periodRange('year',date),{from:'2025-01-01',to:'2025-03-12'});
assert.deepEqual(C.periodRange('all',date),{from:'',to:''});
const purchasedQuote=C.validateEstimate({...C.blankEstimate(),client:'Клиент',number:9,status:'Согласован',lines:[{...done.lines[1],purchasePaidDate:''}]});
assert.equal(purchasedQuote.lines[0].purchasePrice,375);
assert.equal(C.orderFromEstimate(purchasedQuote).lines[0].purchasePrice,375);
assert.equal(C.orderFromEstimate(purchasedQuote).lines[0].purchasePaidDate,'');
assert.equal(C.financialAnalysis([],[],'','').profit,0);
console.log('PASS: purchase and sales prices, completed vs accepted dates, cash purchases, custom periods, half rubles, unknown costs, conversion.');
// Client directory: normalized phones, stable ids, multiple vehicles and closed history.
assert.equal(C.phoneKey('8 (904) 322-35-12'),'79043223512');
assert.equal(C.phoneKey('+7 904 322 35 12'),'79043223512');
assert.equal(C.phoneKey('9043223512'),'79043223512');
assert.deepEqual(C.phoneList(['8 (904) 322-35-12','+7 904 322 35 12','+7 900 000 00 01']),['8 (904) 322-35-12','+7 900 000 00 01']);
const person=C.validateClient({...C.blankClient(),name:' Александр ',phones:['+7 900 000 00 01','8(904)3223512'],vehicles:[{car:'Nissan Terrano',engine:'TD27T',vin:''},{car:'BMW X5',engine:'M57',vin:''}]});
assert.equal(person.name,'Александр');assert.equal(person.vehicles.length,2);
assert.throws(()=>C.validateClient({...person,vehicles:[{car:'X',vin:'ABC'}]}),/VIN/);
assert.equal(C.matchClient({client:'  АЛЕКСАНДР ',phone:'+7 (904) 322-35-12'},[person]).id,person.id);
assert.equal(C.matchClient({client:'Другой Александр',phone:'+7 (904) 322-35-12'},[person]),null);
assert.equal(C.matchClient({client:'Александр',phone:''},[person]),null);
assert.equal(C.matchClient({client:'Александр',phone:person.phones[0]},[person,{...person,id:'second'}]),null);
const historyOrders=[
 {id:'closed',clientId:person.id,client:'Александр',phone:person.phones[0],car:'Nissan Terrano',engine:'TD27T',vin:'',acceptedDate:'2025-01-03',status:'Выдан'},
 {id:'active',clientId:person.id,client:'Александр',phone:'+7 900 000 00 02',car:'Kia Ceed',engine:'G4FC',acceptedDate:'2025-01-04',status:'В работе'},
 {id:'cancelled',clientId:person.id,status:'Отменён',acceptedDate:'2025-01-03'},
 {id:'possible',client:'Александр',phone:'8(904)3223512',status:'Выдан',acceptedDate:'2025-01-02'},
 {id:'unrelated',clientId:'other-id',phone:person.phones[0],status:'Выдан'}];
const projection=C.clientProjection(person,historyOrders,[]);
assert.equal(projection.vehicles.length,3);assert.equal(projection.phones.length,3);
assert.equal(C.clientMatches(projection,'90432235'),true);
assert.equal(C.clientMatches(projection,'KIA'),true);
assert.equal(C.clientMatches(projection,'M57'),true);
assert.equal(C.clientMatches(projection,'unknown'),false);
const hist=C.clientHistory(projection,historyOrders,[]);
assert.deepEqual(hist.closed.map(o=>o.id),['closed']);
assert.deepEqual(hist.active.map(o=>o.id),['active']);
assert.deepEqual(hist.cancelled.map(o=>o.id),['cancelled']);
assert.deepEqual(hist.possible.map(o=>o.id),['possible']);
const quoteWithClient=C.validateEstimate({...C.blankEstimate(),client:person.name,number:12,clientId:person.id,status:'Согласован',lines:[C.snapshotLine(prices[0])]});
assert.equal(C.orderFromEstimate(quoteWithClient).clientId,person.id);
assert.equal(C.clientFromRecord({client:'Тест',phone:'89001234567',car:'Volvo',engine:'D5'}).vehicles[0].engine,'D5');
assert.throws(()=>C.validateOrder({...done,clientId:'../another'}),/Некорректная ссылка/);
console.log('PASS: client identities, phone normalization, searchable directory, historical records and estimate linkage.');
// VIN: exact match only, no fabricated model; conflict is surfaced, not silently chosen.
const vin='X1234567890123456';
assert.equal(C.vinKey(' x123 4567890123456 '),vin);
assert.equal(C.validVin(vin),true);
assert.equal(C.validVin('I1234567890123456'),false);
const vinClient={...person,vehicles:[{id:'one',vin,car:'Nissan Terrano',engine:'TD27T'}]};
const vinGood=C.lookupVin(vin,[vinClient],[],[]);
assert.equal(vinGood.status,'found');assert.equal(vinGood.engine,'TD27T');assert.equal(vinGood.car,'Nissan Terrano');
assert.equal(C.lookupVin('Z1234567890123456',[vinClient],[],[]).status,'not_found');
assert.equal(C.lookupVin('123',[vinClient],[],[]).status,'invalid');
const conflicting=C.lookupVin(vin,[vinClient],[{vin,car:'Nissan Terrano',engine:'TD27',status:'Выдан'}],[]);
assert.equal(conflicting.status,'conflict');assert.equal(conflicting.engine,'');assert.equal(conflicting.candidates.length,2);
// Per-number confirmations. A failed search is not proof of no account.
const p1='+7 900 000 00 01',p2='8 904 322 35 12',p3='+7 900 000 00 02';
let markers=C.setMessenger([],p1,'telegram','yes','2025-03-01T10:00:00Z');
markers=C.setMessenger(markers,p1,'max','not_found','2025-03-01T10:00:01Z');
markers=C.setMessenger(markers,p2,'max','yes','2025-03-01T10:00:02Z');
assert.deepEqual(C.messengerForPhone(markers,p1),{phoneKey:'79000000001',max:'not_found',telegram:'yes'});
assert.deepEqual(C.messengerForPhone(markers,p2),{phoneKey:'79043223512',max:'yes',telegram:'unknown'});
assert.equal(C.messengerForPhone(markers,p3).max,'unknown');
assert.equal(C.allowedMessengers(markers,p1).length,1);
const withMarkers=C.validateClient({...vinClient,phones:[p1,p2],messengers:markers});
const later=C.setMessenger([],p1,'max','yes','2025-04-01T10:00:00Z');
const projected=C.clientProjection(withMarkers,[{clientId:withMarkers.id,phone:p1,messengers:later}],[]);
assert.equal(C.messengerForPhone(projected.messengers,p1).max,'yes');
assert.equal(C.messengerForPhone(C.knownMessengers(p1,null,[projected]),p1).telegram,'yes');
assert.equal(C.knownMessengers(p1,null,[projected,{...projected,id:'other'}]).length,0);
assert.equal(C.messengerForPhone(C.knownMessengers(p1,projected.id,[projected,{...projected,id:'other'}]),p1).max,'yes');
const markedQuote=C.validateEstimate({...C.blankEstimate(),client:'Клиент',number:1,phone:p1,messengers:markers,status:'Согласован',lines:[C.snapshotLine(prices[0])]});
assert.equal(markedQuote.messengers.length,1);
assert.equal(C.messengerForPhone(C.orderFromEstimate(markedQuote).messengers,p1).telegram,'yes');
assert.equal(C.validateOrder({...done,phone:p3,messengers:markers}).messengers.length,0);
assert.equal(C.clientFromRecord(markedQuote).messengers.length,1);
console.log('PASS: exact VIN lookup, conflicts, per-number statuses, privacy unknown, current contact only and estimate conversion.');

// Per-operation progress, automatic readiness, reopen and legacy orders.
let checklist={...C.blankOrder(),client:'Проверка операций',acceptedDate:'2025-01-01',status:'В работе',lines:[
 {...C.snapshotLine(prices[0]),workDone:false},
 {...C.snapshotLine(prices[1],2),workDone:false},
 {id:'part-no-tick',kind:'part',name:'Деталь',unit:'шт.',quantity:1,price:500,purchasePrice:300}
]};
assert.deepEqual(C.workProgress(checklist),{total:2,done:0,unknown:0,allDone:false});
const beforeSum=C.orderTotal(checklist),completionDay='2025-03-10';
checklist=C.toggleWork(checklist,0,completionDay);
assert.equal(checklist.status,'В работе');assert.equal(checklist.lines[0].workDone,true);
checklist=C.toggleWork(checklist,1,completionDay);
assert.equal(checklist.status,'Готов');assert.equal(checklist.completedDate,completionDay);
assert.equal(C.orderTotal(checklist),beforeSum);assert.equal(checklist.lines[2].workDone,undefined);
assert.throws(()=>C.toggleWork(checklist,2,completionDay),/работу/);
assert.equal(C.validateOrder(checklist).completedDate,completionDay);
checklist=C.toggleWork(checklist,0,completionDay);
assert.equal(checklist.status,'В работе');assert.equal(checklist.completedDate,'');
assert.equal(C.reconcileWorkStatus({...checklist,lines:[checklist.lines[2]]},completionDay).status,'В работе');
let unknown={...checklist,lines:[{...checklist.lines[1]}, {kind:'unknown',name:'Старая позиция',price:200,quantity:1}]};
assert.equal(C.workProgress(unknown).allDone,false);
assert.equal(C.reconcileWorkStatus(unknown,completionDay).status,'В работе');
const legacyWork={...C.snapshotLine(prices[0])};
assert.equal(C.materializeChecklist({...checklist,status:'Готов',lines:[legacyWork]}).lines[0].workDone,true);
assert.equal(C.materializeChecklist({...checklist,status:'В работе',lines:[legacyWork]}).lines[0].workDone,false);
assert.equal(C.reconcileWorkStatus({...checklist,status:'Готов'},completionDay).status,'В работе');
console.log('PASS: operation checklist, excluded parts, no premature readiness, completion date, reopen, legacy migration and totals.');

// Dial numbers are independent of loose matching and preserve explicit international codes.
assert.equal(C.dialNumber('8 (978) 555-12-34'),'+79785551234');
assert.equal(C.dialNumber('978 555 12 34'),'+79785551234');
assert.equal(C.dialNumber('+49 69 1234 5678'),'+496912345678');
assert.equal(C.dialNumber('+44 20 1234 5678'),'+442012345678');
assert.equal(C.dialNumber('0049 69 1234 5678'),'+496912345678');
assert.equal(C.dialNumber('555-12-34'),'5551234');
for(const invalid of ['', '112','+0123456789','+7 978 555 12 34 доб. 22','*100#','tel:+79785551234','+7 978 555 12 34;123'])assert.equal(C.dialNumber(invalid),'',invalid);
console.log('PASS: strict dial normalization, Russian formats, international prefixes, local subscriber number and rejected extensions/commands.');

// Issue only ready orders and keep a single immutable final receipt.
const issueReady=C.validateOrder({...C.blankOrder(),client:'Выдача',status:'Готов',completedDate:C.localDay(),lines:[{...C.snapshotLine(prices.find(p=>p.id==='pressure')),workDone:true}],payments:[{id:'advance',date:C.localDay(),amount:500,note:'Аванс'}]});
const issueResult=C.issueOrder(issueReady,1000);
assert.equal(issueReady.status,'Готов');assert.equal(issueReady.payments.length,1);
assert.equal(issueResult.status,'Выдан');assert.equal(issueResult.payments.length,2);
assert.equal(C.balance(issueResult),1000);assert.equal(issueResult.payments[1].date,C.localDay());
assert.equal(issueResult.completedDate,issueReady.completedDate);
assert.equal(C.issueOrder(issueReady,0).payments.length,1);
assert.equal(C.balance(C.issueOrder(issueReady,2100)),-100);
for(const value of [-1,0.5,'','abc'])assert.throws(()=>C.issueOrder(issueReady,value));
assert.throws(()=>C.issueOrder(issueResult,1));
assert.throws(()=>C.issueOrder({...issueReady,status:'В работе'},1));
console.log('PASS: ready-only issue, receipt, advance, debt, overpayment, zero payment and immutable inputs.');

// Partner balances are actual accumulated earnings, not a division of period cash.
{
 const d1='2025-01-01',d2='2025-01-02',d3='2025-01-03',d4='2025-01-04';
 const ready=C.validateOrder({...C.blankOrder(),id:'ledger-order',number:1,client:'Клиент',acceptedDate:d1,completedDate:d1,status:'Готов',lines:[{...C.snapshotLine({id:'lab',name:'Работа',price:5000}),workDone:true}]});
 const balances=l=>l.accounts.map(a=>a.current);
 assert.deepEqual(balances(C.partnerLedger([ready],[])),[0,0]);
 const issued=C.issueOrder(ready,5000,d2);
 assert.equal(issued.issuedDate,d2);
 assert.deepEqual(balances(C.partnerLedger([issued],[])),[2500,2500]);
 const personal=C.validateExpense({...C.fresh(),kind:'withdrawal',partner:'Виктор',date:d3,amount:1000,name:''});
 assert.equal(personal.name,'Выдача Виктор');assert.equal(personal.category,'Личная выдача');
 assert.deepEqual(balances(C.partnerLedger([issued],[personal])),[1500,2500]);
 let result=C.financialAnalysis([issued],[personal]);
 assert.equal(result.profit,5000);assert.equal(result.overhead,0);assert.equal(result.withdrawals,1000);assert.equal(result.cashNet,4000);
 const shared=C.validateExpense({...C.fresh(),kind:'shared',category:'Оборудование',date:d4,amount:1000,name:''});
 assert.equal(shared.name,'Оборудование');
 let ledger=C.partnerLedger([issued],[personal,shared],d4,d4);
 assert.deepEqual(balances(ledger),[1000,2000]);
 assert.deepEqual(ledger.accounts.map(a=>a.opening),[1500,2500]);
 assert.deepEqual(ledger.accounts.map(a=>a.shared),[500,500]);
 assert.deepEqual(ledger.accounts.map(a=>a.closing),[1000,2000]);
 assert.deepEqual(ledger.categories,[{category:'Оборудование',amount:1000}]);
 result=C.financialAnalysis([issued],[personal,shared]);
 assert.equal(result.overhead,1000);assert.equal(result.withdrawals,1000);assert.equal(result.profit,4000);assert.equal(result.cashNet,3000);
 assert.deepEqual(balances(C.partnerLedger([issued],[{...personal,active:false},{...shared,active:false}])),[2500,2500]);
 const partPaid=C.issueOrder(ready,2500,d2);
 assert.deepEqual(balances(C.partnerLedger([partPaid],[])),[0,0]);
 assert.equal(C.partnerLedger([partPaid],[]).pending.unpaid,1);
 const later={...partPaid,payments:[{date:d3,amount:2500},...partPaid.payments]};
 assert.equal(C.fullPaymentDate(later),d3);
 assert.deepEqual(balances(C.partnerLedger([later],[],'','',d2)),[0,0]);
 assert.equal(C.partnerLedger([later],[],d2,d2).grossProfit,0);
 assert.equal(C.partnerLedger([later],[],d3,d3).grossProfit,5000);
 assert.deepEqual(balances(C.partnerLedger([{...ready,payments:issued.payments}],[])),[0,0]);
 assert.deepEqual(balances(C.partnerLedger([C.issueOrder(ready,6000,d2)],[])),[2500,2500]);
 const historical={...issued,issuedDate:''};
 assert.equal(C.partnerLedger([historical],[]).pending.legacy,1);
 assert.equal(C.partnerLedger([historical],[]).entries[0].date,d2);
 const withPart={...issued,lines:[...issued.lines,{...C.snapshotLine({name:'Деталь',price:1000}),kind:'part',purchasePrice:null}],payments:[{date:d2,amount:6000}]};
 assert.equal(C.partnerLedger([withPart],[]).pending.unpriced,1);
 assert.deepEqual(balances(C.partnerLedger([withPart],[])),[0,0]);
 withPart.lines[1].purchasePrice=500;
 withPart.costs=[{date:d2,amount:500,category:'Материалы'}];
 assert.deepEqual(balances(C.partnerLedger([withPart],[])),[2500,2500]);
 assert.deepEqual(balances(C.partnerLedger([issued],[{...shared,amount:1}])),[2499.5,2499.5]);
 assert.deepEqual(balances(C.partnerLedger([issued],[{...personal,partner:'Тимур'}])),[2500,1500]);
 assert.throws(()=>C.validateExpense({...personal,partner:'Другой'}));
 assert.throws(()=>C.validateExpense({...personal,amount:0}));
}
console.log('PASS: paid and issued only, dated profit, 50/50, personal withdrawals, shared expenses, partial payment, historical orders, overhead not double counted, period balance, missing cost guard.');

// Workshop obligations and capital contributions: opening credit does not fabricate a cash receipt.
{
 const d1='2025-01-01',d2='2025-01-02',d3='2025-01-03',d4='2025-01-04';
 assert.ok(C.EXPENSE_CATEGORIES.includes('Зарплата'));
 assert.ok(C.EXPENSE_CATEGORIES.includes(C.LOAN_CATEGORY));
 assert.ok(!C.EXPENSE_CATEGORIES.includes('Аренда')&&!C.EXPENSE_CATEGORIES.includes('Налоги и сборы'));
 const loan=C.validateExpense({...C.fresh(),id:'loan-a',kind:'obligation',name:'Строительство цеха',amount:100000,priorPaid:10000,date:d1});
 const second=C.validateExpense({...C.fresh(),id:'loan-b',kind:'obligation',name:'Оборудование',amount:50000,priorPaid:0,date:d1});
 const deposit=C.validateExpense({...C.fresh(),kind:'contribution',partner:'Виктор',amount:20000,date:d2});
 const deposit2=C.validateExpense({...C.fresh(),kind:'contribution',partner:'Тимур',amount:10000,date:d2});
 const payment=C.validateExpense({...C.fresh(),kind:'shared',category:C.LOAN_CATEGORY,loanId:loan.id,amount:6000,date:d3});
 const pay2=C.validateExpense({...C.fresh(),kind:'shared',category:C.LOAN_CATEGORY,loanId:second.id,amount:2000,date:d4});
 const salary=C.validateExpense({...C.fresh(),kind:'shared',category:'Зарплата',amount:4000,date:d4});
 const rows=[loan,second,deposit,deposit2,payment,pay2,salary];
 assert.equal(C.validateExpenseRelations(rows),true);
 assert.equal(C.financialAnalysis([],[loan,second]).cashNet,0);
 assert.deepEqual(C.partnerLedger([],[loan,second]).accounts.map(a=>a.current),[0,0]);
 let summary=C.obligationSummary(rows);
 assert.equal(summary.total,150000);assert.equal(summary.paid,18000);assert.equal(summary.remaining,132000);assert.equal(summary.interest,undefined);
 assert.equal(summary.obligations.find(o=>o.id===loan.id).remaining,84000);
 assert.equal(summary.obligations.find(o=>o.id===second.id).remaining,48000);
 const a=C.financialAnalysis([],rows);
 assert.equal(a.contributions,30000);assert.equal(a.loanPrincipal,8000);assert.equal(a.loanInterest,undefined);
 assert.equal(a.overhead,4000);assert.equal(a.profit,-4000);assert.equal(a.cashNet,18000);
 const l=C.partnerLedger([],rows,d3,d4);
 assert.deepEqual(l.accounts.map(a=>a.opening),[0,0]);assert.deepEqual(l.accounts.map(a=>a.shared),[0,0]);assert.deepEqual(l.accounts.map(a=>a.current),[0,0]);
 assert.deepEqual(C.partnerContributionSummary(rows,d2,d2).accounts.map(a=>a.periodContributed),[20000,10000]);
 assert.deepEqual(C.partnerLedger([],rows,d2,d2).entries,[]);
 assert.equal(C.obligationSummary(rows,d2).paid,10000);
 assert.throws(()=>C.validateExpense({...payment,amount:0}));
 assert.equal(C.validateExpense({...payment,principal:7000}).principal,6000);
 const legacySplit={...payment,principal:5000};
 assert.equal(C.obligationSummary([loan,legacySplit]).remaining,84000);
 assert.equal(C.financialAnalysis([],[loan,legacySplit]).loanPrincipal,6000);
 assert.equal(C.financialAnalysis([],[loan,legacySplit]).overhead,0);
 const legacyOverpaid={...payment,amount:95000,principal:85000};
 assert.throws(()=>C.validateExpenseRelations([loan,legacyOverpaid]));
 assert.equal(C.validateExpenseRelations([loan,legacyOverpaid],true),true);
 assert.equal(C.obligationSummary([loan,legacyOverpaid]).remaining,-5000);
 assert.throws(()=>C.validateExpenseRelations([loan,legacyOverpaid],true,[loan.id]));
 assert.throws(()=>C.validateExpense({...payment,loanId:''}));
 assert.throws(()=>C.validateExpense({...deposit,partner:'Другой'}));
 assert.throws(()=>C.validateExpenseRelations(rows.map(e=>e.id===loan.id?{...e,active:false}:e)),/действующим кредитом/);
 assert.throws(()=>C.validateExpenseRelations(rows.map(e=>e.id===payment.id?{...e,amount:95000,principal:95000}:e)),/превышает остаток/);
 assert.throws(()=>C.validateExpenseRelations(rows.map(e=>e.id===payment.id?{...e,date:'2024-12-31'}:e)),/раньше даты кредита/);
 const voided=rows.map(e=>e.id===payment.id?{...e,active:false}:e);
 assert.equal(C.obligationSummary(voided).remaining,138000);assert.equal(C.financialAnalysis([],voided).cashNet,24000);
 const old=C.validateExpense({...C.fresh(),name:'Старая аренда',category:'Аренда',amount:1000,date:d1});
 assert.equal(old.category,'Аренда');assert.equal(C.partnerLedger([],[old]).categories[0].category,'Аренда');
}
console.log('PASS: contributions, multiple workshop loans, opening debt and prior repayment, full interest-free repayment, shared deduction, cancellation, period totals, legacy categories.');

// Financial PDF data uses precisely the same accounting functions and hides customer identities.
{
 const d1='2025-01-01',d2='2025-01-02',d3='2025-01-03',d4='2025-01-04';
 const loan=C.validateExpense({...C.fresh(),kind:'obligation',name:'Кредит на строительство',amount:50000,priorPaid:10000,date:d1});
 const deposit=C.validateExpense({...C.fresh(),kind:'contribution',partner:'Виктор',amount:20000,date:d1});
 const payment=C.validateExpense({...C.fresh(),kind:'shared',category:C.LOAN_CATEGORY,loanId:loan.id,amount:6000,date:d3});
 const salary=C.validateExpense({...C.fresh(),kind:'shared',category:'Зарплата',amount:2000,date:d4});
 const order=C.issueOrder(C.validateOrder({...C.blankOrder(),id:'p-report',number:1,client:'Частные данные клиента',phone:'+79000000000',acceptedDate:d2,completedDate:d2,status:'Готов',lines:[{...C.snapshotLine({name:'Работа',price:10000}),workDone:true}]}),10000,d2);
 const r=C.financeReportData([order],[loan,deposit,payment,salary],d2,d4,'completed',d4);
 const row=(section,label)=>r.sections.find(s=>s.title===section).rows.find(a=>a[0]===label).slice(1);
 const number=s=>Number(s.replace(/[^\d.,-]/g,'').replace(',','.'));
 assert.deepEqual(row('Движение кассы','Учтённый остаток на начало').map(number),[20000]);
 assert.deepEqual(row('Движение кассы','Получено от клиентов').map(number),[10000]);
 assert.deepEqual(row('Движение кассы','Погашение кредитов').map(number),[-6000]);
 assert.deepEqual(row('Движение кассы','Учтённый остаток на конец периода').map(number),[22000]);
 assert.deepEqual(row('Финансовый результат','Расчётный результат после расходов').map(number),[8000]);
 assert.deepEqual(row('Накопительные счета партнёров','Остаток на конец периода').map(number),[1000,1000]);
 assert.deepEqual(row('Общие обязательства цеха','Кредит на строительство').map(number),[50000,16000,34000,6000]);
 assert.deepEqual(row('Общие списания по статьям','Зарплата').map(number),[2000]);
 assert.equal(r.from,d2);assert.equal(r.to,d4);assert.equal(r.generatedDate,d4);
 assert.equal(r.documentType,'finance');assert.equal(r.sections.length,6);
 assert.doesNotMatch(JSON.stringify(r),/Частные данные клиента|79000000000|p-report/);
 const missing=C.validateOrder({...C.blankOrder(),client:'Данные',acceptedDate:d2,completedDate:d2,status:'Готов',lines:[{...C.snapshotLine({name:'Деталь',price:1200}),kind:'part',purchasePrice:null}]});
 const incomplete=C.financeReportData([missing],[],d2,d4,'completed',d4);
 assert.ok(incomplete.notes.some(s=>s.includes('без закупочной цены')));
 assert.ok(incomplete.sections[0].rows.some(a=>a[1]==='Не рассчитано'));
 const predicted=C.financeReportData([missing],[],d2,d4,'accepted',d4);
 assert.match(predicted.sections[0].note,/прогноз/);
 assert.throws(()=>C.financeReportData([],[],d4,d2));
 assert.equal(C.financeReportData([],[],'','','completed',d4).sections.length,6);
}
console.log('PASS: financial PDF snapshot, exact period cash opening/closing, profit/partner/loans/categories, missing-cost guards, privacy.');

// First-page cash and capital spending digest: historical period, current cash, no double deduction.
{
 const d1='2025-01-01',d2='2025-01-02',d3='2025-01-03',d4='2025-01-04',d5='2025-01-05';
 const expense=(category,amount,date,active=true)=>C.validateExpense({...C.fresh(),kind:'shared',category,amount,date,active});
 const deposit=C.validateExpense({...C.fresh(),kind:'contribution',partner:'Виктор',amount:50000,date:d1});
 const rows=[deposit,expense('Оборудование',10000,d1),expense('Оборудование',6000,d2),expense('Инструмент',4000,d3),expense('Инструмент',2000,d4),expense('Зарплата',1000,d3),expense('Инструмент',9000,d3,false),expense('Оборудование',3000,d5)];
 const number=s=>Number(s.replace(/[^\d.,-]/g,'').replace(',','.'));
 const r=C.financeReportData([],rows,d2,d3,'completed',d4);
 assert.equal(number(r.summary.cashCurrent),27000);
 assert.equal(number(r.summary.cashClosing),29000);
 assert.deepEqual(r.summary.spendingRows.map(row=>row.slice(1).map(number)),[[6000,16000],[4000,6000],[10000,22000]]);
 assert.equal(r.summary.cashWarning,'');
 const predicted=C.financeReportData([],rows,d2,d3,'accepted',d4);
 assert.deepEqual(predicted.summary,r.summary);
 const empty=C.financeReportData([],[],'','','completed',d4);
 assert.equal(number(empty.summary.cashCurrent),0);
 assert.deepEqual(empty.summary.spendingRows.map(row=>row.slice(1).map(number)),[[0,0],[0,0],[0,0]]);
 const negative=C.financeReportData([],rows.slice(1),d2,d3,'completed',d4);
 assert.equal(number(negative.summary.cashCurrent),-23000);
 const missing=C.validateOrder({...C.blankOrder(),client:'Данные',acceptedDate:d2,completedDate:d2,status:'Готов',lines:[{...C.snapshotLine({name:'Деталь',price:1200}),kind:'part',purchasePrice:null}]});
 assert.match(C.financeReportData([missing],rows,d2,d3,'completed',d4).summary.cashWarning,/завышен/);
}
console.log('PASS: first-page cash totals, historical end vs today, equipment and tools by period and cumulative, voided and future postings, negative balances and missing purchase warnings.');

// Clean partner accounting: legacy cash contributions are now refundable funding.
{
 const d1='2025-01-01',d2='2025-01-02',d3='2025-01-03',d4='2025-01-04';
 const e=(kind,partner,amount,date,extra={})=>C.validateExpense({...C.fresh(),kind,partner,amount,date,...extra});
 const vik=e('contribution','Виктор',50000,d1),tim=e('contribution','Тимур',30000,d1);
 const back=e('contributionReturn','Виктор',20000,d3);
 const order=C.issueOrder(C.validateOrder({...C.blankOrder(),id:'return-test',number:1,client:'Тест',acceptedDate:d2,completedDate:d2,status:'Готов',lines:[{...C.snapshotLine({name:'Работа',price:30000}),workDone:true}]}),30000,d2);
 const before=[vik,tim],after=[vik,tim,back];
 assert.equal(C.validateExpenseRelations(after),true);
 assert.equal(C.financialAnalysis([order],before).cashNet,110000);
 assert.equal(C.financialAnalysis([order],after).cashNet,90000);
 assert.equal(C.financialAnalysis([order],after).contributionReturns,20000);
 assert.equal(C.financialAnalysis([order],after).profit,30000);
 assert.equal(C.financialAnalysis([order],after).overhead,0);
 assert.deepEqual(C.partnerLedger([order],before).accounts,C.partnerLedger([order],after).accounts);
 assert.deepEqual(C.partnerLedger([order],after).accounts.map(a=>a.current),[15000,15000]);
 assert.equal(C.partnerLedger([order],after).entries.length,1);
 let debt=C.partnerContributionSummary(after,d2,d3,d4);
 assert.deepEqual(debt.accounts.map(a=>a.remaining),[30000,30000]);
 assert.deepEqual(debt.accounts.map(a=>a.opening),[50000,30000]);
 assert.deepEqual(debt.accounts.map(a=>a.periodContributed),[0,0]);
 assert.deepEqual(debt.accounts.map(a=>a.periodReturned),[20000,0]);
 assert.equal(debt.remaining,60000);
 assert.equal(debt.closing,60000);
 assert.throws(()=>C.validateExpenseRelations([vik,tim,{...back,amount:50001}]),/превышает задолженность/);
 assert.throws(()=>C.validateExpenseRelations([vik,tim,{...back,partner:'Тимур',amount:30001}]),/Тимур/);
 assert.throws(()=>C.validateExpenseRelations([{...vik,active:false},tim,back]),/Виктор/);
 assert.throws(()=>C.validateExpenseRelations([{...vik,date:d4},tim,back]),/на дату/);
 assert.throws(()=>C.validateExpenseRelations([{...vik,amount:19000},tim,back]),/превышает/);
 assert.equal(C.validateExpenseRelations([back,tim,{...vik,date:d3}]),true); // same day, independent of list order
 assert.equal(C.validateExpenseRelations([vik,tim,{...back,amount:50000}]),true);
 assert.equal(C.partnerContributionSummary([vik,tim,{...back,active:false}]).remaining,80000);
 assert.equal(C.financialAnalysis([order],[vik,tim,{...back,active:false}]).cashNet,110000);
 assert.throws(()=>e('contributionReturn','Другой',10,d1));
 assert.throws(()=>e('contributionReturn','Виктор',0,d1));
 assert.equal(back.category,C.CONTRIBUTION_RETURN_CATEGORY);
 const report=C.financeReportData([order],after,d2,d3,'completed',d4);
 const get=(name,label)=>report.sections.find(s=>s.title===name).rows.find(r=>r[0]===label).slice(1);
 const num=x=>Number(x.replace(/[^\d.,-]/g,'').replace(',','.'));
 assert.deepEqual(get('Движение кассы','Возвращено взносов партнёрам').map(num),[-20000]);
 assert.deepEqual(get('Возвратные взносы партнёров','Осталось вернуть на дату отчёта').map(num),[30000,30000]);
 assert.deepEqual(get('Накопительные счета партнёров','Текущий остаток на дату отчёта').map(num),[15000,15000]);
 assert.ok(!report.sections.find(s=>s.title==='Накопительные счета партнёров').rows.some(r=>r[0].includes('взнос')));
 assert.equal(num(report.summary.cashCurrent),90000);
}
console.log('PASS: refundable capital, no accrual, return cash/debt only, historical edits and cancellations, per-partner chronology and PDF.');

// Nonnegative partner accounts: no carry-forward of an unfunded expense.
{
 const date='2025-01-01', earlier='2024-12-31', next='2025-01-02';
 const expense=(id,kind,amount,day,more={})=>C.validateExpense({...C.fresh(id),kind,date:day,amount,...more});
 const loan=expense('ozon','obligation',139500,'2024-11-01',{name:'Ozon'});
 const contributions=[expense('c1','contribution',40000,earlier,{partner:'Тимур'}),expense('c2','contribution',65000,earlier,{partner:'Тимур'})];
 const repay=expense('repay','shared',65000,date,{category:C.LOAN_CATEGORY,loanId:loan.id,createdAt:'2025-01-01T07:00:00Z'});
 const operations=[loan,...contributions,repay];
 const balances=(orders,expenses,from='',to='')=>C.partnerLedger(orders,expenses,from,to,next).accounts.map(a=>a.current);
 assert.deepEqual(balances([],operations),[0,0]);
 assert.equal(C.financialAnalysis([],operations).cashNet,40000);
 assert.equal(C.obligationSummary(operations,next).remaining,74500);
 assert.equal(C.partnerContributionSummary(operations,'','',next).remaining,105000);
 const order=(id,day,at,amount=10000)=>({...C.issueOrder(C.validateOrder({...C.blankOrder(),id,number:1,client:'Клиент',acceptedDate:day,completedDate:day,status:'Готов',lines:[{...C.snapshotLine({name:'Работа',price:amount}),workDone:true}]}),amount,day),issuedAt:at,payments:[{date:day,amount,createdAt:at}]});
 const earned=order('profit',date,'2025-01-01T08:00:00Z');
 assert.deepEqual(balances([earned],operations),[5000,5000]);
 // Same-day expenditure AFTER earnings, and later earnings after depletion.
 const withdrawal=expense('withdraw','withdrawal',8000,date,{partner:'Виктор',createdAt:'2025-01-01T09:00:00Z'});
 const equipment=expense('equipment','shared',4000,date,{category:'Оборудование',createdAt:'2025-01-01T10:00:00Z'});
 const later=order('later',next,'2025-01-02T08:00:00Z');
 const all=[...operations,withdrawal,equipment];
 const ledger=C.partnerLedger([earned,later],all,date,date,next);
 assert.deepEqual(ledger.accounts.map(a=>a.closing),[0,3000]);
 assert.deepEqual(ledger.accounts.map(a=>a.withdrawn),[5000,0]);
 assert.deepEqual(ledger.accounts.map(a=>a.shared),[0,2000]);
 assert.deepEqual(ledger.accounts.map(a=>a.current),[5000,8000]);
 assert.deepEqual(C.partnerLedger([earned,later],all,next,next,next).accounts.map(a=>a.opening),[0,3000]);
 assert.deepEqual(balances([later,earned],all.slice().reverse()),[5000,8000]); // deterministic regardless of source order
 assert.equal(C.financialAnalysis([earned,later],all).cashNet,48000);
 const report=C.financeReportData([earned,later],all,date,date,'completed',next);
 const row=(section,label)=>report.sections.find(s=>s.title===section).rows.find(r=>r[0]===label).slice(1).map(v=>Number(v.replace(/[^\d.,-]/g,'').replace(',','.')));
 assert.deepEqual(row('Накопительные счета партнёров','Остаток на конец периода'),[0,3000]);
 assert.deepEqual(row('Общие списания по статьям','Списано со счёта Виктора'),[0]);
 assert.deepEqual(row('Общие списания по статьям','Списано со счёта Тимура'),[2000]);
 // Legacy dates without times: old debit precedes historical profit on the same day.
 assert.deepEqual(balances([{...earned,issuedAt:undefined,payments:[{date,amount:10000}]}],operations),[5000,5000]);
 // A loss may exhaust existing balances but never creates a negative balance.
 const loss={...earned,costs:[{date,amount:15000}]};
 assert.deepEqual(balances([loss,later],operations),[5000,5000]);
}
console.log('PASS: nonnegative partner balances, no negative carry, actual cash and debt unchanged, same-day ordering, capped deductions, report reconciliation.');

// Fund transfers are cash-only: no partner credit/debit, profit or debt.
{
 const date='2026-01-01',next='2026-01-02';
 const expense=(kind,amount,day=date,more={})=>C.validateExpense({...C.fresh(),kind,date:day,amount,...more});
 const order=C.issueOrder(C.validateOrder({...C.blankOrder(),number:1,client:'Клиент',acceptedDate:date,completedDate:date,status:'Готов',lines:[{...C.snapshotLine({name:'Работа',price:10000}),workDone:true}]}),10000,date);
 const base=[expense('contribution',3000,date,{partner:'Виктор'}),expense('obligation',5000,date,{name:'Станок'})];
 const input=expense('fundIn',15000,date,{partner:'Тимур',name:'На инструмент'});
 const output=expense('fundOut',6000,next,{partner:'Виктор'});
 assert.equal(input.category,'Поступление из Фонда');
 assert.equal(output.category,'Передача средств в Фонд');
 assert.equal(input.partner,null);
 assert.equal(output.partner,null);
 for(const kind of ['fundIn','fundOut'])for(const amount of [0,-5])assert.throws(()=>expense(kind,amount));
 const all=[...base,input,output],before=C.financialAnalysis([order],base),after=C.financialAnalysis([order],all);
 assert.equal(after.cashNet,before.cashNet+9000);
 assert.equal(after.fundIn,15000);assert.equal(after.fundOut,6000);
 assert.equal(after.profit,before.profit);assert.equal(after.overhead,before.overhead);
 assert.deepEqual(C.partnerLedger([order],all,'','',next),C.partnerLedger([order],base,'','',next));
 assert.deepEqual(C.partnerContributionSummary(all,'','',next),C.partnerContributionSummary(base,'','',next));
 assert.deepEqual(C.obligationSummary(all,next),C.obligationSummary(base,next));
 assert.equal(C.validateExpenseRelations(all),true);
 assert.equal(C.financialAnalysis([order],all,next,next).cashNet,-6000);
 assert.equal(C.financialAnalysis([],[output]).cashNet,-6000);
 assert.equal(C.financialAnalysis([order],[...base,input,{...output,active:false}]).cashNet,before.cashNet+15000);
 const report=C.financeReportData([order],all,next,next,'completed',next);
 const cash=report.sections.find(s=>s.title==='Движение кассы').rows;
 const num=label=>Number(cash.find(r=>r[0]===label)[1].replace(/[^\d-]/g,''));
 assert.equal(num('Поступление из Фонда'),0);assert.equal(num('Передано в Фонд'),-6000);
 assert.equal(num('Учтённый остаток на начало'),before.cashNet+15000);
 assert.equal(num('Учтённый остаток на конец периода'),after.cashNet);
}
console.log('PASS: Fund transfers, actual cash, dates, period PDF, cancellation, no effect on profit or partner accounts/debts.');

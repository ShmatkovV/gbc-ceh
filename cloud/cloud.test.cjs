const A=require('node:assert/strict');
const C=require('../app/src/main/assets/core.js');
const {transactionEngine,validateImport}=require('./cloud-bridge.js');
const date=C.localDay(),uid='test-owner';
const cp=x=>structuredClone(x);
const mock=()=>{
 let data=new Map(),interfere=null;const path=(...p)=>p.join('/');
 const snap=(p)=>({exists:()=>data.has(p),data:()=>cp(data.get(p))});
 const F={doc:(_,...p)=>path(...p),collection:(_,...p)=>path(...p),getDocFromServer:async p=>snap(p),getDocsFromServer:async p=>{const docs=[...data.keys()].filter(k=>k.startsWith(p+'/')).map(snap);return {docs,empty:!docs.length};},runTransaction:async(_,fn)=>{
  if(interfere){const cb=interfere;interfere=null;cb(data);}
  const writes=[];let wrote=false;const tx={get:async p=>{A.equal(wrote,false,'reads before writes');return snap(p);},set:(p,v)=>{wrote=true;writes.push([p,cp(v)]);},update:(p,v)=>{wrote=true;writes.push([p,{...data.get(p),...cp(v)}]);}};
  const r=await fn(tx);for(const [p,v] of writes)data.set(p,v);return r;
 }};return {F,data,interfere:cb=>interfere=cb};
};
const expense=(id,kind,amount,extra={})=>C.validateExpense({...C.fresh(id),date,kind,amount,partner:'Виктор',...extra});
const price=C.defaultPrices()[0];const line=C.snapshotLine(price);const order=(id)=>C.validateOrder({...C.blankOrder(),id,client:'Тест',detail:'ГБЦ',lines:[line],acceptedDate:date});
const base='users/'+uid+'/';
(async()=>{
 const m=mock(),engine=transactionEngine(m.F,{},uid,C);
 const a=order('order1');A.equal(await engine.save('orders',a.id,a,true,null),1);A.equal(await engine.save('orders',a.id,a,true,null),1);A.equal(m.data.get(base+'meta/writeRevision').last,1);
 const b=order('order2');A.equal(await engine.save('orders',b.id,b,true,null),2);
 const revised=C.evolve(m.data.get(base+'orders/order1'),{...m.data.get(base+'orders/order1'),notes:'test'});await engine.save('orders',a.id,revised,false,null);A.equal(m.data.get(base+'orders/order1').notes,'test');
 await A.rejects(engine.save('orders',a.id,{...revised,revision:1,updatedAt:'different'},false,null),/изменилась/);
 const contribution=expense('capital','contribution',5000);await engine.save('expenses',contribution.id,contribution,false,null);
 const back=expense('back','contributionReturn',3000);await engine.save('expenses',back.id,back,false,null);
 await A.rejects(engine.save('expenses','too-much',expense('too-much','contributionReturn',3000),false,null));
 m.interfere(d=>{const p=base+'meta/writeRevision';d.set(p,{last:d.get(p).last+1});});await A.rejects(engine.save('expenses','again',expense('again','contributionReturn',1000),false,null),/изменились/);
 const e=C.validateEstimate({...C.blankEstimate(),id:'e1',client:'Тест',detail:'ГБЦ',lines:[line],status:'Согласован'});await engine.save('estimates',e.id,e,true,null);
 const stored=m.data.get(base+'estimates/e1');const converted=C.orderFromEstimate(stored);A.equal(await engine.convert(e.id,stored.revision,converted),3);A.deepEqual(m.data.get(base+'orders/e1').lines,stored.lines);A.equal(await engine.convert(e.id,stored.revision,converted),3);
 const m2=mock(),e2=transactionEngine(m2.F,{},uid,C),backup={schemaVersion:2,mode:'local',orders:[{...order('historic'),number:87,revision:3}],estimates:[],clients:[],priceItems:[price],expenses:[contribution,back],drafts:{}};
 const plan=validateImport(backup,C);A.equal(plan.orderCounter,87);await e2.importEmpty(plan);A.equal(m2.data.get(base+'orders/historic').number,87);A.equal(await e2.save('orders','next',order('next'),true,null),88);await A.rejects(e2.importEmpty(plan),/уже используется/);
 A.throws(()=>validateImport({...backup,orders:[...backup.orders,...backup.orders]},C));
 A.throws(()=>validateImport({...backup,orders:[{...backup.orders[0],clientId:'missing'}]},C),/Отсутствует связанный клиент/);
 console.log('PASS cloud transport: idempotent retry, revision conflict, shared transaction epoch, contribution overpayment and concurrent write guard, conversion, atomic empty import and preserved historical numbers.');
})().catch(err=>{console.error(err);process.exit(1);});

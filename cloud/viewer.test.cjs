const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const {createViewerSession,COLS}=require('./viewer-bridge.js');
(async()=>{
 const values=new Map(),events=[],subs=new Map(),unsub=[],signouts=[];
 const snap=(data,cache=false)=>({exists:()=>data!=null,data:()=>data,metadata:{fromCache:cache},docs:Array.isArray(data)?data.map(x=>({data:()=>x})):[]});
 const F={doc:(db,...p)=>p.join('/'),collection:(db,...p)=>p.join('/'),getDocFromServer:async ref=>{assert.equal(ref,'viewerAccess/partner');return snap(values.get(ref));},onSnapshot(ref,opts,ok,err){assert.equal(opts.includeMetadataChanges,true);subs.set(ref,{ok,err});return()=>{unsub.push(ref);subs.delete(ref)};},signOut:async()=>signouts.push(true)};
 const session=createViewerSession(F,{}, {},e=>events.push(e));
 await session.attach({email:'unapproved@example.invalid'});assert.equal(signouts.length,1);assert.equal(subs.size,0);assert.ok(events.some(e=>e.type==='error'));
 values.set('viewerAccess/partner',{workspaceUid:'workshop',email:'partner@example.invalid'});
 await session.attach({email:'partner@example.invalid'});assert.equal(subs.size,6);assert.ok(events.some(e=>e.signedIn));
 for(const col of COLS){const sub=subs.get('users/workshop/'+col);assert.ok(sub);sub.ok(snap([{id:col}]));}
 assert.equal(events.filter(x=>x.type==='snapshot').length,5);
 subs.get('viewerAccess/partner').ok(snap(null));
 await new Promise(r=>setImmediate(r));assert.equal(subs.size,0);assert.equal(signouts.length,2);assert.ok(events.some(e=>e.type==='error'&&e.message.includes('изменены')));
 // Client bridge exposes only login/logout/ready, and rules do not allow viewer writes.
 const rules=fs.readFileSync(path.join(__dirname,'firestore.rules.template'),'utf8');
 assert.equal((rules.match(/allow read: if account\(uid\) \|\| viewerOf\(uid\);/g)||[]).length,5);
 assert.match(rules,/allow list, create, update, delete: if false;/);
 for(const line of rules.split('\n').filter(l=>/allow (create|update|delete):/.test(l)))assert.doesNotMatch(line,/viewer/);
 const source=fs.readFileSync(path.join(__dirname,'viewer-bridge.js'),'utf8');
 assert.doesNotMatch(source,/runTransaction\(|setDoc\(|addDoc\(|updateDoc\(|deleteDoc\(|writeBatch\(/);
 // Render the live UI against test snapshots, including finance and order detail.
 const els=new Map(['header','nav','main'].map(x=>[x,{innerHTML:''}]));
 const handlers={},calls=[];
 const ctx={window:null,console,Date,Math,Intl,JSON,document:{getElementById:id=>els.get(id)||null,addEventListener:(name,fn)=>handlers[name]=fn},scrollTo(){},GBCViewerBridge:{ready:()=>calls.push('ready'),login:()=>calls.push('login'),logout:()=>calls.push('logout')}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../app/src/main/assets/core.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'viewer.js'),'utf8'),ctx);
 const display=()=>els.get('main').innerHTML;
 const action=(act,attrs={})=>handlers.click({target:{closest:()=>({dataset:{act,...attrs}})}});
 ctx.GBCViewer.event({type:'account',signedIn:false});assert.match(display(),/Войти через Google/);action('login');assert.deepEqual(calls,['ready','login']);
 ctx.GBCViewer.event({type:'account',signedIn:true,name:'Тимур',email:'partner@example.invalid'});
 const C=require('../app/src/main/assets/core.js'),date=C.localDay();
 const order={...C.blankOrder(),id:'order1',client:'Клиент тест',acceptedDate:date,number:1,lines:[{...C.snapshotLine({name:'Мойка',price:1500}),workDone:true}]};
 const rows={orders:[order],estimates:[],clients:[],priceItems:C.defaultPrices(),expenses:[C.validateExpense({...C.fresh(),kind:'contribution',partner:'Тимур',date,amount:40000}),C.validateExpense({...C.fresh(),kind:'fundIn',date,amount:5000}),C.validateExpense({...C.fresh(),kind:'fundOut',date,amount:2000})]};
 for(const col of COLS)ctx.GBCViewer.event({type:'snapshot',collection:col,items:rows[col],fromCache:false});
 assert.match(display(),/Клиент тест/);
 action('detail',{col:'orders',id:'order1'});assert.match(display(),/Мойка/);assert.match(display(),/Выполнено/);
 assert.doesNotMatch(display(),/data-act="(?:edit|save|toggle|new)-|Выдать заказ/);
 action('edit-order',{id:'order1'});assert.match(display(),/Мойка/);
 action('nav',{value:'finance'});assert.match(display(),/43[\s\u00a0]000 ₽/);assert.match(display(),/Накопительные счета/);assert.match(display(),/Поступление из Фонда/);assert.match(display(),/Передано в Фонд/);
 action('finance-tab',{value:'operations'});assert.match(display(),/Взнос/);assert.match(display(),/Поступление из Фонда/);assert.match(display(),/Передача средств в Фонд/);assert.match(display(),/\+5[\s\u00a0]000 ₽/);assert.match(display(),/−2[\s\u00a0]000 ₽/);assert.doesNotMatch(display(),/Изменить|data-act="new-/);
 action('nav',{value:'price'});assert.match(display(),/Шлифовка ГБЦ/);
 action('nav',{value:'settings'});assert.match(display(),/Только просмотр/);assert.doesNotMatch(display(),/Резервная копия|Перенести/);
 action('logout');assert.equal(calls.at(-1),'logout');
 ctx.GBCViewer.event({type:'account',signedIn:false});assert.doesNotMatch(display(),/Клиент тест|40[\s\u00a0]000/);
 console.log('PASS viewer: protected ACL mapping, live read subscriptions, revocation cleanup, no mutation transport/actions, same finance logic, account isolation.');
})().catch(err=>{console.error(err);process.exitCode=1;});

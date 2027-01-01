/* Separate, read-only transport: never invokes a Firestore write or a transaction. */
(function(root){
'use strict';
const COLS=['orders','estimates','clients','priceItems','expenses'];
// The workspace mapping is itself a protected server document. No account IDs or
// viewer email addresses are distributed in public Hosting assets.
function createViewerSession(F,db,auth,emit){
 let generation=0,stops=[],failed=false;
 const clear=()=>{generation++;for(const stop of stops.splice(0))stop();};
 const leave=(message='')=>{clear();emit({type:'account',signedIn:false});if(message)emit({type:'error',message});};
 const deny=async(message)=>{if(failed)return;failed=true;leave(message);try{await F.signOut(auth);}catch{}};
 const attach=async account=>{
  clear();failed=false;
  const g=generation;
  emit({type:'account',signedIn:false});
  if(!account)return;
  try{
   const ref=F.doc(db,'viewerAccess','partner'),initial=await F.getDocFromServer(ref);
   if(g!==generation)return;
   const data=initial.exists()?initial.data():null;
   if(!data||typeof data.workspaceUid!=='string'||!/^[-A-Za-z0-9_]{1,128}$/.test(data.workspaceUid))throw Error('Доступ отсутствует.');
   const accessUid=data.workspaceUid;
   emit({type:'account',signedIn:true,name:account.displayName||'Партнёр',email:account.email});
   stops.push(F.onSnapshot(ref,{includeMetadataChanges:true},snap=>{
    if(g!==generation||snap.metadata.fromCache)return;
    const value=snap.exists()?snap.data():null;
    if(!value||value.workspaceUid!==accessUid||value.email!==data.email)void deny('Настройки доступа изменены. Войдите заново.');
   },()=>{if(g===generation)void deny('Доступ к просмотру отозван.');}));
   for(const col of COLS){
    const target=F.collection(db,'users',accessUid,col);
    stops.push(F.onSnapshot(target,{includeMetadataChanges:true},snap=>{
      if(g===generation)emit({type:'snapshot',collection:col,items:snap.docs.map(d=>d.data()),fromCache:snap.metadata.fromCache});
    },err=>{if(g===generation){if(err.code==='permission-denied')void deny('Доступ к просмотру отозван.');else emit({type:'syncError',collection:col,message:'Не удалось получить данные. Проверьте соединение.'});}}));
   }
  }catch(e){if(g===generation)await deny('Доступ не подтверждён. Войдите разрешённым Google-аккаунтом при наличии интернета.');}
 };
 return {attach,leave,clear};
}
if(typeof module==='object'&&module.exports){module.exports={createViewerSession,COLS};return;}
let F,auth,session,started=false,busy=false;
const emit=e=>root.GBCViewer?.event(e);
root.GBCViewerBridge={
 async ready(){
  if(started)return;started=true;
  try{
   const base='https://www.gstatic.com/firebasejs/11.10.0/';
   const [app,a,f]=await Promise.all([import(base+'firebase-app.js'),import(base+'firebase-auth.js'),import(base+'firebase-firestore.js')]);
   F={...app,...a,...f};
   // A named Firebase app keeps the partner login separate from the owner web app.
   const instance=F.initializeApp(root.GBCFirebaseConfig,'gbc-readonly');
   auth=F.getAuth(instance);await F.setPersistence(auth,F.browserSessionPersistence);
   const db=F.initializeFirestore(instance,{localCache:F.memoryLocalCache()});
   session=createViewerSession(F,db,auth,emit);
   F.onAuthStateChanged(auth,account=>void session.attach(account));
  }catch(e){emit({type:'account',signedIn:false});emit({type:'error',message:'Не удалось подключить облако. Обновите страницу.'});}
 },
 async login(){
  if(busy)return;if(!auth){emit({type:'error',message:'Облако ещё загружается.'});return;}
  busy=true;
  try{const p=new F.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});await F.signInWithPopup(auth,p);}
  catch(e){emit({type:'error',message:'Вход не выполнен. Выберите разрешённый аккаунт и разрешите всплывающее окно.'});}
  finally{busy=false;}
 },
 async logout(){session?.leave();if(auth)await F.signOut(auth);}
};
})(typeof window==='undefined'?globalThis:window);

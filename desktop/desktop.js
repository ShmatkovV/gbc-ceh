(function(){
'use strict';
const KEY='gbc.ceh.preview.v1';
/** Excel-compatible semicolon CSV, with numeric ruble cells and formula injection guard. */
function csvCell(value,numeric=false){
 let text=String(value??'');
 if(numeric&&/^[-−]?[\d\s\u00a0\u202f]+(?:,\d{1,2})?\s*₽$/.test(text.trim()))return text.trim().replace(/₽|[\s\u00a0\u202f]/g,'').replace('−','-');
 if(/^[\s\u0000-\u001f]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;
 return '"'+text.replace(/"/g,'""')+'"';
}
function financeCSV(rows){
 return '\ufeff'+rows.map(row=>row.map((v,i)=>csvCell(v,i>0)).join(';')).join('\r\n')+'\r\n';
}
function cashChartData(core,data,from='',to=''){
 const r=core.financialAnalysis(data.orders||[],data.expenses||[],from,to,'completed');
 return {received:r.receipts+r.contributions+r.fundIn,spent:r.paidPurchases+r.orderCosts+r.overhead+r.loanPrincipal+r.withdrawals+r.contributionReturns+r.fundOut,net:r.cashNet};
}
if(typeof module==='object'&&module.exports){module.exports={csvCell,financeCSV,cashChartData};return;}
const $=(selector,root=document)=>root.querySelector(selector);
const text=(el)=>el?.textContent?.trim()||'';
const money=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(n||0)+' ₽';
const el=(tag,cls,content)=>{const a=document.createElement(tag);if(cls)a.className=cls;if(content!==undefined)a.textContent=content;return a;};
let installPrompt=null,canEdit=false;
const lockScreen=$('#desktop-lock');
const main=$('#main'), nav=$('#nav'), fileInput=$('#desktop-import');
function notify(message){window.GBCNative?.onEvent(JSON.stringify({type:'notice',message}));}
function download(name,data,type){
 const url=URL.createObjectURL(new Blob([data],{type})),a=el('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function today(){const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);}
window.GBCPreview={
 printOrder(title){const old=document.title;document.title=title||'ГБЦ ЦЕХ';try{window.print();}finally{document.title=old;}},
 beginExport(payload){download('GBC_CEH_backup_'+today()+'.json',payload,'application/json;charset=utf-8');},
 closeCourse(){/* No closing or navigation away without the user's action. */}
};
function setLocked(locked){
 canEdit=!locked;
 main.inert=locked;nav.inert=locked;lockScreen.hidden=!locked;
}
// Only one editor in a given browser profile/origin. Web Locks work on loopback.
setLocked(true);
$('#desktop-reload').addEventListener('click',()=>location.reload());
if(navigator.locks?.request){
 navigator.locks.request('gbc-ceh-desktop-edit',{ifAvailable:true},async lock=>{
   if(!lock){setLocked(true);return;}
   setLocked(false);await new Promise(()=>{});
 }).catch(()=>{setLocked(true);$('.desktop-lock-card p').textContent='Не удалось получить безопасный доступ к локальным данным. Откройте приложение в Microsoft Edge или Google Chrome и повторите.';});
}else{
 setLocked(true);$('.desktop-lock-card p').textContent='Для безопасного локального учёта откройте приложение в актуальном Microsoft Edge или Google Chrome.';
}
document.addEventListener('click',e=>{
 const button=e.target.closest?.('[data-act="restore-backup"]');
 if(!button||!canEdit)return;
 e.preventDefault();e.stopImmediatePropagation();fileInput.value='';fileInput.click();
},true);
fileInput.addEventListener('change',async()=>{
 const file=fileInput.files?.[0];fileInput.value='';
 if(!file||!canEdit)return;
 if(file.size>32*1024*1024){notify('Резервная копия слишком большая (более 32 МБ).');return;}
 try{const payload=await file.text();if(canEdit)window.GBCNative?.onEvent(JSON.stringify({type:'backupImport',payload}));}
 catch{notify('Не удалось открыть выбранный файл.');}
});
function reportRows(paper){
 const rows=[['ГБЦ ЦЕХ — финансовый отчёт']];
 for(const p of paper.querySelectorAll('.report-sub'))rows.push([text(p)]);
 const hero=$('.report-cash-hero',paper);
 if(hero){
   rows.push([],['Остаток кассы',text(hero.querySelector('strong'))]);
   const closing=$('.report-cash-closing',hero);
   if(closing)rows.push([text($('span',closing)),text($('b',closing))]);
 }
 for(const s of paper.querySelectorAll('.report-section')){
   rows.push([], [text($('h3',s))]);
   for(const tr of s.querySelectorAll('tr'))rows.push(Array.from(tr.cells,c=>text(c)));
   for(const p of s.querySelectorAll('.report-note'))rows.push([text(p)]);
 }
 return rows;
}
function addReportExport(){
 const paper=$('.finance-report-paper',main),actions=$('.compact-actions',main);
 if(!paper||!actions||$('.desktop-csv',actions))return;
 actions.classList.add('desktop-report-actions');
 const share=$('[data-act="finance-pdf"][data-target="share"]',actions);if(share)share.remove();
 const button=el('button','btn secondary desktop-csv','Экспорт в Excel (CSV)');
 button.addEventListener('click',()=>download('GBC_CEH_finance_'+today()+'.csv',financeCSV(reportRows(paper)),'text/csv;charset=utf-8'));
 actions.appendChild(button);
 const note=$('.no-print .finance-note',main);
 if(note)note.textContent='PDF: в диалоге печати выберите «Сохранить как PDF». CSV открывается в Excel. Отправляйте файлы вручную только нужному получателю.';
}
function addCashChart(){
 const tabs=$('.finance-tabs',main),filter=$('.finance-filter',main);
 if(!tabs||!filter||$('.desktop-cash-chart',main)||$('[data-view="operations"].active',tabs))return;
 let data,chart;
 try{
   data=JSON.parse(localStorage.getItem(KEY)||'null');
   if(!data)return;
   chart=cashChartData(window.GBC,data,$('#report-from',main)?.value||'',$('#report-to',main)?.value||'');
 }catch{return;}
 const card=el('section','card desktop-cash-chart');
 card.appendChild(el('div','card-title','Движение денег за выбранный период'));
 const maximum=Math.max(1,chart.received,chart.spent);
 for(const [label,amount,cls] of [['Поступления',chart.received,''],['Списания',chart.spent,'outgoing']]){
   const row=el('div','desktop-chart-row'),track=el('div','desktop-chart-track'),bar=el('div','desktop-chart-bar '+cls);
   bar.style.width=Math.max(0,Math.min(100,amount/maximum*100))+'%';track.appendChild(bar);
   row.append(el('span','',label),track,el('b','money',money(amount)));card.appendChild(row);
 }
 const total=el('div','sumrow');total.append(el('span','','Изменение кассы'),el('b','money',money(chart.net)));card.appendChild(total);
 card.appendChild(el('p','muted small finance-note','По учтённым операциям. Взносы и их возвраты входят в кассовое движение, не в прибыль.'));
 filter.insertAdjacentElement('afterend',card);
}
function refreshInstall(){
 const b=$('.desktop-install-button',main);
 if(b)b.hidden=!installPrompt;
}
function addSettings(){
 const active=$('#nav [data-page="settings"][aria-current="page"]');
 if(!active||$('.desktop-install-help',main))return;
 const stack=$('.vstack',main);if(!stack)return;
 const card=el('section','card desktop-install-help');
 card.appendChild(el('div','card-title','Установка на рабочий стол'));
 card.appendChild(el('p','muted','В Edge откройте меню «Приложения» и установите этот сайт как приложение. В Chrome используйте пункт установки приложения в меню или значок установки в адресной строке.'));
 const b=el('button','btn primary desktop-install-button','Установить приложение');b.hidden=!installPrompt;
 b.addEventListener('click',async()=>{if(!installPrompt)return;const current=installPrompt;installPrompt=null;refreshInstall();try{await current.prompt();await current.userChoice;}catch{}});
 card.appendChild(b);
 card.appendChild(el('p','muted small finance-note','Данные хранятся в текущем профиле браузера. Делайте копии JSON; очистка данных сайта может удалить локальную базу. Телефон пока не синхронизирован.'));
 stack.appendChild(card);
}
function adapt(){
 const tabs=$('.finance-tabs',main),paper=$('.finance-report-paper,.print-paper,.estimate-paper',main);
 main.classList.toggle('desktop-finance',!!tabs);
 main.classList.toggle('desktop-document',!!paper);
 for(const banner of main.querySelectorAll('.banner')){
   if(text(banner).startsWith('Локальная проверочная версия. Данные хранятся только'))banner.textContent='Локальная версия Windows. Облачная синхронизация пока не подключена. Сделайте резервную копию перед переносом данных; не ведите один учёт параллельно на двух устройствах.';
 }
 for(const p of main.querySelectorAll('.card p')){
   if(text(p).startsWith('Google Firebase подключается в Android-сборке'))p.textContent='Облачная синхронизация пока не подключена. Данные этого компьютера независимы от телефона.';
 }
 addCashChart();addReportExport();addSettings();refreshInstall();
}
new MutationObserver(adapt).observe(main,{childList:true,subtree:true});
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installPrompt=event;refreshInstall();});
window.addEventListener('appinstalled',()=>{installPrompt=null;refreshInstall();});
window.addEventListener('load',()=>{
 adapt();
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>notify('Не удалось подготовить автономный запуск без локального сервера. Приложение работает при запущенном стартере.'));
});
if(document.readyState==='complete')adapt();
})();

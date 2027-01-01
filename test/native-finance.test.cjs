const assert=require('node:assert/strict');
const C=require('../app/src/main/assets/core.js'),validate=require('../app/src/main/assets/native-finance.js');
const make=(id,kind,amount,extra={})=>({...C.fresh(),id,kind,amount,date:'2027-01-01',partner:'Виктор',active:true,...extra});
const dep=make('dep','contribution',5000);
const rtn=make('rtn','contributionReturn',4000);
const f=(rows,v)=>validate(C,JSON.stringify(rows),JSON.stringify(v));
assert(f([dep],rtn));
assert(!f([dep],{...rtn,amount:6000}));
assert(!f([dep,rtn],{...dep,amount:3000,revision:2}));
assert(!f([dep,rtn],{...rtn,id:'other',amount:2000}));
assert(f([dep,rtn],rtn)); // lost acknowledgement
const loan=make('loan','obligation',10000,{name:'Кредит',priorPaid:1000});
const payment=make('payment','shared',8000,{category:C.LOAN_CATEGORY,loanId:'loan'});
assert(f([loan],payment));
assert(!f([loan],{...payment,amount:10000}));
assert(!f([loan,payment],{...loan,amount:5000,revision:2}));
console.log('Native ledger validation passed');

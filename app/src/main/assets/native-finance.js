/* Native Android validates the same projected ledger as the cloud web transport. */
(function(root){
'use strict';
const validate=(C,rows,payload)=>{
 try{
  const v=JSON.parse(payload),expenses=JSON.parse(rows);
  const old=expenses.find(e=>e.id===v.id);
  if(old&&old.revision===v.revision&&old.updatedAt===v.updatedAt)return true;
  const affected=[v,old].filter(Boolean).map(e=>C.expenseKind(e)==='obligation'?e.id:C.isLoanPayment(e)?e.loanId:null).filter(Boolean);
  C.validateExpenseRelations([...expenses.filter(e=>e.id!==v.id),C.validateExpense(v)],true,affected);
  return true;
 }catch(e){return false;}
};
if(typeof module==='object'&&module.exports)module.exports=validate;
else root.GBCNativeFinance={validate:(rows,payload)=>validate(root.GBC,rows,payload)};
})(typeof window==='undefined'?globalThis:window);

const test=require('node:test'),assert=require('node:assert/strict'),V=require('../assets/pure-analysis-views.js');
const H=3600000;
function row(no,id,t=6,d=1,eligible=true){return {key:no+'|'+id,workOrderNo:no,productSpec:'產品',route:'L3 → D3',unit:'EA',machineId:id,machineName:id,
  originalMs:t*H,deductionMs:d*H,netMs:(t-d)*H,valid:true,sampleEligible:eligible,quantity:2,standardMs:2*H,sampleCount:2,source:'fixed',trialMethod:'扣完整'};}
test('order totals and schedule reference share trial results, without changing inputs',()=>{
  const result={rows:[row('A','L3'),row('A','D3',3,1)]},before=JSON.stringify(result),v=V.build(result);
  assert.equal(v.orders[0].originalMs,9*H);assert.equal(v.orders[0].deductionMs,2*H);assert.equal(v.orders[0].netMs,7*H);
  assert.equal(v.orders[0].referenceMs,8*H);assert.equal(JSON.stringify(result),before);
});
test('averages count complete reliable orders once, exclude partial and pending rather than zero',()=>{
  const bad={...row('C','D3'),valid:false,netMs:null,deductionMs:null};
  const result={rows:[row('A','L3'),row('A','D3',3,1),row('B','L3',8,1),row('B','D3',5,1),row('C','L3'),bad,row('D','L3',1,0,false)]};
  const v=V.build(result),p=v.products[0];assert.equal(p.orderCount,4);assert.equal(p.sampleCount,2);assert.equal(p.excludedCount,2);
  assert.equal(p.averageOriginalMs,11*H);assert.equal(p.averageDeductionMs,2*H);assert.equal(p.averageNetMs,9*H);
  assert.equal(v.orders.find(r=>r.workOrderNo==='C').netMs,null);assert.equal(v.orders.find(r=>r.workOrderNo==='C').referenceMs,null);
  assert.equal(v.orders.find(r=>r.workOrderNo==='D').netMs,H);assert.match(v.orders.find(r=>r.workOrderNo==='D').status,/待確認/);
});
test('machine shares use identical comparable population and ratios sum to one',()=>{
  const rows=[row('A','L3'),row('A','D3',3,1),{...row('B','D3'),valid:false,netMs:null,deductionMs:null}];
  const v=V.build({rows});assert.equal(v.machines[1].excludedCount,1);assert.equal(v.originalTotal,9*H);assert.equal(v.netTotal,7*H);
  assert.equal(v.machines.reduce((s,r)=>s+r.originalShare,0),1);assert.equal(v.machines.reduce((s,r)=>s+r.netShare,0),1);
  for(const r of v.machines)assert.equal(r.originalMs-r.deductionMs,r.netMs);
});
test('zero samples and unavailable references remain blank, valid zero deduction stays zero',()=>{
  const r=row('A','L3',.5,0,false);r.standardMs=null;r.sampleCount=0;const v=V.build({rows:[r]}),s=V.sheets(v);
  assert.equal(v.products[0].sampleCount,0);assert.equal(v.products[0].averageNetMs,null);assert.equal(s.schedule[0]['排程參考工時(小時)'],null);
  assert.equal(s.flow[0]['換模推估扣除時間(小時)'],0);assert.equal(s.flow[0]['純加工試算時間(小時)'],.5);
});
test('actual deductions remain separate; product route and unit differences never merge',()=>{
  const actual={...row('A','L3',6,2),source:'actual'};
  const v=V.build({rows:[actual,{...row('B','L3'),route:'L3'},{...row('C','L3'),unit:'SET'}]});
  assert.equal(v.products.length,3);assert.equal(v.products[0].averageEstimatedDeductionMs,0);assert.equal(v.products[0].averageActualDeductionMs,2*H);
  assert.equal(V.sheets(v).flow[0]['換模推估扣除時間(小時)'],null);
});
test('duplicate selection does not duplicate orders, shares or process rows',()=>{
  const r=row('A','L3'),v=V.build({rows:[r,r]});assert.equal(v.orders.length,1);assert.equal(v.flow.length,1);assert.equal(v.machines[0].netMs,5*H);
});

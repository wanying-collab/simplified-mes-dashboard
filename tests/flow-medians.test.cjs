const test = require('node:test');
const assert = require('node:assert/strict');
const {percentile} = require('../assets/iqr-alerts.js');
const flow = require('../scripts/flow-statistics.cjs')(percentile);

test('inclusive percentile, two-sided filtering, no mutation',()=>{
  const values = [100,10,11,12,13,14,0];
  assert.equal(percentile(values,.25),10.5);
  assert.deepEqual(flow.median(values),{ms:12,count:5,excluded:2});
  assert.equal(values[0],100);
  assert.deepEqual(flow.median([1,2,3,4,7]),{ms:3,count:5,excluded:0});
  assert.deepEqual(flow.median([1,2,3,4,8]),{ms:2.5,count:4,excluded:1});
});
test('small and concentrated samples keep extremes',()=>{
  assert.deepEqual(flow.median([1,2,3,100]),{ms:2.5,count:4,excluded:0});
  assert.deepEqual(flow.median([2,2,2,2,100]),{ms:2,count:5,excluded:0});
  assert.deepEqual(flow.median([null,NaN,-1]),{ms:null,count:0,excluded:0});
});
test('per-order units and independent waiting and pure eligibility',()=>{
  const orders=[10,20,30,40,500].map((t,i)=>({workOrderNo:i,quantity:[1,4,3,0,100][i],
    totalProcessingMs:t,totalWaitingMs:i===0?null:0}));
  const pure=new Map(orders.map(o=>[o.workOrderNo,{originalSampleEligible:true,sampleEligible:o.workOrderNo<2,
    quantity:o.quantity,netMs:8,pureUnitMs:8/o.quantity}]));
  const s=flow.summarize(orders,pure,[],[]);
  assert.deepEqual(s.total,{ms:25,count:4,excluded:1});
  assert.deepEqual(s.unit,{ms:7.5,count:4,excluded:0});
  assert.deepEqual(s.waiting,{ms:0,count:4,excluded:0});
  assert.deepEqual(s.netUnit,{ms:5,count:2,excluded:0});
});
test('Excel route footer reports retained counts, empty samples and numeric elapsed days over 24h',()=>{
  const s=flow.summarize([{workOrderNo:1,quantity:2,totalProcessingMs:108000000}],
    new Map([[1,{originalSampleEligible:true,sampleEligible:true,quantity:2,netMs:90000000,pureUnitMs:45000000}]]),[],[]);
  const rows=flow.footer([{}, {key:'totalProcessingMs'},{key:'totalWaitingMs'}],s,String);
  assert.equal(rows.length,5);
  assert.equal(rows[0].excelExtra[1],'1 筆／離群排除 0 筆');
  assert.equal(rows[1].excelExtra[1],25/24);
  assert.equal(rows[2].excelExtra[3],12.5/24);
  assert.equal(rows[3].cells[2],'—');
});

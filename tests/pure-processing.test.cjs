const test=require('node:test'),assert=require('node:assert/strict');
const P=require('../assets/pure-processing.js');
const H=3600000,at=h=>new Date(2026,10,16,h),work=(a,b)=>b-a;
function order(no='A',id='L11',hours=6,q=2){return {workOrderNo:no,productSpec:'產品',requiredItem:'料件',quantity:q,unit:'EA',completed:true,
  includeInAverage:true,processingIncludeInAverage:true,stations:[{machineId:id,machineName:id,startAt:at(8),endAt:at(8+hours),processingMs:hours*H,operator:'甲',endOperator:'乙'}],
  rawRecords:[{quantity:q}],unpairedSegments:[],eventIssues:[]};}
function setup(no,action,h,id='L11'){return {id:no+action+h,machineId:id,workOrderNo:no,recordedAt:at(h),originalRow:{動作狀態:action==='begin'?'換模開始Mold change begins':'換模結束Mold change complete'}};}
function calc(orders=[order()],events=[],settings=P.config()){return P.analyze(orders,events,settings,work);}
test('defaults and explicit historical aliases match IDs without guessing old Lxx',()=>{
  assert.equal(P.config().hours.L11,2.5);assert.equal(P.config().hours.L2,2);assert.equal(P.config().hours.L3,1);
  assert.equal(P.machineId('D4(原L16改)'),'D4');assert.equal(P.machineId('M2（原 L18 改）'),'M2');assert.equal(P.machineId('L16'),'L16');
  assert.equal(P.machineId('D4(原L15改)'),'D4(原L15改)');assert.equal(P.machineId('CHM4020NC'),'CHM 4020 NC');
});
test('fixed deduction once per order machine regardless of Resume count or operator',()=>{
  const o=order();o.stations.push({...o.stations[0],startAt:at(15),endAt:at(17),processingMs:2*H,operator:'丙'});
  const r=calc([o]).rows[0];assert.equal(r.originalMs,8*H);assert.equal(r.deductionMs,2.5*H);assert.equal(r.netMs,5.5*H);assert.equal(r.unitMs,2.75*H);assert.match(r.operators,/甲.*乙.*丙/);
});
test('batch deduction never multiplies by quantity across operators and repeated sessions',()=>{
  for(const [first,second,expected,method]of [[1,1,0,'不扣'],[2,2,1.25,'扣一半'],[6,2,2.5,'扣完整']]){
    for(const q of [1,5,20]){
      const o=order('BATCH','L11',first,q);
      o.stations.push({...o.stations[0],startAt:at(15),endAt:at(15+second),processingMs:second*H,operator:'丙',endOperator:'丁'});
      const result=calc([o]),r=result.rows[0],excel=P.sheets(result).details[0];
      assert.equal(result.rows.length,1);assert.equal(r.originalMs,(first+second)*H);
      assert.equal(r.deductionMs,expected*H);assert.equal(r.netMs,(first+second-expected)*H);
      assert.equal(r.unitMs,r.netMs/q);assert.equal(r.trialMethod,method);
      assert.equal(excel['本次採計扣除(小時)'],expected);
      assert.equal(excel['單件純加工工時(小時)'],(first+second-expected)/q);
    }
  }
  for(const q of [1,5,20]){
    const result=calc([order('A','L11',6,q)],[setup('A','begin',7),setup('A','end',10)]),r=result.rows[0];
    assert.equal(r.deductionMs,2*H);assert.equal(r.unitMs,4*H/q);assert.equal(r.trialMethod,'實際換模');
  }
});
test('different machines and orders deduct separately, parallel processing remains additive',()=>{
  const a=order();a.stations.push({...order('A','D3',3).stations[0]});const r=calc([a,order('B')]);
  assert.equal(r.rows.length,3);assert.equal(r.totals.deductionMs,6*H);assert.equal(a.stations[0].processingMs,6*H);
});
test('actual setup outside processing has zero overlap and no fixed deduction',()=>{
  const r=calc([order()],[setup('A','begin',6),setup('A','end',8)]).rows[0];
  assert.equal(r.actualMs,2*H);assert.equal(r.overlapMs,0);assert.equal(r.fixedMs,null);assert.equal(r.deductionMs,0);assert.equal(r.netMs,6*H);
});
test('actual partial overlap only deducts shared interval',()=>{
  const r=calc([order()],[setup('A','end',10),setup('A','begin',7)]).rows[0];assert.equal(r.actualMs,3*H);assert.equal(r.deductionMs,2*H);assert.equal(r.netMs,4*H);
});
test('actual multiple paired sessions and processing breaks are unioned without double subtraction',()=>{
  const r=calc([order()],[setup('A','begin',8),setup('A','end',9),setup('A','begin',10),setup('A','end',11)]).rows[0];assert.equal(r.deductionMs,2*H);assert.equal(r.fixedMs,null);
});
test('incomplete setup permits flagged simple estimates but never reliable standards',()=>{
  for(const events of [[setup('A','begin',8)],[setup('A','end',10)],[setup('A','end',8),setup('A','begin',10)],
    [setup('A','begin',8),setup('A','begin',8),setup('A','end',10)]]){
    const r=calc([order()],events).rows[0];assert.equal(r.source,'fixed');assert.equal(r.netMs,3.5*H);assert.equal(r.fixedMs,2.5*H);assert.ok(r.reason);
    assert.equal(r.actualMs,null);assert.equal(r.completeActual,false);assert.equal(r.sampleEligible,false);
  }
});
test('open, anomalous and overlapping processing stay unavailable, never clamped to zero',()=>{
  const open=order(),issue=order(),overlap=order();open.stations[0].isOpen=true;issue.eventIssues=[{machineId:'L11'}];overlap.stations.push({...overlap.stations[0]});
  for(const o of [open,issue,overlap]){const r=calc([o]).rows[0];assert.equal(r.netMs,null);assert.equal(r.deductionMs,null);assert.ok(r.reason);assert.equal(r.sampleEligible,false);}
});
test('explicit zero machines are exempt, unknown machines not inferred',()=>{
  for(const id of ['YTURN-20','VYURN-26']){const r=calc([order('A',id)]).rows[0];assert.equal(r.source,'exempt');assert.equal(r.netMs,6*H);}
  const r=calc([order('A','UNKNOWN')]).rows[0];assert.equal(r.netMs,6*H);assert.equal(r.deductionMs,0);assert.equal(r.fixedReferenceMs,null);
  assert.equal(r.trialMethod,'不扣');assert.equal(r.sampleEligible,false);assert.match(r.reason,/未設定/);
});
test('missing and conflicting quantity preserve net trial but never invent unit hours',()=>{
  for(const q of [null,'',0,-1]){const r=calc([order('A','L11',6,q)]).rows[0];assert.equal(r.unitMs,null);assert.equal(r.sampleEligible,false);assert.equal(r.netMs,3.5*H);}
  const o=order();o.rawRecords.push({quantity:3});assert.equal(calc([o]).rows[0].unitMs,null);
});
test('standards use per-order unit median with 0/1/2-4/5+ tiers',()=>{
  for(const n of [1,2,3,4,5,6]){
    const orders=Array.from({length:n},(_,i)=>order('A'+i,'L11',4+i,i+1));const r=calc(orders),g=r.standards[0];
    const v=orders.map((o,i)=>(4+i-(4+i<5?1.25:2.5))*H/(i+1)).sort((a,b)=>a-b);
    assert.equal(g.standardMs,(v[Math.floor((n-1)/2)]+v[Math.floor(n/2)])/2);assert.equal(g.status,n===1?'低頻':n<5?'初步標準':'樣本較充足');assert.equal(g.sampleCount,n);
  }
  const o=order();o.processingIncludeInAverage=false;const g=calc([o]).standards[0];assert.equal(g.standardMs,null);assert.equal(g.status,'無標準工時');
});
test('different products machines routes and units do not merge; waiting incompleteness does not exclude reliable processing',()=>{
  const a=order('A'),b=order('B'),c=order('C','D3'),d=order('D'),e=order('E');
  b.productSpec='其他';d.stations.push(order('D','D3').stations[0]);e.unit='SET';a.waitingDataComplete=false;
  const r=calc([a,b,c,d,e]);assert.equal(r.rows[0].sampleEligible,true);assert.equal(r.standards.length,6);
});
test('raw events and core model are immutable; exports share numbers and represent null as null',()=>{
  const orders=[order()],events=[setup('A','begin',6),setup('A','end',8)],before=JSON.stringify([orders,events]);const r=calc(orders,events),s=P.sheets(r);
  assert.equal(JSON.stringify([orders,events]),before);assert.equal(s.details[0]['純加工工時(小時)'],6);assert.equal(s.details[0]['實際換模重疊(小時)'],0);
  assert.equal(s.details[0]['固定換模參考時間(小時)'],2.5);assert.equal(s.standards[0]['單件純加工標準工時試算(小時)'],3);
});
test('settings persist and JSON round-trip; corrupt imports do not change saved data',()=>{
  const store=new Map(),storage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};const c=P.config();c.hours.L11=3;
  P.save(storage,c);const loaded=P.load(storage);assert.equal(loaded.settings.hours.L11,3);assert.deepEqual(P.config(JSON.parse(JSON.stringify(loaded.settings))),loaded.settings);
  const before=store.get(P.KEY);assert.throws(()=>P.save(storage,{version:1,hours:{L11:-1}}));assert.equal(store.get(P.KEY),before);
  assert.throws(()=>P.config({version:9,hours:{L11:3}}));assert.equal(P.load({getItem:()=>'{'}).settings.hours.L11,2.5);
});
test('missing setup identity is retained and does not silently permit fixed deduction',()=>{
  const r=calc([order()],[setup('A','begin',8,'')]);assert.equal(r.orphans.length,1);assert.equal(r.rows[0].netMs,null);
});

test('processing below one hour stays valid when exempt or actual setup is outside processing',()=>{
  for(const id of ['YTURN-20','VYURN-26','L11']){
    const o=order('A',id,1,2);o.stations[0].endAt=new Date(+at(8)+1817000);o.stations[0].processingMs=1817000;
    const events=id==='L11'?[setup('A','begin',6),setup('A','end',8)]:[];
    const r=calc([o],events).rows[0];assert.equal(r.valid,true);assert.equal(r.netMs,1817000);
    assert.equal(r.unitMs,908500);assert.equal(r.sampleEligible,true);assert.equal(r.standardMs,908500);
  }
  const o=order('A','L11',1);o.stations[0].endAt=new Date(+at(8)+1817000);o.stations[0].processingMs=1817000;
  const r=calc([o]).rows[0];assert.equal(r.netMs,1817000);assert.equal(r.deductionMs,0);assert.equal(r.sampleEligible,false);assert.match(r.reason,/工時不足換模推估/);
  assert.equal(o.stations[0].processingMs,1817000);
});

test('new history automatically updates sample count and median without rounding to hours',()=>{
  const a=order('A','VYURN-26',1,4),b=order('B','VYURN-26',2,8);
  assert.equal(calc([a]).standards[0].status,'低頻');
  const g=calc([a,b]).standards[0];assert.equal(g.sampleCount,2);assert.equal(g.standardMs,H/4);assert.equal(g.status,'初步標準');
});

test('fixed equality retains original; former 20% guard never blocks piecewise numbers',()=>{
  const equal=calc([order('A','L3',1)]).rows[0];assert.equal(equal.netMs,H);assert.equal(equal.deductionMs,0);assert.equal(equal.fixedReferenceMs,H);assert.equal(equal.sampleEligible,false);
  const make=seconds=>{const o=order('A','L3',1);o.stations[0].endAt=new Date(+at(8)+seconds*1000);o.stations[0].processingMs=seconds*1000;return calc([o]).rows[0];};
  const below=make(4499),boundary=make(4500);
  assert.equal(below.netMs,2699000);assert.equal(below.valid,true);assert.equal(below.sampleEligible,false);assert.match(below.sampleReason,/短工時推估不可靠/);
  assert.equal(boundary.netMs,2700000);assert.equal(boundary.sampleEligible,true);assert.equal(boundary.shortEstimate,false);
});

test('actual setup is not subject to fixed-size or 20 percent protection',()=>{
  const o=order('A','L11',1);o.stations[0].processingMs=H;
  const begin=setup('A','begin',8),end=setup('A','end',9);end.recordedAt=new Date(+at(8)+.9*H);
  const r=calc([o],[begin,end]).rows[0];assert.equal(r.valid,true);assert.equal(r.netMs,.1*H);assert.equal(r.sampleEligible,true);assert.equal(r.shortEstimate,false);
});

test('Excel short trials retain original, zero deduction, reference and qualification',()=>{
  const s=P.sheets(calc([order('A','L11',1)]));const r=s.details[0];
  assert.equal(r['固定換模參考時間(小時)'],2.5);assert.equal(r['原始加工工時(小時)'],1);
  assert.equal(r['實際換模工時(小時)'],null);assert.equal(r['本次採計扣除(小時)'],0);
  assert.equal(r['扣除後加工工時(小時)'],1);assert.equal(r['試算方式'],'不扣');assert.equal(r['本次推估換模扣除時間(小時)'],0);
  assert.equal(r['可納入純加工標準樣本'],'否');assert.match(r['資料異常狀態'],/工時不足換模推估/);
});

test('piecewise boundaries, fractional seconds, zero and unknown settings',()=>{
  for(const [seconds,deduct,method]of [[1800,0,'不扣'],[3600,0,'不扣'],[3600.001,1800,'扣一半'],[7199.999,1800,'扣一半'],[7200,3600,'扣完整'],[10800,3600,'扣完整']]){
    const o=order('A','L3',1);o.stations[0].endAt=new Date(+at(8)+seconds*1000);o.stations[0].processingMs=seconds*1000;
    const r=calc([o]).rows[0];assert.equal(r.valid,true);assert.equal(r.trialMethod,method);assert.equal(r.deductionMs,deduct*1000);
    assert.equal(r.netMs,seconds*1000-deduct*1000);assert.equal(r.actualMs,null);
  }
  const o=order('A','L3',1),r=calc([o],[],{version:1,hours:{L3:0}}).rows[0];assert.equal(r.deductionMs,0);assert.equal(r.netMs,H);assert.equal(r.sampleEligible,true);
});

test('incomplete setup and unset machine retain reliable original totals without fictitious actual time',()=>{
  const r=calc([order('A','UNKNOWN')],[setup('A','begin',7,'UNKNOWN')]).rows[0];
  assert.equal(r.valid,true);assert.equal(r.netMs,6*H);assert.equal(r.actualMs,null);assert.equal(r.sampleEligible,false);assert.match(r.reason,/缺少結束.*未設定/);
});

function batchRows(qs,ys){return qs.map((q,i)=>({workOrderNo:'B'+i,requiredItem:'ITEM',productSpec:'產品',machineId:'L3',route:'L3',unit:'EA',
  quantity:q,originalMs:(ys?ys[i]:2+.5*q)*H,historyEligible:true,historyReason:''}));}
test('independent batch model recovers fixed plus unit hours and uses original hours',()=>{
  const rows=batchRows([1,2,3,4,5,6]);const g=P.batchAnalysis(rows)[0];
  assert.equal(g.valid,true);assert.equal(g.fixedBatchMs,2*H);assert.equal(g.unitProcessingMs,.5*H);assert.equal(g.r2,1);assert.equal(g.cvRatio,0);
  const again=P.batchAnalysis(rows.map(r=>({...r,netMs:0,deductionMs:r.originalMs,shortEstimate:true})))[0];assert.deepEqual(again,g);
});
test('batch model requires samples, batch spread, meaningful nonnegative fit and validation',()=>{
  for(const rows of [batchRows([1,2,3,4]),batchRows([1,1,1,2,2,2]),batchRows([10,11,12,10,11,12]),
    batchRows([1,2,3,4,5,6],[1,2,3,4,5,6].map(q=>2*q-1)),batchRows([1,2,3,4,5,6],[5,4,3,2,1,.5]),
    batchRows([1,2,3,4,5,6],[1,20,1,20,1,20])]){
    const g=P.batchAnalysis(rows)[0];assert.equal(g.valid,false);assert.equal(g.fixedBatchMs,null);assert.equal(g.unitProcessingMs,null);assert.ok(g.reason);
  }
});
test('batch grouping keeps items machines routes units apart and does not erase invalid history',()=>{
  const rows=batchRows([1,2,3,4,5,6]);const excluded={...rows[0],workOrderNo:'bad',historyEligible:false,historyReason:'未封閉'};
  const groups=P.batchAnalysis([...rows,excluded,{...rows[0],requiredItem:'OTHER'},{...rows[0],machineId:'D3'},{...rows[0],route:'L3 → D3'},{...rows[0],unit:'SET'}]);
  assert.equal(groups.length,5);assert.equal(groups[0].sampleCount,6);assert.equal(groups[0].excludedCount,1);assert.equal(groups[0].history.length,7);
  assert.equal(groups[0].history.at(-1).reason,'未封閉');
});

test('short fixed estimates remain eligible original batch history, but never pure standards',()=>{
  const o=order('A','L11',3);o.stations[0].processingMs=2.6*H;o.stations[0].endAt=new Date(+at(8)+2.6*H);
  const r=calc([o]);assert.equal(r.rows[0].shortEstimate,true);assert.equal(r.rows[0].sampleEligible,false);
  assert.equal(r.rows[0].historyEligible,true);assert.equal(r.batches[0].sampleCount,1);
});

test('batch predictions never extrapolate unknown or outside observed quantities',()=>{
  const rows=batchRows([1,2,3,4,5,6]);rows.push({...rows[0],quantity:20,historyEligible:false},{...rows[0],quantity:null,historyEligible:false});
  const r=P.batchAnalysis(rows)[0];assert.equal(r.valid,true);assert.equal(r.history.at(-2).predictedMs,null);assert.equal(r.history.at(-1).predictedMs,null);
});

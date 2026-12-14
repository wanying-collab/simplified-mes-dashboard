const test=require('node:test'),assert=require('node:assert/strict'),C=require('../assets/continuous-setup.js');
const H=3600000,base=Date.parse('2026-07-06T13:00:00+08:00');
function row(no,start,end,extra={}){return {key:C.key(no,'L3'),workOrderNo:no,machineId:'L3',requiredItem:'part',productSpec:'product',originalMs:4*H,deductionMs:H,netMs:3*H,quantity:2,valid:true,source:'fixed',sampleEligible:true,setupEventCount:0,start,end,...extra};}
// Offsets from Monday 13:00 Taipei; use a covered calendar year, not Unix epoch dates.
function run(rows,records=[],entries=[]){
  const orders=rows.map(r=>({workOrderNo:r.workOrderNo,stations:[{machineId:r.machineId,startAt:new Date(base+r.start),endAt:new Date(base+r.end)}]}));
  const raw=records.map(r=>({...r,recordedAt:r.recordedAt&&new Date(base+Number(r.recordedAt))}));
  return C.analyze({rows},orders,raw,{version:1,entries});
}
const A=()=>row('A',0,4*H),B=()=>row('B',19*H,23*H);
const at=s=>Date.parse(s+'+08:00')-base;
function gap(end,start,records=[]){
  const t=at(end),u=at(start);
  return run([row('A',t-4*H,t),row('B',u,u+4*H)],records).rows[1];
}
function manual(a,b,decision='same_batch'){return {key:b.key,previousKey:a.key,signature:C.signature(a,b),decision,note:'現場指定共用模具'};}
test('consecutive same material and product: first original, next zero; immutable',()=>{const rows=[A(),B()],before=JSON.stringify(rows),r=run(rows);assert.equal(r.rows[0].correctedDeductionMs,H);assert.equal(r.rows[1].correctedDeductionMs,0);assert.equal(r.rows[1].netMs,4*H);assert.equal(r.rows[1].unitMs,2*H);assert.equal(JSON.stringify(rows),before);});
test('three-order chain across closing and lunch only deducts on first',()=>{const r=run([A(),B(),row('C',24*H,28*H)]);assert.deepEqual(r.rows.map(r=>r.correctedDeductionMs),[H,0,0]);});
test('extended unreported work time starts a new deduction; next close pair can continue',()=>{
  const r=run([A(),row('B',1000*H,1004*H),row('C',1004*H+60000,1008*H)]);
  assert.deepEqual(r.rows.map(x=>x.correctedDeductionMs),[H,H,0]);
  assert.equal(r.rows[1].status,'待確認');assert.equal(r.rows[1].netMs,3*H);assert.equal(r.totals.pending,1);
});
test('normal overnight handoff with 26:06 working gap survives',()=>assert.equal(gap('2026-07-02T16:57:57','2026-07-03T08:24:03').correctedDeductionMs,0));
test('30 working minutes allowed; one more second needs review',()=>{
  assert.equal(gap('2026-07-06T09:45:00','2026-07-06T10:30:00').correctedDeductionMs,0);
  assert.equal(gap('2026-07-06T14:45:00','2026-07-06T15:30:01').status,'待確認');
});
test('R2-2 lunch leaves 2:04:27 without reports: keep original deduction and reason in Excel',()=>{
  const r=gap('2026-08-20T11:49:33','2026-08-20T14:54:00');
  assert.equal(r.status,'待確認');assert.equal(r.correctedDeductionMs,H);
  assert.match(C.sheets({rows:[r]})[0]['原因'],/03:04:27.*02:04:27/);
});
test('weekend excludes Sunday and only counts Saturday with machine evidence',()=>{
  const a='2026-07-03T16:55:00',b='2026-07-06T08:05:00';
  const event={machineId:'L3',actionStatus:'End',recordedAt:new Date(at('2026-07-04T10:00:00'))};
  assert.equal(gap(a,b,[]).correctedDeductionMs,0);
  assert.equal(gap(a,b,[{...event,machineId:'L4'}]).correctedDeductionMs,0);
  assert.equal(gap(a,b,[{...event,recordedAt:new Date(at('2026-07-05T10:00:00'))}]).correctedDeductionMs,0);
  assert.equal(gap(a,b,[event]).status,'待確認');
});
test('holiday and closing are not idle shop hours',()=>assert.equal(gap('2026-06-18T16:59:00','2026-06-22T08:01:00').correctedDeductionMs,0));
test('unavailable calendar never silently grants a waiver',()=>assert.equal(gap('2028-07-03T08:30:00','2028-07-03T08:33:00').status,'待確認'));
test('a same-batch decision cannot force a pending long gap to zero',()=>{
  const a=A(),b=row('B',1000*H,1004*H);
  for(const next of [b,{...b,requiredItem:'other'}]){
    const result=run([a,next],[],[manual(a,next)]),r=result.rows[1];
    assert.equal(r.status,'待確認');assert.equal(r.correctedDeductionMs,H);
    assert.equal(r.netMs,3*H);assert.equal(r.canConfirm,false);
    assert.equal(result.totals.manual,0);assert.equal(result.totals.changed,0);
    assert.equal(C.sheets(result)[1]['人工指定'],'同批指定（未套用）');
  }
  assert.equal(run([a,b],[],[manual(a,b,'separate')]).rows[1].correctedDeductionMs,H);
});
test('automatic exemptions are labelled as estimates in both rows and Excel',()=>{
  const result=run([A(),B()]);
  assert.equal(result.totals.automatic,1);
  assert.equal(result.rows[1].status,'自動連續免扣（系統推估）');
  assert.equal(C.sheets(result)[1]['試算狀態'],result.rows[1].status);
});
test('input row order does not decide machining sequence',()=>assert.equal(run([B(),A()]).rows[1].correctedDeductionMs,0));
test('intervening different part resets batch',()=>{const r=run([A(),row('X',6*H,10*H,{requiredItem:'other',productSpec:'other'}),B()]);assert.equal(r.rows[2].correctedDeductionMs,H);});
test('different machine cannot share setup',()=>{const b=B();b.machineId='L4';b.key=C.key('B','L4');assert.equal(run([A(),b]).rows.find(r=>r.workOrderNo==='B').correctedDeductionMs,H);});
test('different product cannot auto exempt even same material',()=>assert.equal(run([A(),{...B(),productSpec:'other'}]).rows[1].correctedDeductionMs,H));
test('empty identity cannot auto exempt',()=>assert.equal(run([{...A(),requiredItem:''},{...B(),requiredItem:''}]).rows[1].correctedDeductionMs,H));
test('overlap retains original and flags pending',()=>{const r=run([A(),row('B',H,5*H)]);assert.ok(r.rows.every(r=>r.status==='待確認'));assert.deepEqual(r.rows.map(r=>r.correctedDeductionMs),[H,H]);});
test('same timestamp transition ambiguous',()=>assert.equal(run([A(),row('B',4*H,8*H)]).rows[1].status,'待確認'));
test('invalid preceding pair blocks exemption',()=>assert.equal(run([{...A(),valid:false},B()]).rows[1].status,'待確認'));
test('current invalid is not repaired',()=>{const r=run([A(),{...B(),valid:false,deductionMs:null,netMs:null}]).rows[1];assert.equal(r.correctedDeductionMs,null);assert.equal(r.netMs,null);});
test('complete actual setup preserved even zero overlap',()=>{const r=run([A(),{...B(),source:'actual',setupEventCount:2,completeActual:true,deductionMs:0,netMs:4*H}]).rows[1];assert.equal(r.status,'實際換模');assert.equal(r.correctedDeductionMs,0);});
test('partial actual setup blocks automatic and manual exemption',()=>{const a=A(),b={...B(),setupEventCount:1};assert.equal(run([a,b],[],[manual(a,b)]).rows[1].status,'待確認');});
test('zero fixed settings remain original',()=>{const r=run([A(),{...B(),source:'exempt',deductionMs:0,netMs:4*H}]).rows[1];assert.equal(r.correctedDeductionMs,0);assert.equal(r.status,'原公式');});
test('unset settings not invented',()=>assert.equal(run([A(),{...B(),source:'unset'}]).rows[1].status,'原公式'));
test('unpaired other part raw start blocks continuity',()=>{const raw={machineId:'L3',workOrderNo:'X',recordedAt:new Date(10*H),actionStatus:'Start',originalRow:{}};assert.equal(run([A(),B()],[raw]).rows[1].status,'待確認');});
test('invalid timestamp cannot be silently skipped',()=>{const raw={machineId:'L3',workOrderNo:'X',recordedAt:null,actionStatus:'Resume',originalRow:{}};assert.equal(run([A(),B()],[raw]).rows[1].status,'待確認');});
test('late End alone is not a new machining block',()=>{const raw={machineId:'L3',workOrderNo:'X',recordedAt:new Date(10*H),actionStatus:'End',originalRow:{}};assert.equal(run([A(),B()],[raw]).rows[1].correctedDeductionMs,0);});
test('manual shared mold supports different materials',()=>{const a=A(),b={...B(),requiredItem:'second',productSpec:'second'};assert.equal(run([a,b],[],[manual(a,b)]).rows[1].status,'人工同批免扣');});
test('manual separate overrides automatic exemption',()=>{const a=A(),b=B();assert.equal(run([a,b],[],[manual(a,b,'separate')]).rows[1].correctedDeductionMs,H);});
test('manual confirmation cannot force overlapping orders to zero',()=>{const a=A(),b=row('B',H,5*H);const r=run([a,b],[],[manual(a,b)]).rows[1];assert.equal(r.status,'待確認');assert.equal(r.correctedDeductionMs,H);});
test('new intervening import invalidates prior manual link',()=>{const a=A(),b=B();const r=run([a,row('X',6*H,10*H),b],[],[manual(a,b)]).rows[2];assert.equal(r.status,'待確認');assert.equal(r.correctedDeductionMs,H);});
test('changed identity invalidates saved confirmation',()=>{const a=A(),b=B();assert.equal(run([a,{...b,productSpec:'changed'}],[],[manual(a,b)]).rows[1].status,'待確認');});
test('settings survive storage, JSON and fresh load; invalid import cannot overwrite',()=>{const data=new Map(),s={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},value={version:1,entries:[manual(A(),B())]};C.save(s,value);assert.deepEqual(C.load(s).settings,value);assert.deepEqual(C.config(JSON.parse(JSON.stringify(value))),value);assert.throws(()=>C.save(s,{version:2,entries:[]}));assert.deepEqual(C.load(s).settings,value);});
test('duplicate and cross machine manual keys rejected',()=>{const e=manual(A(),B());assert.throws(()=>C.config({version:1,entries:[e,e]}));assert.throws(()=>C.config({version:1,entries:[{...e,previousKey:C.key('A','L4')}]}));});
test('Excel hours match trial and missing actual time remains null',()=>{const r=run([A(),B()]);const s=C.sheets(r)[1];assert.equal(s['原換模扣除(小時)'],1);assert.equal(s['修正後換模扣除(小時)'],0);assert.equal(s['連續加工純加工試算(小時)'],4);assert.equal(s['實際換模紀錄(小時)'],null);});
test('filtering does not promote a subsequent order to first batch',()=>{const r=run([A(),B()]);assert.equal(C.select(r,[{workOrderNo:'B'}]).rows[0].correctedDeductionMs,0);});
test('quantity and personnel do not multiply deductions',()=>{const r=run([{...A(),quantity:100,operators:'甲／乙'},{...B(),quantity:8,operators:'丙'}]);assert.equal(r.rows[0].correctedDeductionMs,H);assert.equal(r.rows[1].unitMs,H/2);});
test('trial does not change original standard eligibility',()=>{const r=run([A(),{...B(),sampleEligible:false,sampleReason:'未完成'}]).rows[1];assert.equal(r.correctedDeductionMs,0);assert.equal(r.originalSampleEligible,false);});
test('other unpaired part inside preceding envelope is not skipped',()=>{const raw={machineId:'L3',workOrderNo:'X',recordedAt:new Date(2*H),actionStatus:'Pause',originalRow:{}};assert.equal(run([A(),B()],[raw]).rows[1].status,'待確認');});
test('setup event after previous machining blocks continuity even on previous order',()=>{const raw={machineId:'L3',workOrderNo:'A',recordedAt:new Date(10*H),actionStatus:'',originalRow:{'動作狀態':'換模開始Mold change begins'}};assert.equal(run([A(),B()],[raw]).rows[1].status,'待確認');});

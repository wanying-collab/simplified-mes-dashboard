const {test}=require('node:test'),assert=require('node:assert/strict'),pages=require('../scripts/build-pages-preview.cjs'),{functionText}=require('../scripts/production-classification.cjs');
test('primary waiting preserves pairing processing completion raw export and archive source',()=>{
 const a=pages.previousComparisonRelease(),b=pages.productionRelease(),old=a.get('assets/simple-mes.js').toString(),next=b.get('assets/simple-mes.js').toString();
 for(const name of ['buildWorkOrders','buildYearlyArchiveData','buildRawReportingSheet','calculateBreakDeductedWorkHours','calculateWidenedDuration','mapRowToRecord','isEligibleAverageOrder','buildMissedPauseAnalysis','calculateMachineAverageHours'])assert.equal(functionText(next,name),functionText(old,name),name);
 for(const name of ['pure-processing.js','pure-analysis-views.js','pure-processing-panel.js'])assert.deepEqual(a.get('assets/'+name),b.get('assets/'+name),name);
 assert.match(next,/projectEffectiveOrders\(buildWorkOrders\(filteredRecords\)\)/);assert.match(next,/扣除後等待工時/);
 assert.doesNotMatch(b.get('assets/wait-pure-panel.js').toString(),/已知時段小計|等待資料狀態|待確認原因/);
 for(const name of ['buildAnalysisSheets','exportWorkOrderDetailReport']){
  const get=s=>functionText(s.replace('async function '+name+'(','function '+name+'('),name).match(/const rawSheet = [\s\S]*?\n\s*\}\)\);/)[0];
  assert.equal(get(next),get(old),'raw export '+name);
 }
});
test('projection retains raw calendar and processing; incomplete waits are not zero or averaged',()=>{
 const E=require('../assets/effective-wait-primary.js'),a=new Date('2026-05-11T16:00:00+08:00'),b=new Date('2026-05-12T09:00:00+08:00');
 const transition={fromMachineKey:'L3__Lathe',toMachineKey:'D3__Drill',fromEndTime:a,toStartTime:b,waitingMs:17*3600000};
 const base={workOrderNo:'A',totalProcessingMs:3600000,totalWaitingMs:17*3600000,leadTimeMs:18*3600000,stations:[],stationTransitions:[transition],machineWorkSummary:[],stationAnalysis:[],completed:true};
 const wait={id:JSON.stringify(['A','L3','D3',+a,+b]),effectiveMs:2*3600000};
 const [p]=E.project([base],{orders:[],waits:[wait]});assert.equal(p.totalWaitingMs,2*3600000);assert.equal(p.leadTimeMs,3*3600000);assert.equal(p.calendarOriginal,base);assert.equal(base.totalWaitingMs,17*3600000);
 const [bad]=E.project([{...base,workOrderNo:'B'}],{orders:[],waits:[]});assert.equal(bad.totalWaitingMs,null);assert.equal(bad.leadTimeMs,null);assert.equal(bad.completed,true);
 const stats=E.summary([p,bad]);assert.equal(stats.totalWaitingMs,2*3600000);assert.equal(stats.averageLeadTimeMs,3*3600000);assert.equal(stats.invalidCount,1);assert.equal(stats.leadExcluded,1);
 const [zero]=E.project([base],{orders:[],waits:[{...wait,effectiveMs:0}]});assert.equal(zero.totalWaitingMs,0);assert.equal(zero.leadTimeMs,3600000);assert.equal(E.mean([p.totalWaitingMs,zero.totalWaitingMs,bad.totalWaitingMs]),3600000);
});
test('existing IQR quartiles groups and exact thresholds are retained',()=>{
 const A=require('../assets/iqr-alerts.js'),b=A.baseline(Array.from({length:20},(_,i)=>i+1));
 assert.equal(b.q1,5.75);assert.equal(b.q3,15.25);assert.equal(b.iqr,9.5);
 assert.equal(A.level(b.yellow,b),'normal');assert.equal(A.level(b.red,b),'yellow');assert.equal(A.level(b.red+1,b),'red');
 assert.equal(A.baseline([1,2]).enabled,false);assert.equal(A.baseline(Array(20).fill(1)).enabled,false);
 assert.equal(A.familyMap().get('D3').code,'G04');assert.equal(A.familyMap().get('D13').enabled,false);assert.equal(A.machineId('D4(原 L16 改)'),'D4');
});
test('production KPI and IQR consume projected waiting and keep raw reports separate',()=>{
 const files=pages.productionRelease(),source=files.get('assets/simple-mes.js').toString();
 assert.doesNotMatch(functionText(source,'renderSummary'),/calendarOriginal/);
 assert.match(functionText(source,'renderSummary'),/MESEffectiveWait.summary/);
 assert.match(functionText(source,'renderAll'),/effectiveIqrContext\(view.filteredWorkOrders\)/);
 for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html'])assert.match(files.get(entry).toString(),/iqr-panel\.js/);
 const A=require('../assets/iqr-alerts.js'),orders=[{workOrderNo:'A',stations:[],effectiveWaitingRows:[{id:'one',fromId:'L3',toId:'D3',calendarMs:999999,effectiveMs:100,valid:true,reliable:true}]}];
 assert.equal(A.analyze(orders).waiting[0].value,100);
});

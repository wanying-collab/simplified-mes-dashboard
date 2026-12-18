const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {functionText}=require('./production-classification.cjs');
const REVISION='fixed-machine-report-primary-wait-v2';
function promote(ROOT,previous){
 const files=new Map(previous);let source=files.get('assets/simple-mes.js').toString();
 const one=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Effective wait anchor: '+a);return s.replace(a,()=>b);};
 const get=(s,n)=>functionText(s.replace('async function '+n+'(','function '+n+'('),n).replace(s.includes('async function '+n+'(')?'function '+n+'(':'__unused__','async function '+n+'(');
 const edit=(n,f)=>{const a=get(source,n),b=f(a);if(a===b)throw Error('No change: '+n);source=one(source,a,b);};
 source=one(source,'  function renderAll() {',`  function projectEffectiveOrders(orders) { return window.MESEffectiveWait.project(orders,getWaitPureAnalysis()); }
  function averageEffectiveValues(values) { return window.MESEffectiveWait.mean(values); }
  function sumEffectiveTransition(order,transition) { const rows=(order.stationTransitions||[]).filter(t=>t.fromMachineKey===transition.fromMachineKey&&t.toMachineKey===transition.toMachineKey); return rows.length?window.MESEffectiveWait.total(rows.map(t=>t.waitingMs)):null; }
  function formatEffectiveValue(value) { return window.MESEffectiveWait.finite(value) ? formatDuration(value) : "無效資料／資料不完整"; }
  function renderAll() {`);
 edit('getScopedData',s=>s.replace('const workOrders = buildWorkOrders(filteredRecords);','const workOrders = projectEffectiveOrders(buildWorkOrders(filteredRecords));').replace('const analysisWorkOrders = buildWorkOrders(analysisRecords);','const analysisWorkOrders = projectEffectiveOrders(buildWorkOrders(analysisRecords));'));
 edit('getWaitPureAnalysis',s=>s.replace('pure,calendar.settings,calendar.error)','pure,calendar.settings,calendar.error,state.rawRows.map(mapRowToRecord))'));
 edit('renderSummary',s=>s.replace('view.filteredWorkOrders.reduce((sum, item) => sum + item.totalWaitingMs, 0)','window.MESEffectiveWait.summary(view.filteredWorkOrders).totalWaitingMs').replace('buildSummaryCard("總等待時間", formatDuration(totalWaitingMs)','buildSummaryCard("扣除後等待工時", formatEffectiveValue(totalWaitingMs)'));
 edit('buildStandards',s=>s.replace('average(waiting)','averageEffectiveValues(waiting)').replaceAll('average(lead)','averageEffectiveValues(lead)').replace('canSchedule: orders.length > 0','canSchedule: lead.some(window.MESEffectiveWait.finite)'));
 edit('buildScheduleRows',s=>s.replace('const remainingMs = estimatedProcessingMs != null','const remainingMs = order.totalWaitingMs != null && estimatedWaitingMs != null && estimatedProcessingMs != null'));
 for(const name of ['buildProductSpecComparisons','buildProductSpecFlowAnalysis'])edit(name,s=>{
   s=s.replace(/average\((\w+\.map\(\(\w+\) => \w+\.(?:totalWaitingMs|leadTimeMs|flowLeadTimeMs)\))\)/g,'averageEffectiveValues($1)');
   s=s.replace('average(eligibleOrders.map((order) => normalizeDuration(order.totalProcessingMs) + normalizeDuration(order.totalWaitingMs)))','averageEffectiveValues(eligibleOrders.map((order) => order.leadTimeMs))');
   s=s.replace('normalizeDuration(order.totalProcessingMs) + normalizeDuration(order.totalWaitingMs)','order.leadTimeMs');
   s=s.replace('normalizeDuration(transitionCellMap.get(transitionKey)) + normalizeDuration(transition.waitingMs)','transition.waitingMs == null || (transitionCellMap.has(transitionKey) && transitionCellMap.get(transitionKey) == null) ? null : (transitionCellMap.get(transitionKey) || 0) + transition.waitingMs');
   s=s.replace(/normalizeDuration\(order\.transitionCellMap\.get\(transition\.transitionKey\) \|\| 0\)/g,'order.transitionCellMap.get(transition.transitionKey)');
   s=s.replace(/return \(order\.stationTransitions \|\| \[\]\)\.reduce\(\(sum, item\) => \{[\s\S]*?\}, 0\);/,'return sumEffectiveTransition(order,transition);');
   s=s.replace(/(\.map\(\(order\) => order\.transitionCellMap\.get\(transition\.transitionKey\)\)\s*)\.filter\(\(value\) => value > 0\)/g,'$1.filter(window.MESEffectiveWait.finite)');
   s=s.replace(/(return sumEffectiveTransition\(order,transition\);\s*\}\)\s*)\.filter\(\(value\) => value > 0\)/,'$1.filter(window.MESEffectiveWait.finite)');
   s=s.replace(/(avgWaitingMs|avgLeadTimeMs|averageTotalWaitingMs|averageLeadTimeMs): ([^\n]+) : 0,/g,'$1: $2 : null,');
   return s;
 });
 edit('buildProductFlowRouteTableModel',s=>s.replace('formatDuration(order.transitionCellMap.get(column.transitionKey) || 0)','formatEffectiveValue(order.transitionCellMap.has(column.transitionKey) ? order.transitionCellMap.get(column.transitionKey) : 0)').replace('formatDuration(waitingAverageMap.get(column.transitionKey) || 0)','waitingAverageMap.has(column.transitionKey) ? formatEffectiveValue(waitingAverageMap.get(column.transitionKey)) : "—"'));
 edit('getProductFlowColumnHeader',s=>s.replace('`等待(${column.label})`','`扣除後等待(${column.label})`'));
 edit('calculateStationWaitingDetails',s=>s.replace('waitingMs: normalizeDuration(transition.waitingMs),','waitingMs: transition.waitingMs, waitingValid:transition.waitingValid, waitingInvalidReason:transition.waitingInvalidReason,').replace('item.machineLabel !== item.nextMachineLabel && item.waitingMs > 0','item.machineLabel !== item.nextMachineLabel').replace('b.waitingMs - a.waitingMs','(b.waitingMs ?? -1) - (a.waitingMs ?? -1)'));
 edit('buildWaitingAnalytics',s=>s.replace('stationDetails.forEach((detail) => {','stationDetails.filter(detail=>detail.waitingMs!=null).forEach((detail) => {'));
 edit('buildMachineMetrics',s=>s.replace('          ...item,','          ...item,\n          waitingMs:window.MESEffectiveWait.machine(workOrders,item.machineKey,true).totalMs,\n          waitingStats:window.MESEffectiveWait.machine(workOrders,item.machineKey,true),'));
 edit('buildMachineUsageAnalysis',s=>s.replace('        ...item,\n        averageProcessingMs:','        ...item,\n        totalWaitingMs:window.MESEffectiveWait.machine(workOrders,item.machineId).totalMs,\n        waitingStats:window.MESEffectiveWait.machine(workOrders,item.machineId),\n        averageProcessingMs:')
   .replace('averageWaitingMs: waitingSamples.length ? average(waitingSamples) : 0,','averageWaitingMs:window.MESEffectiveWait.machine(workOrders,item.machineId).averageMs,')
   .replace('          totalSegments: 0,','          totalSegments: 0, validWaitingCount:0, invalidWaitingCount:0,')
   .replace('      target.totalWaitingMs += item.totalWaitingMs;','      if(item.totalWaitingMs!=null)target.totalWaitingMs+=item.totalWaitingMs;\n      target.validWaitingCount+=item.waitingStats.validCount;target.invalidWaitingCount+=item.waitingStats.invalidCount;')
   .replace('categoryRows: Array.from(categoryMap.values()).map((item) => ({\n        ...item,','categoryRows: Array.from(categoryMap.values()).map((item) => ({\n        ...item,\n        totalWaitingMs:item.invalidWaitingCount&&!item.validWaitingCount?null:item.totalWaitingMs,'));
 edit('calculatePartSummary',s=>s.replace('            leadTimes: [],','            leadTimes: [], waitingValues: [],')
   .replace('target.totalWaitingMs += normalizeDuration(order.totalWaitingMs);','target.waitingValues.push(order.totalWaitingMs);')
   .replace('target.leadTimes.push(normalizeDuration(order.leadTimeMs));','target.leadTimes.push(order.leadTimeMs);')
   .replace('totalWaitingMs: item.totalWaitingMs,','totalWaitingMs: item.waitingValues.some(window.MESEffectiveWait.finite)?window.MESEffectiveWait.sum(item.waitingValues):null,')
   .replace('item.occurrenceCount ? Math.round(item.totalWaitingMs / item.occurrenceCount) : 0','averageEffectiveValues(item.waitingValues)')
   .replace('item.leadTimes.length ? average(item.leadTimes) : 0','averageEffectiveValues(item.leadTimes)'));
 edit('renderArchiveSection',s=>s.replace('const archiveData = state.archiveData ||','const archiveData = (state.archiveData ? window.MESEffectiveWait.archive(state.archiveData,getWaitPureAnalysis()) : null) ||'));
 edit('exportYearlyArchiveReport',s=>s.replace('const archiveData = state.archiveData ||','const archiveData = (state.archiveData ? window.MESEffectiveWait.archive(state.archiveData,getWaitPureAnalysis()) : null) ||')
   .replace('formatDuration((summaryRow && summaryRow.totalWaitingMs) || archiveOrders.reduce((sum, item) => sum + normalizeDuration(item.totalWaitingMs), 0))','formatEffectiveValue(window.MESEffectiveWait.summary(archiveOrders).totalWaitingMs)')
   .replace('formatDuration((summaryRow && summaryRow.averageLeadTimeMs) || average(archiveOrders.map((item) => normalizeDuration(item.leadTimeMs))))','formatEffectiveValue(window.MESEffectiveWait.summary(archiveOrders).averageLeadTimeMs)')
   .replace('machine: machine.stationName,','machine: machine.stationName, machineKey:key,')
   .replace('等待工時: formatDuration(item.waitingMs),','等待工時: formatEffectiveValue(window.MESEffectiveWait.machine(archiveOrders,item.machineKey,true).totalMs),'));
 // Waiting-only formatting: null must never become zero. Raw reporting exports are untouched.
 const names=['renderFlowTable','renderStandardTable','renderScheduleTable','renderWaitingAnalytics','renderMachineUsageSection','renderComparisonSection','renderProductFlowAnalysisSection','renderArchiveSection','buildProductFlowRouteTableModel','buildProductFlowExportSheets','buildAnalysisSheets','exportYearlyArchiveReport','exportWorkOrderDetailReport'];
 const fields='totalWaitingMs|waitingMs|waitingHours|avgWaitingMs|averageWaitingMs|averageTotalWaitingMs|accumulatedWaitingMs|estimatedWaitingMs|leadTimeMs|avgLeadTimeMs|averageLeadTimeMs|flowLeadTimeMs|estimatedLeadTimeMs|suggestedScheduleMs|remainingMs';
 for(const name of names){const before=get(source,name);let after=before.replace(new RegExp('formatDuration\\(((?:\\w+\\.)?(?:'+fields+'))\\)','g'),'formatEffectiveValue($1)');
   for(const [a,b]of [['總等待工時','扣除後等待工時'],['總等待時間','扣除後等待工時'],['站間等待時間','扣除後等待工時'],['平均等待時間','平均扣除後等待工時'],['平均等待工時','平均扣除後等待工時'],['原始日曆等待</th>','扣除後等待工時</th>'],['原始 Lead Time</th>','Lead Time</th>'],['<th>等待工時</th>','<th>扣除後等待工時</th>'],['<th>已累積等待工時</th>','<th>扣除後等待工時</th>'],['機台等待工時:','扣除後等待工時:'],['等待工時:','扣除後等待工時:']])after=after.replaceAll(a,b);
   after=after.replaceAll('扣除後扣除後等待工時','扣除後等待工時');
   after=after.replaceAll('扣除後等待工時: formatEffectiveValue(record.waitingHours)','等待工時: formatDuration(record.waitingHours)');
   after=after.replaceAll('<th>機台等待工時</th>','<th>扣除後等待工時</th>').replaceAll('總等待 ${','扣除後等待工時 ${').replaceAll('平均等待 ${','平均扣除後等待工時 ${');
   if(before!==after)source=one(source,before,after);
 }
 // Retain the existing local IQR panel and rules; feed it the shared projection.
 source=one(source,'  function renderAll() {',`  function effectiveIqrContext(orders) {
    return {orders,jump:(number)=>{
      state.searchTerm=number;state.statusFilter='all';state.dateFilter={preset:'all',startDate:'',endDate:''};
      const search=document.getElementById('searchInput');if(search)search.value=number;
      const order=buildWorkOrders(state.validRecords).find(o=>o.workOrderNo===number);
      if(order?.archiveYear){state.selectedArchiveYear=order.archiveYear;state.includeArchiveInAnalysis=true;}
      renderAll();const button=[...document.querySelectorAll('[data-export-work-order]')].find(b=>b.dataset.exportWorkOrder===number);
      const detail=button?.closest('details');if(detail){detail.open=true;detail.scrollIntoView({behavior:'smooth'});}
    }};
  }
  function appendEffectiveIqrSheets(workbook,orders) {
    const a=window.MESIqr.analyze(orders,window.MESIqrPanel?.getGroups?.()||window.MESIqr.defaults);
    appendSheet(workbook,'有效等待IQR',a.waiting.map(r=>({製令單號:r.workOrderNo,品名規格:r.productSpec,站間:r.machine,族群:r.group,
      扣除後等待工時:formatEffectiveValue(r.value),警示:r.level==='red'?'紅底警示':r.level==='yellow'?'黃色預警':r.enabled?r.base.status:'不納入',
      樣本數:r.base.n,Q1:formatEffectiveValue(r.base.q1),Q3:formatEffectiveValue(r.base.q3),IQR:formatEffectiveValue(r.base.iqr),黃色上限:formatEffectiveValue(r.base.yellow),紅色上限:formatEffectiveValue(r.base.red)})));
    appendSheet(workbook,'等待IQR族群',a.waitingGroups.map(g=>({站間族群:g.group,樣本數:g.n,Q1:formatEffectiveValue(g.q1),Q3:formatEffectiveValue(g.q3),IQR:formatEffectiveValue(g.iqr),黃色上限:formatEffectiveValue(g.yellow),紅色上限:formatEffectiveValue(g.red),狀態:g.status})));
  }
  function renderAll() {`);
 edit('renderAll',s=>one(s,'    renderOperatorDetailSection(view);','    renderOperatorDetailSection(view);\n    window.MESIqrPanel.refresh(effectiveIqrContext(view.filteredWorkOrders));'));
 edit('renderShell',s=>one(one(s,'        <section class="panel section-block" id="waiting-analysis">','        <section class="panel section-block" id="machine-iqr-alerts"></section>\n        <section class="panel section-block" id="waiting-analysis">'),'固定版持續更新','<button type="button" id="iqr-bell">統計提醒</button>'));
 for(const name of ['exportAllAnalysisReport','exportRangeReport'])edit(name,s=>one(s,'      appendSheet(workbook, "站間等待分析", sheets.waitingSheet);','      appendSheet(workbook, "站間等待分析", sheets.waitingSheet);\n      appendEffectiveIqrSheets(workbook,scoped.workOrders);'));
 require('./production-flow-medians.cjs')(edit);
 files.set('assets/simple-mes.js',Buffer.from(source));files.set('assets/effective-wait-primary.js',fs.readFileSync(path.join(ROOT,'assets/effective-wait-primary.js')));
 for(const name of ['iqr-alerts.js','iqr-panel.js','iqr-alerts.css'])files.set('assets/'+name,fs.readFileSync(path.join(ROOT,'assets',name)));
 for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
   const prefix=entry.includes('/')?'../':'./';let html=files.get(entry).toString().replace('<script defer src="'+prefix+'assets/wait-pure-panel.js','<script defer src="'+prefix+'assets/effective-wait-primary.js"></script>\n<script defer src="'+prefix+'assets/wait-pure-panel.js');
   html=html.replace('<script defer src="'+prefix+'assets/simple-mes.js','<link rel="stylesheet" href="'+prefix+'assets/iqr-alerts.css">\n<script defer src="'+prefix+'assets/iqr-alerts.js"></script>\n<script defer src="'+prefix+'assets/iqr-panel.js"></script>\n<script defer src="'+prefix+'assets/simple-mes.js');
   for(const [name,bytes]of files)if(name.startsWith('assets/')&&/\.(js|css)$/.test(name))html=html.replace(new RegExp(name.replaceAll('.','\\.')+'(?:\\?[^"\\s]*)?','g'),name+'?v='+crypto.createHash('sha256').update(bytes).digest('hex').slice(0,12));files.set(entry,Buffer.from(html));
 }
 return files;
}
module.exports={promote,REVISION};

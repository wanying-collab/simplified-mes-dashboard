const fs=require('node:fs'),path=require('node:path');
module.exports=function integrate(original,base){
  const files=new Map(original);let source=files.get('assets/simple-mes.js').toString();
  const one=(from,to)=>{if(source.split(from).length!==2)throw Error('Pure trial integration anchor changed: '+from);source=source.replace(from,()=>to);};
  const additions=`
  function getPureProcessingAnalysis(orders) {
    const settings = window.MESPurePanel.settings();
    const signature = JSON.stringify([settings,Array.from(state.productClassificationExclusions || [])]);
    if (!pureProcessingCache || pureProcessingCache.raw !== state.rawRows || pureProcessingCache.signature !== signature) {
      pureProcessingCache = {raw:state.rawRows,signature,result:window.MESPureProcessing.analyze(
        buildWorkOrders(state.validRecords),state.rawRows.map(mapRowToRecord),settings,calculateBreakDeductedWorkHours)};
    }
    return orders ? window.MESPureProcessing.select(pureProcessingCache.result,orders) : pureProcessingCache.result;
  }
  function appendPureProcessingSheets(workbook,orders,view) {
    const sheets=window.MESPureProcessing.sheets(getPureProcessingAnalysis(orders));
    appendSheet(workbook,"純加工工時試算",sheets.details);
    appendSheet(workbook,"單件純加工標準試算",sheets.standards);
    appendSheet(workbook,"批量工時模型試算",sheets.batches);
    appendSheet(workbook,"批量歷史工時對照",sheets.batchHistory);
    const views=window.MESPureViews.sheets(window.MESPureViews.build(getPureProcessingAnalysis(orders)));
    if(view){
      const active=window.MESPureViews.sheets(window.MESPureViews.build(getPureProcessingAnalysis(view.filteredWorkOrders)));
      views.schedule=active.schedule;views.shares=active.shares;
      views.comparison=window.MESPureViews.sheets(window.MESPureViews.build(getPureProcessingAnalysis(view.filteredAnalysisWorkOrders))).comparison;
      views.flow=window.MESPureViews.sheets(window.MESPureViews.build(getPureProcessingAnalysis((view.filteredProductFlowAnalysis||[]).flatMap(g=>g.orders||[])))).flow;
    }
    for(const [name,key] of [["純加工排程參考","schedule"],["原始與純加工占比","shares"],["同品名純加工比較","comparison"],["品名流程純加工明細","flow"]]){
      appendSheet(workbook,name,views[key]);
      workbook.getWorksheet(name)?.getRow(1).eachCell((cell,index)=>{
        if(String(cell.value).includes("(小時)"))workbook.getWorksheet(name).getColumn(index).numFmt="0.000000";
        if(String(cell.value).endsWith("占比"))workbook.getWorksheet(name).getColumn(index).numFmt="0.00%";
      });
    }
    for(const name of ["純加工工時試算","單件純加工標準試算","批量工時模型試算","批量歷史工時對照"]){
      const sheet=workbook.getWorksheet(name);
      sheet?.getRow(1).eachCell((cell,index)=>{if(String(cell.value).includes("(小時)"))sheet.getColumn(index).numFmt="0.000000";});
    }
    if(sheets.orphanEvents.length)appendSheet(workbook,"換模配對問題",sheets.orphanEvents);
  }
  function renderPureProcessing(view) {
    const orders=view.filteredWorkOrders,history=view.filteredAnalysisWorkOrders;
    const scoped=getPureProcessingAnalysis(orders),historical=getPureProcessingAnalysis(history);
    const flowOrders=(view.filteredProductFlowAnalysis||[]).flatMap(g=>g.orders||[]);
    window.MESPurePanel.refresh({result:getPureProcessingAnalysis(),scoped,rerender:renderAll,related:[
      ["flowTable","製令單",scoped],["standardTable","品名規格 Lead Time",historical],
      ["scheduleTable","排程加工參考（不替換正式預估）",scoped],
      ["comparisonSection","相同品名規格比較",historical],
      ["productFlowAnalysisSection","品名規格流程",getPureProcessingAnalysis(flowOrders)],
      ["productOperatorSection","品名規格 × 人員（機台層級對照）",scoped],
      ["machineUsageSection","機台加工統計",scoped]],analysisViews:[
      ["scheduleTable","schedule",scoped,"純加工排程參考（新增）","排程參考為各機台單件純加工標準試算乘以本單數量的合計，不含換模與等待；未取代原排程預估。缺少任一機台可靠參考時不補零。"],
      ["machineUsageSection","shares",scoped,"原始加工與純加工占比比較（新增）","兩種占比使用同一可試算工序集合，包含標示待確認的數字試算；資料缺漏不補零。原正式占比及機台利用率保持不變。"],
      ["comparisonSection","comparison",historical,"相同品名純加工平均比較（新增）","按相同品名、流程及單位分組，僅將全部機台皆符合可靠標準資格的完整工單納入平均；每張工單只算一筆。其餘數字試算保留在詳細對照中。"],
      ["productFlowAnalysisSection","flow",getPureProcessingAnalysis(flowOrders),"各機台純加工流程明細（新增）","每張製令單、每台機台只扣一次；各次 Resume 不重複扣除。此為簡易試算，不覆寫原始加工工時。"]]});
  }
`;
  one('  const root = document.getElementById("root");','  let pureProcessingCache = null;\n  const root = document.getElementById("root");');
  one('  function renderAll() {',additions+'\n  function renderAll() {');
  one('    renderOperatorDetailSection(view);','    renderOperatorDetailSection(view);\n    renderPureProcessing(view);');
  if(source.includes('    setupSectionNavigation();')){
    one('    setupSectionNavigation();','    // Initialize navigation after the additive trial heading is rendered.');
    one('  renderAll();\n\n  function renderShell()', '  renderAll();\n  setupSectionNavigation();\n\n  function renderShell()');
  }
  const section=source.includes('id="machine-iqr-alerts"')?'machine-iqr-alerts':'waiting-analysis';
  one('        <section class="panel section-block" id="'+section+'">','        <section class="panel section-block" id="pure-processing-analysis"></section>\n        <section class="panel section-block" id="'+section+'">');
  const {functionText}=require(path.join(base.SNAPSHOT,'scripts/production-classification.cjs'));
  for(const [name,orders]of [['exportAllAnalysisReport','scoped.workOrders,getFilteredView(scoped)'],['exportRangeReport','scoped.workOrders,getFilteredView(scoped)'],
    ['exportProductFlowReport','productFlowGroups.flatMap(group=>group.orders),view'],['exportWorkOrderDetailReport','[order]']]){
    const normalized=source.replace(`async function ${name}(`,`function ${name}(`);
    const old=functionText(normalized,name).replace(`function ${name}(`,`async function ${name}(`);
    const anchor='      await saveExcelWorkbook(workbook, fileName);';
    if(!old.includes(anchor))throw Error('Pure export anchor missing: '+name);
    source=source.replace(old,()=>old.replace(anchor,`      appendPureProcessingSheets(workbook,${orders});\n${anchor}`));
  }
  files.set('assets/simple-mes.js',Buffer.from(source));
  for(const name of ['pure-processing.js','pure-processing-panel.js','pure-processing.css','pure-analysis-views.js'])files.set('assets/'+name,fs.readFileSync(path.join(base.ROOT,'assets',name)));
  for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
    const prefix=entry.includes('/')?'../':'./';
    files.set(entry,Buffer.from(files.get(entry).toString().replace(`    <script defer src="${prefix}assets/simple-mes.js`,
      `<link rel="stylesheet" href="${prefix}assets/pure-processing.css">\n<script defer src="${prefix}assets/pure-processing.js"></script>\n<script defer src="${prefix}assets/pure-analysis-views.js"></script>\n<script defer src="${prefix}assets/pure-processing-panel.js"></script>\n    <script defer src="${prefix}assets/simple-mes.js`)));
    let html=files.get(entry).toString();
    for(const name of ['pure-processing.js','pure-processing-panel.js','pure-processing.css','pure-analysis-views.js','simple-mes.js']){
      const version=require('node:crypto').createHash('sha256').update(files.get('assets/'+name)).digest('hex').slice(0,12);
      html=html.replace(new RegExp('assets/'+name.replaceAll('.','\\.')+'(?:\\?[^"\\s]*)?','g'),'assets/'+name+'?v='+version);
    }
    files.set(entry,Buffer.from(html));
  }
  return files;
};

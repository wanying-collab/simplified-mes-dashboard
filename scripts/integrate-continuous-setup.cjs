const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
module.exports=function integrate(original,root){
  const files=new Map(original);let source=files.get('assets/simple-mes.js').toString();
  const one=(a,b)=>{if(source.split(a).length!==2)throw Error('Continuous trial anchor mismatch: '+a);source=source.replace(a,()=>b);};
  one('  const root = document.getElementById("root");','  let continuousSetupCache=null;\n  const root = document.getElementById("root");');
  one('  function getPureProcessingAnalysis(orders) {',`  function getContinuousSetupAnalysis(orders) {
    const pure=getPureProcessingAnalysis(), settings=window.MESContinuousPanel.settings(), signature=JSON.stringify(settings);
    if(!continuousSetupCache||continuousSetupCache.pure!==pure||continuousSetupCache.signature!==signature){
      continuousSetupCache={pure,signature,result:window.MESContinuousSetup.analyze(pure,
        buildWorkOrders(state.validRecords),state.rawRows.map(mapRowToRecord),settings)};
    }
    return orders?window.MESContinuousSetup.select(continuousSetupCache.result,orders):continuousSetupCache.result;
  }
  function appendContinuousSetupSheet(workbook,orders) {
    const name="連續加工免重複換模試算";
    appendSheet(workbook,name,window.MESContinuousSetup.sheets(getContinuousSetupAnalysis(orders)));
    workbook.getWorksheet(name)?.getRow(1).eachCell((cell,index)=>{if(String(cell.value).includes("(小時)"))workbook.getWorksheet(name).getColumn(index).numFmt="0.000000";});
  }
  async function exportContinuousSetupTrial() {
    const workbook=createExcelWorkbook(),view=getFilteredView(getScopedData());
    appendContinuousSetupSheet(workbook,view.filteredWorkOrders);
    await saveExcelWorkbook(workbook,"MES連續加工免重複換模試算.xlsx");
  }
  function getPureProcessingAnalysis(orders) {`);
  one('  function appendPureProcessingSheets(workbook,orders,view) {','  function appendPureProcessingSheets(workbook,orders,view) {\n    appendContinuousSetupSheet(workbook,orders);');
  one('    renderPureProcessing(view);',`    renderPureProcessing(view);
    window.MESContinuousPanel.refresh({result:getContinuousSetupAnalysis(),scoped:getContinuousSetupAnalysis(view.filteredWorkOrders),rerender:renderAll,exportExcel:exportContinuousSetupTrial});`);
  files.set('assets/simple-mes.js',Buffer.from(source));
  for(const name of ['continuous-setup.js','continuous-setup-panel.js','continuous-setup.css'])files.set('assets/'+name,fs.readFileSync(path.join(root,'assets',name)));
  for(const entry of ['portal-x7k9m4q2/index.html','portal-X7K9M4Q2.html']){
    const prefix=entry.includes('/')?'../':'./';let html=files.get(entry).toString();
    const anchor=`<script defer src="${prefix}assets/simple-mes.js`;
    if(html.split(anchor).length!==2)throw Error('HTML integration anchor changed');
    html=html.replace(anchor,`<link rel="stylesheet" href="${prefix}assets/continuous-setup.css"><script defer src="${prefix}assets/continuous-setup.js"></script><script defer src="${prefix}assets/continuous-setup-panel.js"></script>\n${anchor}`);
    for(const name of ['simple-mes.js','continuous-setup.js','continuous-setup-panel.js','continuous-setup.css']){
      const hash=crypto.createHash('sha256').update(files.get('assets/'+name)).digest('hex').slice(0,12);
      html=html.replace(new RegExp('assets/'+name.replaceAll('.','\\.')+'(?:\\?[^"\\s]*)?','g'),'assets/'+name+'?v='+hash);
    }
    files.set(entry,Buffer.from(html));
  }
  return files;
};

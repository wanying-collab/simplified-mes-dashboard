(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MESPureViews=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const numeric=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const usable=r=>r.valid&&numeric(r.originalMs)&&numeric(r.deductionMs)&&numeric(r.netMs);
  const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
  function groups(rows,key){const map=new Map();for(const r of rows){const k=key(r);if(!map.has(k))map.set(k,[]);map.get(k).push(r);}return [...map.values()];}
  const status=rows=>rows.some(r=>!usable(r))?'資料不完整':rows.some(r=>!r.sampleEligible)?'待確認（僅試算）':'純加工試算，非實測標準';
  function orders(rows){
    return groups(rows,r=>r.workOrderNo).map(items=>{
      const complete=items.every(usable),sampleEligible=complete&&items.every(r=>r.sampleEligible);
      const referenceComplete=complete&&items.every(r=>numeric(r.standardMs)&&numeric(r.quantity)&&r.quantity>0&&r.sampleCount>0);
      return {workOrderNo:items[0].workOrderNo,productSpec:items[0].productSpec,route:items[0].route,unit:items[0].unit,
        originalMs:items.every(r=>numeric(r.originalMs))?sum(items,'originalMs'):null,
        deductionMs:complete?sum(items,'deductionMs'):null,netMs:complete?sum(items,'netMs'):null,
        estimatedDeductionMs:complete?sum(items.filter(r=>r.source!=='actual'),'deductionMs'):null,
        actualDeductionMs:complete?sum(items.filter(r=>r.source==='actual'),'deductionMs'):null,
        referenceMs:referenceComplete?items.reduce((s,r)=>s+r.standardMs*r.quantity,0):null,
        referenceSamples:referenceComplete?Math.min(...items.map(r=>r.sampleCount)):0,
        referenceStatus:!referenceComplete?'無完整標準參考':items.some(r=>r.sampleCount===1)?'低頻參考':items.some(r=>r.sampleCount<5)?'初步標準':'樣本較充足',
        valid:complete,sampleEligible,machineCount:items.length,invalidCount:items.filter(r=>!usable(r)).length,
        status:status(items),reason:[...new Set(items.flatMap(r=>[r.reason,r.warning,r.sampleReason]).filter(Boolean))].join('；')};
    });
  }
  function build(result){
    const rows=[...new Map(result.rows.map(r=>[r.key,r])).values()],orderRows=orders(rows);
    const comparable=rows.filter(usable),originalTotal=sum(comparable,'originalMs'),netTotal=sum(comparable,'netMs');
    const machines=groups(rows,r=>r.machineId).map(items=>{
      const valid=items.filter(usable),n=valid.length;
      return {machineId:items[0].machineId,machineName:items[0].machineName,sampleCount:n,excludedCount:items.length-n,
        pendingCount:valid.filter(r=>!r.sampleEligible).length,originalMs:n?sum(valid,'originalMs'):null,
        deductionMs:n?sum(valid,'deductionMs'):null,netMs:n?sum(valid,'netMs'):null,
        originalShare:n&&originalTotal>0?sum(valid,'originalMs')/originalTotal:null,netShare:n&&netTotal>0?sum(valid,'netMs')/netTotal:null};
    });
    // Each comparable work order contributes once. Partial orders never enter an average as zero.
    const products=groups(orderRows,r=>JSON.stringify([r.productSpec,r.route,r.unit])).map(items=>{
      const valid=items.filter(r=>r.sampleEligible),n=valid.length;
      return {productSpec:items[0].productSpec,route:items[0].route,unit:items[0].unit,orderCount:items.length,sampleCount:n,
        excludedCount:items.length-n,averageOriginalMs:n?sum(valid,'originalMs')/n:null,
        averageDeductionMs:n?sum(valid,'deductionMs')/n:null,averageEstimatedDeductionMs:n?sum(valid,'estimatedDeductionMs')/n:null,
        averageActualDeductionMs:n?sum(valid,'actualDeductionMs')/n:null,averageNetMs:n?sum(valid,'netMs')/n:null};
    });
    return {orders:orderRows,machines,products,flow:rows,originalTotal,netTotal};
  }
  function sheets(view){
    const h=n=>n==null?null:n/3600000;
    return {
      schedule:view.orders.map(r=>({'製令單號':r.workOrderNo,'品名規格':r.productSpec,'可比較流程':r.route,'原始加工工時(小時)':h(r.originalMs),
        '純加工工時(小時)':h(r.netMs),'換模推估扣除時間(小時)':h(r.estimatedDeductionMs),'實際重疊扣除時間(小時)':h(r.actualDeductionMs),
        '排程參考工時(小時)':h(r.referenceMs),'最少機台參考樣本數':r.referenceSamples,'參考分級':r.referenceStatus,'資料狀態':r.status,'原因':r.reason,
        '排程參考基礎':'各機台單件純加工標準試算 × 本單數量合計，不含換模及等待，不替換原預估'})),
      shares:view.machines.map(r=>({'設備編號':r.machineId,'設備名稱':r.machineName,'可試算工序數':r.sampleCount,'未納入工序數':r.excludedCount,'待確認工序數':r.pendingCount,
        '可比較原始加工工時(小時)':h(r.originalMs),'採計換模扣除時間(小時)':h(r.deductionMs),'純加工工時(小時)':h(r.netMs),
        '原始加工占比':r.originalShare,'純加工占比':r.netShare,'比較基礎':'同一可試算集合，含待確認試算；非完整正式機台占比'})),
      comparison:view.products.map(r=>({'品名規格':r.productSpec,'可比較流程':r.route,'計量單位':r.unit,'製令單筆數':r.orderCount,'納入平均有效樣本數':r.sampleCount,'未納入筆數':r.excludedCount,
        '平均原始加工工時(小時)':h(r.averageOriginalMs),'平均換模推估扣除時間(小時)':h(r.averageEstimatedDeductionMs),'平均實際重疊扣除時間(小時)':h(r.averageActualDeductionMs),
        '平均全部扣除時間(小時)':h(r.averageDeductionMs),'平均純加工試算時間(小時)':h(r.averageNetMs),'平均基礎':'全部機台均符合純加工標準資格的完整工單，按品名、流程、單位分組'})),
      flow:view.flow.map(r=>({'製令單號':r.workOrderNo,'品名規格':r.productSpec,'可比較流程':r.route,'設備編號':r.machineId,'原始加工工時(小時)':h(r.originalMs),
        '換模推估扣除時間(小時)':r.source==='actual'?null:h(r.deductionMs),'實際重疊扣除時間(小時)':r.source==='actual'?h(r.deductionMs):null,
        '本次全部扣除時間(小時)':h(r.deductionMs),'純加工試算時間(小時)':h(r.netMs),'試算方式':r.trialMethod,
        '標準樣本資格':r.sampleEligible?'是':'否','資料狀態':status([r]),'原因':r.reason||r.warning||r.sampleReason}))
    };
  }
  return {build,sheets};
});

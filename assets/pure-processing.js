(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MESPureProcessing=api;
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const HOUR=3600000,KEY='mes_pure_processing_settings_v1';
  const defaults={L1:2,L2:2,L11:2.5,'YC-1':3,'YC-2':3,ACME:4,'YH-28L':1,'AWEA BM 1600':2,
    'CHM 4020 NC':3,'R2-1':3,'R2-2':3,M1:1,M2:1,M5:1,HTRM1:1,SM1:1,SM2:1,P1:1,HM1:1,
    'DW-68AC':1,'DW-810':1,'YTURN-20':0,'VYURN-26':0};
  for(let i=3;i<=10;i++)defaults['L'+i]=1;
  for(let i=1;i<=16;i++)defaults['D'+i]=1;
  const legacy={D4:'16',D5:'15',D6:'14',D7:'13',D8:'12',M1:'19',M2:'18'};
  function machineId(value){
    const id=String(value||'').trim().toUpperCase().replace(/（/g,'(').replace(/）/g,')');
    const match=id.match(/^(D[4-8]|M[12])\s*\(\s*原\s*L\s*(\d+)\s*改\s*\)$/);
    if(match&&legacy[match[1]]===match[2])return match[1];
    if(/^CHM\s*4020\s*NC$/.test(id))return 'CHM 4020 NC';
    if(/^AWEA\s+BM\s+1600$/.test(id))return 'AWEA BM 1600';
    return id;
  }
  const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  function config(value){
    if(!value)return {version:1,hours:{...defaults}};
    if(value.version!==1||!value.hours||typeof value.hours!=='object'||Array.isArray(value.hours))throw Error('設定格式或版本不正確');
    const hours=Object.create(null);
    for(const [key,n]of Object.entries(value.hours)){
      const id=machineId(key);
      if(!id||['__PROTO__','CONSTRUCTOR','PROTOTYPE'].includes(id)||!validNumber(n))throw Error('機台或換模小時數無效');
      if(Object.hasOwn(hours,id))throw Error('重複機台設定：'+id);
      hours[id]=n;
    }
    return {version:1,hours};
  }
  function load(storage){try{return {settings:config(JSON.parse(storage.getItem(KEY)||'null')),error:''};}catch(e){return {settings:config(),error:'設定讀取失敗，暫用預設；未覆蓋已保存資料：'+e.message};}}
  function save(storage,value){const checked=config(value);storage.setItem(KEY,JSON.stringify(checked));return checked;}
  function field(row,names){for(const [k,v]of Object.entries(row||{}))if(names.includes(k.replace(/[\s_]/g,'')))return v;return '';}
  function setupAction(row){
    const text=String(field(row,['動作狀態','狀態','actionStatus'])).trim();
    if(/換\s*模\s*(開始|起始)|mou?ld[\s_-]*change\s*begins?/i.test(text))return 'begin';
    if(/換\s*模\s*(結束|完成)|mou?ld[\s_-]*change\s*complete/i.test(text))return 'end';
    return '';
  }
  function union(intervals){
    const result=[];
    for(const [a,b]of intervals.slice().sort((x,y)=>x[0]-y[0])){
      if(!Number.isFinite(a)||!Number.isFinite(b)||b<=a)continue;
      const last=result.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else result.push([a,b]);
    }
    return result;
  }
  function pairSetup(records,workMs){
    const reasons=[],pairs=[],ordered=records.slice().sort((a,b)=>+a.recordedAt-+b.recordedAt);
    let open=null;const seen=new Set();
    for(const record of ordered){
      const action=setupAction(record.originalRow),time=+record.recordedAt;
      if(!record.recordedAt||!Number.isFinite(time)){reasons.push('換模時間無法解析');continue;}
      const key=action+'|'+time;if(seen.has(key)){reasons.push('重複換模事件');continue;}seen.add(key);
      if(action==='begin'){if(open)reasons.push('換模開始缺少結束／重複開始');else open=record;}
      else if(action==='end'){
        if(!open)reasons.push('換模結束缺少開始');
        else if(time<=+open.recordedAt){reasons.push('換模時間順序錯誤');open=null;}
        else {pairs.push({start:+open.recordedAt,end:time,ms:workMs(open.recordedAt,record.recordedAt),
          reported:field(record.originalRow,['本次工時']),startId:open.id,endId:record.id});open=null;}
      }
    }
    if(open)reasons.push('換模開始缺少結束');
    return {pairs,reasons:[...new Set(reasons)],actualMs:reasons.length?null:pairs.reduce((s,p)=>s+p.ms,0)};
  }
  function analyze(orders,records,settings,workMs){
    settings=config(settings);
    if(typeof workMs!=='function')throw Error('缺少既有加工時段扣休息函式');
    const rawMap=new Map(),setupMap=new Map(),orphans=[],missingMachine=new Set();
    for(const r of records){
      const id=machineId(r.machineId),key=JSON.stringify([r.workOrderNo,id]);
      if(!rawMap.has(key))rawMap.set(key,[]);rawMap.get(key).push(r);
      if(!setupAction(r.originalRow))continue;
      if(!r.workOrderNo||!id){orphans.push({recordId:r.id,workOrderNo:r.workOrderNo,machineId:id,reason:'換模紀錄缺少製令單號或機台'});if(r.workOrderNo)missingMachine.add(r.workOrderNo);continue;}
      if(!setupMap.has(key))setupMap.set(key,[]);setupMap.get(key).push(r);
    }
    const rows=[],covered=new Set();
    for(const order of orders){
      const groups=new Map();
      for(const s of order.stations||[]){const id=machineId(s.machineId);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(s);}
      for(const [key]of setupMap){const [no,id]=JSON.parse(key);if(no===order.workOrderNo&&!groups.has(id))groups.set(id,[]);}
      const route=(order.stations||[]).map(s=>machineId(s.machineId)).filter((id,i,all)=>i===0||id!==all[i-1]);
      for(const [id,segments]of groups){
        const key=JSON.stringify([order.workOrderNo,id]);covered.add(key);
        const raw=rawMap.get(key)||[],setup=setupMap.get(key)||[],paired=pairSetup(setup,workMs),reasons=[...paired.reasons];
        const q=Number(order.quantity),quantities=new Set((order.rawRecords||[]).map(r=>r.quantity).filter(v=>v!==''&&v!=null).map(Number));
        const originalMs=segments.reduce((sum,s)=>sum+(validNumber(s.processingMs)?s.processingMs:0),0);
        const intervals=segments.filter(s=>s.endAt).map(s=>[+s.startAt,+s.endAt]);
        if(!segments.length)reasons.push('沒有可配對加工段');
        if(segments.some(s=>s.isOpen||!s.endAt)|| (order.unpairedSegments||[]).some(s=>machineId(s.machineId)===id))reasons.push('加工段未封閉或缺少配對');
        if((order.eventIssues||[]).some(r=>machineId(r.machineId)===id))reasons.push('機台加工事件異常');
        if(raw.some(r=>r.invalidReason&&!setupAction(r.originalRow)))reasons.push('含無效加工原始紀錄');
        if(segments.some(s=>s.missedPauseWarning))reasons.push('疑似漏按暫停，不扣除推估');
        if(segments.some(s=>!s.startAt||!s.endAt||+s.endAt<=+s.startAt||!validNumber(s.processingMs)))reasons.push('加工時間缺漏或無效');
        const sorted=intervals.slice().sort((a,b)=>a[0]-b[0]);
        if(sorted.some((r,i)=>i&&r[0]<sorted[i-1][1]))reasons.push('同機台加工段重疊，無法可靠扣除');
        if(segments.some(s=>s.endAt&&Math.abs(workMs(s.startAt,s.endAt)-s.processingMs)>1))reasons.push('原始工時與加工區間計量不一致');
        if(missingMachine.has(order.workOrderNo))reasons.push('該工單有機台不明的換模事件');
        const processingReasons=reasons.filter(reason=>!paired.reasons.includes(reason));
        const intersections=[];
        for(const p of paired.pairs)for(const [a,b]of intervals){const from=Math.max(a,p.start),to=Math.min(b,p.end);if(to>from)intersections.push([from,to]);}
        const overlapMs=paired.reasons.length?null:union(intersections).reduce((s,[a,b])=>s+workMs(new Date(a),new Date(b)),0);
        const hasFixed=Object.hasOwn(settings.hours,id);
        const completeActual=setup.length>0&&paired.reasons.length===0&&paired.pairs.length>0;
        const source=completeActual?'actual':hasFixed?(settings.hours[id]===0?'exempt':'fixed'):'unset';
        const fixedReferenceMs=hasFixed?settings.hours[id]*HOUR:null;
        if(source==='unset')reasons.push('機台未設定固定換模時間');
        let proposed=0,method='不扣';
        if(source==='actual'){proposed=overlapMs;method='實際換模';}
        else if(source==='fixed'&&originalMs>fixedReferenceMs){
          const half=originalMs<2*fixedReferenceMs;
          proposed=half?fixedReferenceMs/2:fixedReferenceMs;method=half?'扣一半':'扣完整';
        }
        const insufficientFixed=source==='fixed'&&originalMs<=fixedReferenceMs;
        if(insufficientFixed)reasons.push('工時不足換模推估／待確認');
        if(setup.length&&!completeActual)reasons.push('換模紀錄不完整，僅作簡易推估，排除標準樣本');
        if(proposed!=null&&proposed>originalMs)reasons.push('工時不足實際換模重疊扣除');
        // Trial display and sample qualification are separate. Never repair bad processing pairs.
        const valid=processingReasons.length===0&&validNumber(proposed)&&proposed<=originalMs;
        const netMs=valid?originalMs-proposed:null;
        // Preserve the former full-deduction risk flag, but do not block the piecewise trial.
        const shortEstimate=source==='fixed'&&originalMs>fixedReferenceMs&&(originalMs-fixedReferenceMs)<originalMs*.2;
        const warning=shortEstimate?'短工時推估不可靠（依原全額扣除門檻，僅限制標準樣本）':'';
        const quantityValid=Number.isFinite(q)&&q>0&&quantities.size<=1;
        const unitMs=valid&&quantityValid?netMs/q:null;
        const sampleReasons=[...reasons];
        if(shortEstimate)sampleReasons.push(warning);
        if(!quantityValid)sampleReasons.push('生產數量空白、非正數或不一致');
        if(!(order.processingIncludeInAverage??order.includeInAverage))sampleReasons.push('未完成或不符合既有加工有效樣本條件');
        if(!order.productSpec)sampleReasons.push('缺少品名規格');
        const historyReasons=[...processingReasons];
        if(!quantityValid)historyReasons.push('生產數量空白、非正數或不一致');
        if(!(order.processingIncludeInAverage??order.includeInAverage))historyReasons.push('未完成或不符合既有加工有效樣本條件');
        if(!order.productSpec)historyReasons.push('缺少品名規格');
        if(originalMs<=0)historyReasons.push('沒有正值加工工時');
        const routeKey=JSON.stringify(route),groupKey=JSON.stringify([order.productSpec,id,routeKey,order.unit||'']);
        rows.push({key,groupKey,workOrderNo:order.workOrderNo,productSpec:order.productSpec,requiredItem:order.requiredItem,
          machineId:id,machineName:segments[0]?.machineName||raw[0]?.machineName||'',operators:[...new Set(segments.flatMap(s=>[s.operator,s.endOperator]).filter(Boolean))].join('／'),
          route:route.join(' → '),quantity:quantityValid?q:null,unit:order.unit||'',originalMs,
          actualMs:setup.length?paired.actualMs:null,overlapMs:setup.length?overlapMs:null,completeActual,
          fixedMs:source==='fixed'||source==='exempt'?settings.hours[id]*HOUR:null,
          fixedReferenceMs,shortEstimate,insufficientFixed,warning,trialMethod:valid?method:'無法試算',
          confidence:!valid?'無法試算':source==='actual'?'完整換模配對；僅扣重疊':source==='unset'?'未設定，僅保留原始工時':
            insufficientFixed?'工時不足換模推估／待確認':shortEstimate?warning:source==='fixed'?'簡易分段推估，非實際換模時間':'設定免扣，非實測證明',
          historyEligible:historyReasons.length===0,historyReason:[...new Set(historyReasons)].join('；'),
          deductionMs:valid?proposed:null,netMs,unitMs,source,valid,reason:[...new Set(reasons)].join('；'),
          sampleEligible:sampleReasons.length===0&&unitMs!=null,sampleReason:[...new Set(sampleReasons)].join('；'),
          setupEventCount:setup.length,setupPairs:paired.pairs,standardMs:null,sampleCount:0,standardStatus:'無標準工時'});
      }
    }
    for(const [key,events]of setupMap)if(!covered.has(key))for(const r of events)orphans.push({recordId:r.id,workOrderNo:r.workOrderNo,machineId:machineId(r.machineId),reason:'換模事件沒有對應加工工單'});
    const grouped=new Map();
    for(const row of rows){if(!grouped.has(row.groupKey))grouped.set(row.groupKey,[]);grouped.get(row.groupKey).push(row);}
    const standards=[...grouped].map(([key,items])=>{
      const samples=items.filter(r=>r.sampleEligible).map(r=>r.unitMs).sort((a,b)=>a-b),n=samples.length;
      const median=n?(samples[Math.floor((n-1)/2)]+samples[Math.floor(n/2)])/2:null;
      const status=n===0?'無標準工時':n===1?'低頻':n<5?'初步標準':'樣本較充足';
      for(const r of items){r.sampleCount=n;r.standardMs=median;r.standardStatus=status;}
      return {key,productSpec:items[0].productSpec,machineId:items[0].machineId,route:items[0].route,unit:items[0].unit,
        sampleCount:n,excludedCount:items.length-n,standardMs:median,status};
    });
    const valid=rows.filter(r=>r.valid);
    const totals={pairs:rows.length,valid:valid.length,invalid:rows.length-valid.length,
      actual:valid.filter(r=>r.source==='actual').length,fixed:valid.filter(r=>r.source==='fixed').length,exempt:valid.filter(r=>r.source==='exempt').length,
      actualDetected:rows.filter(r=>r.setupEventCount>0).length,orphanEvents:orphans.length,
      unset:valid.filter(r=>r.source==='unset').length,
      comparableOriginalMs:valid.reduce((s,r)=>s+r.originalMs,0),deductionMs:valid.reduce((s,r)=>s+r.deductionMs,0),netMs:valid.reduce((s,r)=>s+r.netMs,0)};
    totals.shortEstimate=rows.filter(r=>r.shortEstimate).length;
    totals.shortEstimateExcluded=rows.filter(r=>r.shortEstimate&&r.valid&&!r.sampleEligible).length;
    return {rows,standards,orphans,totals,settings,batches:batchAnalysis(rows)};
  }
  // Independent exploratory model: original machine hours, never setup-deducted values.
  const batchRules={minSamples:5,minQuantities:3,minQuantityRatio:2,minR2:.7,maxCvRatio:.3};
  function fitBatch(samples){
    const n=samples.length,x=samples.reduce((s,r)=>s+r.quantity,0)/n,y=samples.reduce((s,r)=>s+r.originalMs,0)/n;
    const xx=samples.reduce((s,r)=>s+(r.quantity-x)**2,0);
    if(!xx)return null;
    const slope=samples.reduce((s,r)=>s+(r.quantity-x)*(r.originalMs-y),0)/xx,intercept=y-slope*x;
    const residual=samples.reduce((s,r)=>s+(r.originalMs-intercept-slope*r.quantity)**2,0),yy=samples.reduce((s,r)=>s+(r.originalMs-y)**2,0);
    return {slope,intercept,r2:yy>0?1-residual/yy:null,mean:y};
  }
  function batchAnalysis(rows){
    const grouped=new Map();
    for(const r of rows){
      const item=String(r.requiredItem||'').trim(),key=JSON.stringify([item||null,r.productSpec,r.machineId,r.route,r.unit]);
      if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(r);
    }
    return [...grouped].map(([key,items])=>{
      const samples=items.filter(r=>r.historyEligible),quantities=[...new Set(samples.map(r=>r.quantity))].sort((a,b)=>a-b),reasons=[];
      const hours=samples.map(r=>r.originalMs).sort((a,b)=>a-b),n=samples.length;
      if(n<batchRules.minSamples)reasons.push('有效樣本不足5筆');
      if(quantities.length<batchRules.minQuantities)reasons.push('不同批量不足3種');
      const min=quantities[0]??null,max=quantities.at(-1)??null;
      if(min!=null&&max/min<batchRules.minQuantityRatio)reasons.push('批量範圍不足2倍');
      let fit=null,cvRatio=null;
      if(!reasons.length){
        fit=fitBatch(samples);
        if(!fit||fit.slope<=0||fit.intercept < -1e-8*fit.mean)reasons.push('固定項為負或單件斜率非正，模型不合理');
        if(!fit||fit.r2==null||fit.r2<batchRules.minR2)reasons.push('R²低於0.70，批量關係不足');
        const errors=samples.map((r,i)=>{const f=fitBatch(samples.filter((_,j)=>i!==j));return f?Math.abs(r.originalMs-(f.intercept+f.slope*r.quantity)):null;});
        cvRatio=errors.every(v=>v!=null)&&fit?.mean>0?errors.reduce((s,v)=>s+v,0)/n/fit.mean:null;
        if(cvRatio==null||cvRatio>batchRules.maxCvRatio)reasons.push('留一驗證誤差超過30%或無法驗證');
      }
      const valid=!reasons.length&&!!fit;
      return {key,requiredItem:items[0].requiredItem||'',productSpec:items[0].productSpec,machineId:items[0].machineId,route:items[0].route,unit:items[0].unit,
        sampleCount:n,excludedCount:items.length-n,quantityCount:quantities.length,minQuantity:min,maxQuantity:max,
        historicalMedianMs:n?(hours[Math.floor((n-1)/2)]+hours[Math.floor(n/2)])/2:null,
        valid,reason:reasons.join('；'),fixedBatchMs:valid?Math.max(0,fit.intercept):null,unitProcessingMs:valid?fit.slope:null,
        r2:fit?.r2??null,cvRatio,status:valid?'批量工時試算':'僅歷史參考',
        history:items.map(r=>({workOrderNo:r.workOrderNo,quantity:r.quantity,originalMs:r.originalMs,eligible:r.historyEligible,reason:r.historyReason,
          predictedMs:valid&&r.quantity>=min&&r.quantity<=max?Math.max(0,fit.intercept)+fit.slope*r.quantity:null}))};
    });
  }
  const sourceName=value=>({actual:'實際換模（僅扣重疊）',fixed:'固定換模推估',exempt:'免扣',unset:'未設定'})[value]||value;
  function sheets(result){
    const hours=value=>value==null?null:value/HOUR;
    return {details:result.rows.map(r=>({'製令單號':r.workOrderNo,'品名規格':r.productSpec,'需求料件':r.requiredItem,'設備編號':r.machineId,'設備名稱':r.machineName,
      '操作員':r.operators,'可比較流程':r.route,'生產數量':r.quantity,'計量單位':r.unit,'原始加工工時(小時)':hours(r.originalMs),'實際換模工時(小時)':hours(r.actualMs),
      '實際換模重疊(小時)':hours(r.overlapMs),'固定換模參考時間(小時)':hours(r.fixedReferenceMs),'本次採計扣除(小時)':hours(r.deductionMs),
      '本次推估換模扣除時間(小時)':r.source==='actual'?null:hours(r.deductionMs),'扣除後加工工時(小時)':hours(r.netMs),'試算方式':r.trialMethod,'資料異常狀態':r.reason||r.warning||'無',
      '純加工工時(小時)':hours(r.netMs),'單件純加工工時(小時)':hours(r.unitMs),'單件純加工標準工時試算(小時)':hours(r.standardMs),'有效樣本數':r.sampleCount,
      '扣除來源':sourceName(r.source),'換模可信度':r.confidence,'試算狀態':r.valid?'可試算':'無法試算','原因':r.reason||r.warning,
      '可納入純加工標準樣本':r.sampleEligible?'是':'否','標準工時狀態':r.standardStatus,'標準工時排除原因':r.sampleReason})),
      standards:result.standards.map(r=>({'品名規格':r.productSpec,'設備編號':r.machineId,'可比較流程':r.route,'計量單位':r.unit,'有效樣本數':r.sampleCount,'排除筆數':r.excludedCount,
        '單件純加工標準工時試算(小時)':hours(r.standardMs),'狀態':r.status})),
      batches:(result.batches||[]).map(r=>({'需求料件':r.requiredItem,'品名規格':r.productSpec,'設備編號':r.machineId,'可比較流程':r.route,'計量單位':r.unit,
        '有效歷史樣本數':r.sampleCount,'未納入筆數':r.excludedCount,'不同批量數':r.quantityCount,'最小批量':r.minQuantity,'最大批量':r.maxQuantity,
        '原始批量工時中位數(小時)':hours(r.historicalMedianMs),'每批固定時間試算(小時)':hours(r.fixedBatchMs),'單件加工時間試算(小時)':hours(r.unitProcessingMs),
        'R²':r.r2,'留一驗證相對誤差':r.cvRatio,'結果':r.status,'未建立模型原因':r.reason,'說明':'固定項可能含換模、準備及首件檢查；不是實測換模，僅在歷史批量範圍內參考'})),
      batchHistory:(result.batches||[]).flatMap(g=>g.history.map(r=>({'需求料件':g.requiredItem,'品名規格':g.productSpec,'設備編號':g.machineId,'可比較流程':g.route,
        '製令單號':r.workOrderNo,'生產數量':r.quantity,'原始加工工時(小時)':hours(r.originalMs),'模型預測工時(小時)':hours(r.predictedMs),
        '納入批量分析':r.eligible?'是':'否','排除原因':r.reason,'模型狀態':g.status}))),
      orphanEvents:result.orphans.map(r=>({'原始列編號':r.recordId,'製令單號':r.workOrderNo,'設備編號':r.machineId,'原因':r.reason}))};
  }
  function select(result,orders){
    const ids=new Set(orders.map(o=>o.workOrderNo)),rows=result.rows.filter(r=>ids.has(r.workOrderNo)),keys=new Set(rows.map(r=>r.groupKey));
    return {...result,rows,standards:result.standards.filter(r=>keys.has(r.key)),batches:(result.batches||[]).filter(g=>g.history.some(r=>ids.has(r.workOrderNo))),orphans:result.orphans.filter(r=>ids.has(r.workOrderNo))};
  }
  return {defaults,KEY,machineId,config,load,save,setupAction,pairSetup,analyze,sheets,sourceName,select,batchAnalysis,batchRules};
});

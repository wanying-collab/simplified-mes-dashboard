(function(root,factory){
  if(typeof module==='object'&&module.exports)module.exports=factory(require('./pure-processing.js'),require('./wait-pure-comparison.js'));
  else root.MESContinuousSetup=factory(root.MESPureProcessing,root.MESWaitPure);
})(globalThis,function(P,W){
  'use strict';
  const KEY='mes_continuous_setup_trial_v1',VERSION=1;
  // Trial only: compare unaccounted working time, not elapsed wall-clock time.
  const MAX_AUTO_GAP_MINUTES=30;
  const AUTO_STATUS='自動連續免扣（系統推估）';
  function elapsed(ms){
    const s=Math.round(ms/1000);
    return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':');
  }
  const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const text=v=>String(v??'').trim();
  const key=(no,id)=>JSON.stringify([text(no),P.machineId(id)]);
  function config(value){
    if(value==null)return {version:VERSION,entries:[]};
    if(value.version!==VERSION||!Array.isArray(value.entries))throw Error('連續加工設定格式或版本不正確');
    const seen=new Set();
    const entries=value.entries.map(e=>{
      if(!e||!['same_batch','separate'].includes(e.decision)||typeof e.key!=='string'||typeof e.previousKey!=='string'||typeof e.signature!=='string'||typeof e.note!=='string')throw Error('人工設定欄位不完整');
      for(const k of [e.key,e.previousKey]){let a;try{a=JSON.parse(k);}catch{throw Error('工單機台鍵值錯誤');}if(!Array.isArray(a)||a.length!==2||a.some(v=>typeof v!=='string'||!v.trim())||key(...a)!==k)throw Error('工單機台鍵值錯誤');}
      if(e.key===e.previousKey||JSON.parse(e.key)[1]!==JSON.parse(e.previousKey)[1]||seen.has(e.key))throw Error('重複或跨機台人工設定');
      if(e.note.length>2000||e.signature.length>4000)throw Error('人工設定內容過長');
      seen.add(e.key);return {key:e.key,previousKey:e.previousKey,signature:e.signature,decision:e.decision,note:e.note};
    });
    return {version:VERSION,entries};
  }
  function load(storage){try{return {settings:config(JSON.parse(storage.getItem(KEY)||'null')),error:''};}catch(e){return {settings:config(),error:'設定讀取失敗，原設定未覆寫：'+e.message};}}
  function save(storage,value){const checked=config(value);storage.setItem(KEY,JSON.stringify(checked));return checked;}
  function signature(previous,current){return JSON.stringify([previous.key,previous.requiredItem,previous.productSpec,current.key,current.requiredItem,current.productSpec]);}
  function analyze(pure,orders,records,settings){
    settings=config(settings);
    const orderMap=new Map(orders.map(o=>[o.workOrderNo,o])),byMachine=new Map(),rawByMachine=new Map(),badTime=new Set();
    for(const r of records){
      const id=P.machineId(r.machineId),setup=P.setupAction(r.originalRow),processing=['Start','Resume','Pause'].includes(r.actionStatus);
      if(!id||(!setup&&!processing))continue;
      if(!rawByMachine.has(id))rawByMachine.set(id,[]);
      rawByMachine.get(id).push(r);
      if(!r.recordedAt||!Number.isFinite(+r.recordedAt))badTime.add(id);
    }
    const metas=pure.rows.map(row=>{
      const id=P.machineId(row.machineId),order=orderMap.get(row.workOrderNo);
      const segments=(order?.stations||[]).filter(s=>P.machineId(s.machineId)===id);
      const starts=segments.map(s=>s.startAt?+s.startAt:NaN).filter(Number.isFinite);
      const ends=segments.map(s=>s.endAt?+s.endAt:NaN).filter(Number.isFinite);
      const m={row,segments,start:starts.length?Math.min(...starts):null,end:ends.length?Math.max(...ends):null,conflicts:[]};
      if(!byMachine.has(id))byMachine.set(id,[]);byMachine.get(id).push(m);return m;
    });
    // Whole order-machine envelopes detect returns/interleaving as well as active overlap.
    for(const list of byMachine.values()){
      list.sort((a,b)=>(a.start??Infinity)-(b.start??Infinity)||a.row.key.localeCompare(b.row.key));
      for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++){
        const a=list[i],b=list[j];
        if(a.start==null||b.start==null||a.end==null||b.end==null)continue;
        if(b.start>a.end)break;
        if(a.start<=b.end&&b.start<=a.end){a.conflicts.push(b.row.workOrderNo);b.conflicts.push(a.row.workOrderNo);}
      }
    }
    const manualMap=new Map(settings.entries.map(e=>[e.key,e]));
    const calendar=W.calendar(),events=W.evidence([{rawRecords:records}]);
    const rows=[];
    for(const list of byMachine.values())for(let i=0;i<list.length;i++){
      const m=list[i],r=m.row,prev=list[i-1],p=prev?.row,entry=manualMap.get(r.key),issues=[];
      const sig=p?signature(p,r):'';
      if(!r.valid||m.start==null||m.end==null)issues.push('加工資料不完整，保留原試算：'+(r.reason||'沒有完整加工區間'));
      if(m.conflicts.length)issues.push('加工重疊／交錯返回／同時切換，順序待確認：'+m.conflicts.join('、'));
      if(badTime.has(P.machineId(r.machineId)))issues.push('本機台有時間無法解析的事件，無法確認完整先後順序');
      if(p&&(!p.valid||prev.start==null||prev.end==null))issues.push('前一工單加工配對不完整');
      if(prev?.conflicts.length)issues.push('前一工單加工順序不明');
      if(p&&m.start!=null&&prev.end!=null){
        const barrier=(rawByMachine.get(P.machineId(r.machineId))||[]).filter(e=>{
          const time=+e.recordedAt;
          if(time<prev.start||time>=m.start||e.workOrderNo===r.workOrderNo)return false;
          return e.workOrderNo!==p.workOrderNo||(time>prev.end&&!!P.setupAction(e.originalRow));
        });
        if(barrier.length)issues.push('中間有其他工單加工／換模事件：'+[...new Set(barrier.map(e=>e.workOrderNo||'工單不明'))].join('、'));
      }
      if(r.setupEventCount>0&&!r.completeActual)issues.push('換模紀錄不完整，不自動免扣');
      if(entry&&(entry.previousKey!==p?.key||entry.signature!==sig))issues.push('人工同批設定與目前前序工單或產品不符，須重新確認');
      const same=!!p&&!!text(r.requiredItem)&&!!text(r.productSpec)&&text(r.requiredItem)===text(p.requiredItem)&&text(r.productSpec)===text(p.productSpec);
      const eligible=!!p&&issues.length===0&&r.setupEventCount===0&&r.source==='fixed';
      // A shared mold can override product identity, never a gap requiring review.
      if(eligible&&((same&&!entry)||entry?.decision==='same_batch')){
        const gap=W.calculate(r.machineId,prev.end,m.start,calendar,events);
        if(!finite(gap.effectiveMs)){
          issues.push('無法確認上班空檔：'+gap.reason+'，保留原扣除');
        }else if(gap.effectiveMs>MAX_AUTO_GAP_MINUTES*60000){
          issues.push('報工間隔 '+elapsed(m.start-prev.end)+'，上班空檔 '+elapsed(gap.effectiveMs)+' 超過 '+MAX_AUTO_GAP_MINUTES+' 分鐘，連續加工證據不足，保留原扣除');
        }
      }
      let status='原公式',reason='本機台首筆或不同產品，維持原扣除',revised=r.deductionMs;
      if(r.completeActual){status='實際換模';reason='保留實際重疊扣除，不套用連續加工免扣';}
      if(issues.length){status='待確認';reason=issues.join('；');}
      else if(eligible&&entry?.decision==='separate'){status='人工保留原扣除';reason='已指定分批／重新換模';}
      else if(eligible&&(entry?.decision==='same_batch'||same)){
        revised=0;status=entry?.decision==='same_batch'?'人工同批免扣':AUTO_STATUS;
        reason=entry?.decision==='same_batch'?'人工確認共用模具同批；目前順序檢查通過':'同機台、同料件及品名連續，未見重新換模事件；僅依已匯入紀錄推估';
      }else if(r.source==='unset'){reason='固定換模未設定，維持原試算';}
      else if(r.source==='exempt'){reason='原設定免扣，維持原試算';}
      else if(p&&!same&&!issues.length){reason='料件或品名不相同，不自動免扣';}
      const net=finite(revised)&&r.valid?r.originalMs-revised:null;
      rows.push({key:r.key,workOrderNo:r.workOrderNo,machineId:r.machineId,machineName:r.machineName,requiredItem:r.requiredItem,productSpec:r.productSpec,
        operators:r.operators,quantity:r.quantity,startAt:m.start,endAt:m.end,previousKey:p?.key||'',previousWorkOrder:p?.workOrderNo||'',
        originalMs:r.originalMs,fixedReferenceMs:r.fixedReferenceMs,actualMs:r.actualMs,originalDeductionMs:r.deductionMs,correctedDeductionMs:revised,
        originalNetMs:r.netMs,netMs:net,unitMs:net!=null&&r.quantity>0?net/r.quantity:null,status,reason,signature:sig,canConfirm:eligible&&!issues.length,
        manualDecision:entry?.decision||'',manualPreviousKey:entry?.previousKey||'',note:entry?.note||'',originalSampleEligible:r.sampleEligible,originalSampleReason:r.sampleReason,
        originalMethod:r.trialMethod,conflicts:m.conflicts.slice()});
    }
    rows.sort((a,b)=>a.machineId.localeCompare(b.machineId)||(a.startAt??Infinity)-(b.startAt??Infinity)||a.key.localeCompare(b.key));
    const valid=rows.filter(r=>finite(r.netMs));
    return {rows,totals:{rows:rows.length,automatic:rows.filter(r=>r.status===AUTO_STATUS).length,manual:rows.filter(r=>r.status==='人工同批免扣').length,
      pending:rows.filter(r=>r.status==='待確認').length,changed:rows.filter(r=>finite(r.originalDeductionMs)&&r.correctedDeductionMs<r.originalDeductionMs).length,
      originalDeductionMs:valid.reduce((s,r)=>s+r.originalDeductionMs,0),correctedDeductionMs:valid.reduce((s,r)=>s+r.correctedDeductionMs,0),
      originalNetMs:valid.reduce((s,r)=>s+r.originalNetMs,0),netMs:valid.reduce((s,r)=>s+r.netMs,0)},
      orphanSettings:settings.entries.filter(e=>!rows.some(r=>r.key===e.key))};
  }
  function select(result,orders){const ids=new Set(orders.map(o=>o.workOrderNo));return {...result,rows:result.rows.filter(r=>ids.has(r.workOrderNo))};}
  function sheets(result){
    const h=n=>finite(n)?n/3600000:null,date=n=>n==null?'':new Date(n).toLocaleString('sv-SE',{timeZone:'Asia/Taipei'});
    return result.rows.map(r=>({'製令單號':r.workOrderNo,'設備編號':r.machineId,'需求料件':r.requiredItem,'品名規格':r.productSpec,'使用者':r.operators,
      '生產數量':r.quantity,'前序製令單':r.previousWorkOrder,'加工開始':date(r.startAt),'最後加工結束':date(r.endAt),
      '原始加工工時(小時)':h(r.originalMs),'固定換模參考(小時)':h(r.fixedReferenceMs),'實際換模紀錄(小時)':h(r.actualMs),
      '原換模扣除(小時)':h(r.originalDeductionMs),'修正後換模扣除(小時)':h(r.correctedDeductionMs),'原純加工工時(小時)':h(r.originalNetMs),
      '連續加工純加工試算(小時)':h(r.netMs),'單件純加工試算(小時)':h(r.unitMs),'試算狀態':r.status,'原因':r.reason,
      '人工指定':r.manualDecision==='same_batch'?(r.status==='人工同批免扣'?'同批免扣':'同批指定（未套用）'):r.manualDecision==='separate'?'保留原扣除':'未指定','人工指定前序':r.manualPreviousKey?JSON.parse(r.manualPreviousKey)[0]:'','人工備註':r.note,
      '原標準樣本資格':r.originalSampleEligible?'是（未更動）':'否（未更動）','原樣本原因':r.originalSampleReason,
      '用途':'獨立試算，不回寫正式工時、標準工時或KPI'}));
  }
  return {KEY,MAX_AUTO_GAP_MINUTES,config,load,save,key,signature,analyze,select,sheets};
});

(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./wait-pure-support.js'):root.MESWaitSupport);if(typeof module==='object'&&module.exports)module.exports=api;else root.MESEffectiveWait=api;})(globalThis,function(S){
  'use strict';
  const finite=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const sum=values=>values.filter(finite).reduce((a,b)=>a+b,0);
  const mean=values=>{const v=values.filter(finite);return v.length?Math.round(sum(v)/v.length):null;};
  const total=values=>values.some(n=>!finite(n))?null:sum(values);
  const key=(o,t)=>JSON.stringify([o.workOrderNo,S.machineId(t.fromMachineKey.split('__')[0]),S.machineId(t.toMachineKey.split('__')[0]),+t.fromEndTime,+t.toStartTime]);
  function project(orders,result){
    const waits=new Map(result.waits.map(w=>[w.id,w])),rows=new Map(result.orders.map(r=>[r.workOrderNo,r]));
    return orders.map(o=>{
      if(o.calendarOriginal)return o;
      const r=rows.get(o.workOrderNo),transitions=o.stationTransitions.map(t=>{
        const w=waits.get(key(o,t));return {...t,calendarWaitingMs:t.waitingMs,waitingMs:w?.effectiveMs??null,
          waitingValid:finite(w?.effectiveMs),waitingInvalidReason:w?.reason||(!w?'無法對應可靠站間配對':''),effectiveRow:w};
      });
      const values=transitions.map(t=>t.waitingMs),waiting=total(values),invalid=values.filter(n=>!finite(n)).length;
      const machineRows=source=>source.map(m=>{const outgoing=transitions.filter(t=>t.fromMachineKey===m.machineKey),value=total(outgoing.map(t=>t.waitingMs));return {...m,
        calendarWaitingHours:m.waitingHours,waitingHours:value,validWaitingHours:sum(outgoing.map(t=>t.waitingMs)),invalidWaitingCount:outgoing.filter(t=>!t.waitingValid).length,
        transitions:outgoing,totalHours:finite(value)?m.processingHours+value:null};});
      const pure=finite(r?.netMs)&&r.originalMs===o.totalProcessingMs?r.netMs:null;
      return {...o,calendarOriginal:o,waitingBasis:'fixed-machine-report-v2',stationTransitions:transitions,
        stations:o.stations.map(s=>({...s,calendarWaitingAfterMs:s.waitingAfterMs,waitingAfterMs:total(transitions.filter(t=>t.fromMachineKey===s.machineKey&&+t.fromEndTime===+s.endAt).map(t=>t.waitingMs))})),
        machineWorkSummary:machineRows(o.machineWorkSummary),stationAnalysis:machineRows(o.stationAnalysis),
        totalWaitingMs:waiting,averageWaitingMs:invalid?null:(values.length?mean(values):0),validWaitingSubtotalMs:sum(values),
        waitingDataComplete:!invalid,invalidWaitingCount:invalid,waitingSampleCount:values.length-invalid,
        waitingInvalidReason:[...new Set(transitions.filter(t=>!t.waitingValid).map(t=>t.waitingInvalidReason))].join('；'),
        leadTimeMs:finite(waiting)?o.totalProcessingMs+waiting:null,totalHoursMs:finite(waiting)?o.totalProcessingMs+waiting:null,pureProcessingMs:pure,
        effectiveWaitingRows:transitions.map(t=>t.effectiveRow).filter(Boolean).map(w=>({...w,valid:finite(w.effectiveMs)}))};
    });
  }
  function machine(orders,id,exact=false){
    const values=orders.flatMap(o=>o.stationTransitions.filter(t=>exact?t.fromMachineKey===id:S.machineId(t.fromMachineKey.split('__')[0])===S.machineId(id))).map(t=>t.waitingMs);
    const valid=values.filter(finite);return {totalMs:values.length&&!valid.length?null:sum(valid),averageMs:values.length?mean(valid):0,validCount:valid.length,invalidCount:values.length-valid.length};
  }
  function summary(orders){const transitions=orders.flatMap(o=>o.stationTransitions),values=transitions.map(t=>t.waitingMs),valid=values.filter(finite),leads=orders.map(o=>o.leadTimeMs).filter(finite);
    return {totalWaitingMs:values.length&&!valid.length?null:sum(valid),averageLeadTimeMs:mean(leads),validCount:valid.length,invalidCount:values.length-valid.length,leadCount:leads.length,leadExcluded:orders.length-leads.length};}
  function archive(raw,result){const archivedOrdersByYear={},archiveSummary=[];
    for(const old of raw.archiveSummary){const orders=project(raw.archivedOrdersByYear[old.year]||[],result),stats=summary(orders);archivedOrdersByYear[old.year]=orders;archiveSummary.push({...old,...stats,originalSummary:old});}
    return {...raw,archivedOrdersByYear,archiveSummary};
  }
  return {project,summary,archive,machine,finite,sum,mean,total};
});

(function(root,factory){
  const api=typeof module==='object'&&module.exports?factory(require('./pure-processing.js'),require('./pure-analysis-views.js'),require('./wait-pure-support.js')):factory(root.MESPureProcessing,root.MESPureViews,root.MESWaitSupport);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.MESWaitPure=api;
})(typeof globalThis==='object'?globalThis:this,function(P,V,S){
  'use strict';
  const DAY=86400000,MINUTE=60000,KEY='mes_setup_calendar_v1';
  const BREAKS=[[600,615],[720,780],[900,915]],WORK=[[480,1020]];
  const number=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  const dateKey=t=>new Date(+t+28800000).toISOString().slice(0,10);
  const sum=(rows,key)=>rows.reduce((s,r)=>s+r[key],0);
  function intervals(value){
    if(!Array.isArray(value)||value.some(x=>!Array.isArray(x)||x.length!==2||!x.every(Number.isInteger)||x[0]<0||x[1]>1440||x[0]>=x[1]))throw Error('工作時段資料不正確');
    return P.union?P.union(value):value.slice().sort((a,b)=>a[0]-b[0]);
  }
  function calendar(value={}){
    if(value.kind){if(value.kind!=='mes-setup-calendar'||value.version!==1)throw Error('日曆格式不正確');value=value.calendar;}
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('日曆資料不正確');
    const result={...value,machineOverrides:[],machineDaysOff:[],workIntervals:intervals(value.workIntervals??WORK),breakIntervals:intervals(value.breakIntervals??BREAKS)};
    for(const field of ['machineOverrides','machineDaysOff']){
      if(value[field]!=null&&!Array.isArray(value[field]))throw Error('機台日曆格式不正確');
      const seen=new Set();
      for(const row of value[field]||[]){
        if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||new Date(row.date+'T00:00:00Z').toISOString().slice(0,10)!==row.date||!row.machineId)throw Error('機台日曆日期或編號不正確');
        const key=row.date+'|'+S.machineId(row.machineId);if(seen.has(key))throw Error('機台日曆重複設定');seen.add(key);
        result[field].push({...row,machineId:S.machineId(row.machineId),...(field==='machineOverrides'?{intervals:intervals(row.intervals)}:{})});
      }
    }
    for(const [year,y]of Object.entries(value.officialYears||{}))if(!/^\d{4}$/.test(year)||!y||!Array.isArray(y.holidays)||y.holidays.some(d=>!d.startsWith(year+'-')||!/^\d{4}-\d{2}-\d{2}$/.test(d)))throw Error('年度假日格式不正確');
    return result;
  }
  function load(storage){
    try{return {settings:calendar(JSON.parse(storage.getItem(KEY)||'{}')),error:''};}
    catch(e){return {settings:calendar(),error:'既有日曆無法讀取，未改寫設定：'+e.message};}
  }
  function subtract(work,breaks){
    let parts=work.map(x=>x.slice());
    for(const [a,b]of breaks)parts=parts.flatMap(([s,e])=>b<=s||a>=e?[[s,e]]:[[s,Math.max(s,a)],[Math.min(e,b),e]].filter(([x,y])=>y>x));
    // Merge overlaps before intersecting, so no minute can be counted twice.
    const merged=[];for(const [s,e]of parts.sort((a,b)=>a[0]-b[0])){const last=merged.at(-1);if(last&&s<=last[1])last[1]=Math.max(last[1],e);else merged.push([s,e]);}return merged;
  }
  function evidence(orders){
    const map=new Map();
    for(const o of orders)for(const r of o.rawRecords||[]){
      if(!['Start','Pause','Resume','End'].includes(r.actionStatus)||!r.recordedAt||!Number.isFinite(+r.recordedAt)||!r.machineId)continue;
      const date=dateKey(r.recordedAt),key=S.machineId(r.machineId)+'|'+date;
      if(!map.has(key))map.set(key,[]);map.get(key).push(+r.recordedAt);
    }
    return map;
  }
  function calculate(machine,start,end,settings=calendar(),events=new Map(),calendarError=''){
    const a=+start,b=+end,id=S.machineId(machine),days=[],reasons=new Set();let knownMs=0;
    if(!id||start==null||end==null||!Number.isFinite(a)||!Number.isFinite(b)||b<a)return {effectiveMs:null,knownMs:null,nonWorkingMs:null,status:'無效資料',reason:'機台或時間缺漏／倒置',days};
    if(calendarError)reasons.add(calendarError);
    for(let midnight=+new Date(dateKey(a)+'T00:00:00+08:00');midnight<b;midnight+=DAY){
      const date=dateKey(midnight),weekday=new Date(date+'T00:00:00Z').getUTCDay(),official=S.getSetupOfficialYear(Number(date.slice(0,4)),settings);
      const exact=settings.machineOverrides.find(x=>x.date===date&&x.machineId===id),override=exact||settings.machineOverrides.find(x=>x.date===date&&x.machineId==='*');
      const off=settings.machineDaysOff.some(x=>x.date===date&&(x.machineId===id||x.machineId==='*'))||(settings.holidays||[]).includes(date);
      const scans=(events.get(id+'|'+date)||[]).filter(t=>t>=a&&t<=b),hasOffHours=scans.some(t=>{const m=(t-midnight)/MINUTE;return m<480||m>1020;});
      let work=[],reason='',unknown=false;
      if(override){work=override.intervals;reason='已確認機台指定日期時段';}
      else if(off){reason='已確認休假／停工';}
      else if(!official?.complete){unknown=true;reason=date.slice(0,4)+' 年假日資料未確認';}
      else if(weekday===0||official.holidays.includes(date)){
        reason=weekday===0?'星期日預設休假':'國定假日／補假預設休假';
        if(scans.length){unknown=true;reason+='，有報工但缺少確認加班時段';}
      }else if(weekday===6){unknown=true;reason='星期六機台出勤時段未確認';}
      else{
        work=settings.workIntervals;reason='平日預設班別推估（非出勤證明）';
        if(hasOffHours){unknown=true;reason='等待期間機台有班外報工但缺少確認加班時段';}
      }
      let ms=0;for(const [s,e]of subtract(work,settings.breakIntervals))ms+=Math.max(0,Math.min(b,midnight+e*MINUTE)-Math.max(a,midnight+s*MINUTE));
      knownMs+=ms;if(unknown)reasons.add(date+' '+reason);
      days.push({date,knownMs:ms,status:unknown?'待確認':'可試算',reason});
    }
    const pending=reasons.size>0;
    return {effectiveMs:pending?null:knownMs,knownMs,nonWorkingMs:pending?null:b-a-knownMs,status:pending?'待確認':'可試算',reason:[...reasons].join('；'),days};
  }
  function build(orders,pure,settings=calendar(),calendarError=''){
    const events=evidence(orders),pureOrders=new Map(V.build(pure).orders.map(r=>[r.workOrderNo,r]));
    const waits=S.transitions(orders).map(t=>({...t,...(t.reliable?calculate(t.toId,t.startAt,t.endAt,settings,events,calendarError):{effectiveMs:null,knownMs:null,nonWorkingMs:null,status:'無效資料',reason:t.reason,days:[]})}));
    const rows=orders.map(o=>{
      const p=pureOrders.get(o.workOrderNo),w=waits.filter(t=>t.workOrderNo===o.workOrderNo);
      const missing=Math.abs(sum(w,'calendarMs')-o.totalWaitingMs)>1,pending=w.filter(r=>r.status==='待確認').length,invalid=w.filter(r=>r.status==='無效資料').length;
      const effectiveMs=missing||pending||invalid?null:sum(w,'effectiveMs'),quantity=Number(o.quantity);
      const r={workOrderNo:o.workOrderNo,productSpec:o.productSpec,originalMs:o.totalProcessingMs,calendarMs:o.totalWaitingMs,originalLeadMs:o.leadTimeMs,
        deductionMs:p?.deductionMs??null,netMs:p?.netMs??null,originalUnitMs:quantity>0?o.totalProcessingMs/quantity:null,pureUnitMs:quantity>0&&number(p?.netMs)?p.netMs/quantity:null,
        effectiveMs,knownMs:sum(w.filter(t=>number(t.knownMs)),'knownMs'),pendingCount:pending,invalidCount:invalid,missingTransitions:missing,
        newLeadMs:number(effectiveMs)&&number(p?.netMs)?p.netMs+effectiveMs:null,referenceMs:p?.referenceMs??null,referenceSamples:p?.referenceSamples??0,
        sampleEligible:!!p?.sampleEligible,originalSampleEligible:!!o.includeInAverage,quantity,waits:w,
        status:missing||invalid?'資料不完整':pending?'待確認':!p?.valid?'純加工資料不完整':!p.sampleEligible?'試算可顯示，非可靠標準樣本':'可試算（非實測標準）',
        reason:[p?.reason,...w.map(t=>t.reason),missing?'原始站間等待無法完整對應':''].filter(Boolean).join('；')};
      return r;
    });
    return {orders:rows,waits,pureRows:pure.rows};
  }
  const COLUMNS=[['originalMs','原始加工工時'],['deductionMs','換模扣除工時'],['netMs','純加工工時'],['originalUnitMs','原始單件加工工時'],['pureUnitMs','單件純加工工時'],['calendarMs','原始日曆等待'],['effectiveMs','有效上班等待'],['knownMs','已知班別等待小計（非完整等待）'],['originalLeadMs','原始 Lead Time'],['newLeadMs','新制 Lead Time 試算'],['referenceMs','純加工排程參考'],['referenceSamples','最少機台標準參考樣本數'],['sampleEligible','純加工標準樣本資格'],['status','試算資料狀態'],['reason','待確認／未採用原因']];
  function excel(row){return Object.fromEntries(COLUMNS.map(([key,label])=>[label+(key.endsWith('Ms')?'(小時)':''),key.endsWith('Ms')?(number(row[key])?row[key]/3600000:null):key==='sampleEligible'?(row[key]?'是':'否'):row[key]]));}
  function sheets(result){return {
    orders:result.orders.map(r=>({'製令單號':r.workOrderNo,'品名規格':r.productSpec,...excel(r)})),
    waits:result.waits.map(r=>({'製令單號':r.workOrderNo,'品名規格':r.productSpec,'上一站':r.fromLabel,'下一站':r.toLabel,'開始時間':new Date(+r.startAt+28800000),'結束時間':new Date(+r.endAt+28800000),'原始日曆等待(小時)':r.calendarMs/3600000,'有效上班等待(小時)':number(r.effectiveMs)?r.effectiveMs/3600000:null,'已知工作時段小計(非完整等待)(小時)':number(r.knownMs)?r.knownMs/3600000:null,'資料狀態':r.status,'原因':r.reason}))};}
  return {calendar,load,calculate,build,evidence,sheets,excel,COLUMNS,dateKey,subtract,number};
});

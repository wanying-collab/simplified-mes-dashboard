(function(r,f){const a=f();if(typeof module==='object'&&module.exports)module.exports=a;else r.MESWaitSupport=a;})(globalThis,function(){
  function machineId(value) {
    const id = String(value || '').normalize('NFKC').replace(/\s/g, '').toUpperCase();
    const aliases = { 'D4(原L16改)': 'D4', 'D5(原L15改)': 'D5', 'D6(原L14改)': 'D6', 'D7(原L13改)': 'D7', 'D8(原L12改)': 'D8', 'M1(原L19改)': 'M1', 'M2(原L18改)': 'M2', 'YB-63LL(無)': 'YB-63LL' };
    return aliases[id] || id;
  }

  function paired(station, order) {
    const records = new Map((order.rawRecords || []).map(r => [r.id, r]));
    const from = records.get(station.startRecordId), to = records.get(station.endRecordId);
    return !station.isOpen && +station.endAt > +station.startAt && Number.isFinite(station.processingMs) && station.processingMs >= 0
      && from && to && ['Start', 'Resume'].includes(from.actionStatus) && ['Pause', 'End'].includes(to.actionStatus)
      && from.machineId === to.machineId && from.machineId === station.machineId
      && +from.recordedAt === +station.startAt && +to.recordedAt === +station.endAt;
  }

  function transitions(orders) {
    const result = [], seen = new Set();
    for (const order of orders) {
      const stations = order.stations || [];
      for (const t of order.stationTransitions || []) {
        const a = +t.fromEndTime, b = +t.toStartTime;
        const from = stations.filter(s => s.machineKey === t.fromMachineKey && +s.endAt === a);
        const to = stations.filter(s => s.machineKey === t.toMachineKey && +s.startAt === b);
        const fromId = from[0]?.machineId || t.fromMachineKey.split('__')[0], toId = to[0]?.machineId || t.toMachineKey.split('__')[0];
        const id = JSON.stringify([order.workOrderNo, machineId(fromId), machineId(toId), a, b]);
        if (seen.has(id)) continue;
        seen.add(id);
        let reason = '';
        if (machineId(fromId) === machineId(toId)) reason = '同機台續工，不計站間等待';
        else if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) reason = '時間無效／倒置';
        else if (from.length !== 1 || to.length !== 1 || !paired(from[0], order) || !paired(to[0], order)) reason = '前後站配對不完整／待確認';
        else if (stations.filter(s => s.endAt && +s.endAt === a && paired(s, order)).length > 1) reason = '多台同時結束，無法確認前站';
        else if (stations.some(s => +s.startAt < b && (!s.endAt || +s.endAt > a))) reason = '平行或未封閉加工，無法確認等待';
        else if ((order.eventIssues || []).some(r => +r.recordedAt > a && +r.recordedAt < b)) reason = '等待期間有配對異常／待確認';
        else if ((order.unpairedSegments || []).some(s => {
          const later = (order.rawRecords || []).filter(r => r.machineId === s.machineId && +r.recordedAt > +s.startAt).sort((x, y) => x.recordedAt - y.recordedAt)[0];
          return +s.startAt < b && (!later || +later.recordedAt > a);
        })) reason = '等待期間有未配對加工段／待確認';
        result.push({ id, workOrderNo: order.workOrderNo, productSpec: order.productSpec, fromId, toId,
          fromLabel: t.fromStation, toLabel: t.toStation, startAt: t.fromEndTime, endAt: t.toStartTime,
          calendarMs: t.waitingMs, reliable: !reason, reason });
      }
    }
    return result;
  }

  function getSetupOfficialYear(year, calendar) {
    // Derived from complete 365-row DGPA CSVs, not recurring festival dates.
    // Ordinary Saturdays are handled by attendance, separately from named holidays.
    const published = {
      2025: { path: "202510/b84cb88a-803c-4621-a843-d637b2775615.csv", dates: "0101 0127 0128 0129 0130 0131 0228 0403 0404 0530 0531 0928 0929 1006 1010 1024 1025 1225" },
      2026: { path: "202506/a52331bd-a189-466b-b0f0-cae3062bbf74.csv", dates: "0101 0215 0216 0217 0218 0219 0220 0227 0228 0403 0404 0405 0406 0501 0619 0925 0928 1009 1010 1025 1026 1225" },
      2027: { path: "202607/f538b1ff-ba60-4c63-9477-10db8e6612d1.csv", dates: "0101 0204 0205 0206 0207 0208 0209 0210 0228 0301 0404 0405 0406 0430 0501 0609 0915 0928 1010 1011 1025 1224 1225 1231" },
    };
    const imported = (calendar.officialYears || {})[year];
    if (imported && imported.complete) return imported;
    const data = published[year];
    return data ? { complete: true, rowCount: 365, source: `https://www.dgpa.gov.tw/FileConversion?filename=dgpa/files/${data.path}&nfix=`,
      holidays: data.dates.split(" ").map((value) => `${year}-${value.slice(0, 2)}-${value.slice(2)}`) } : null;
  }

return {machineId,transitions,getSetupOfficialYear};});
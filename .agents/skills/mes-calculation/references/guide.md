# 流程統計
- 回歸時比對個別與全部匯出的兩張流程表逐格一致，確認統計樣本數與離群排除數按欄列出。APS 解析統計列另案驗證。
- scripts/production-flow-medians.cjs 在正式版建置階段接入 scripts/flow-statistics.cjs。buildProductSpecFlowAnalysis 以品名及各路由各取一次統計；畫面及兩張流程表共用。原始列不裁剪。
- isEligibleAverageOrder：已完成、無異常、無疑似漏按暫停。機台取正工時；等待用扣除後值，缺漏不補零。沿用 leadTimeMs 與 calculateWidenedDuration。單件先逐單除以有效正數量。純加工另需 originalSampleEligible、sampleEligible 和正數量，試算可顯示不等於可靠樣本。
- assets/pure-processing.js：每製令單每機台一次。完整實際紀錄按重疊扣；固定 S：T≤S 不扣、S<T<2S 扣半、T≥2S 扣全，S=0 免扣。不可由試算數字反推資格。
- 每欄各自使用 assets/iqr-alerts.js 的 percentile（索引 (n−1)p 線性插值）。n≥5 且 IQR>0 才排除低於 Q1−1.5IQR 或高於 Q3+1.5IQR 的值，保留邊界。取剩餘值中位數，列採用與排除數。獨立警示仍須 n≥20、IQR>0，黃 >Q3+IQR、紅 >Q3+1.5IQR。
- Excel：品名規格流程分析、品名規格流程統計保留標題、明細及五列統計結構。新增工時欄數值為毫秒 / 86400000，格式 [h]:mm:ss；空樣本顯示 —。核對 tests/flow-medians.test.cjs 與實際下載。

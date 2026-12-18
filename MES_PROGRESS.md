# MES 進度｜2026-12-18
先讀 .agents/skills/mes-maintenance 與 mes-calculation 的 SKILL.md，按需查 references/guide.md。變更後同步更新本檔。

- 中位數發行版：以 87cc125 為回復基準，舊版正式檔案已與 Pages manifest 全數核對。新版查本檔所在提交、Actions 及線上 deployment-manifest.json 的 previewRef。
- scripts/production-effective-wait.cjs 接入 production-flow-medians.cjs 與 flow-statistics.cjs；assets/wait-pure-panel.js 不再重加舊平均。品名與流程各欄獨立計算，保留明細與警示。
- 驗證：tests/*.test.cjs 共 174 通過、0 失敗、0 跳過，含 tests/flow-medians.test.cjs。Edge 匯入 5,749 筆並包含歷史，532 品名、636 流程。品名層總工時共排除 2 個離群值。個別與全部的兩張流程表逐值相符，與正式版相比工單明細、其他 22 張表內容一致。
- APS 後續待辦（不阻擋 MES）：實測新版 Excel 匯入，檢查是否依舊平均列文字或固定欄位解析統計列。本次未修改 APS。

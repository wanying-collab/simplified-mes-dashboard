# 版本與驗收
- 發布前先確認上版 Pages manifest 與備份全數相符；若更新 verifyLiveProduction，保留整版一致性及拒絕混版檢查。
- 先查 git status -sb、git worktree list、HEAD 和 origin/main。不要清理或帶入其他工作區的變更。
- scripts/build-pages-preview.cjs 的 productionRelease() 從 Git 基準套用選定模組；scripts/production-effective-wait.cjs 接入流程統計。根目錄 assets/simple-mes.js 不等於正式產物。Google 同步限 testing/google-sync/。
- Node 執行 node --test tests/*.test.cjs；node scripts/build-pages-preview.cjs 產生 _site，檢查 node --check _site/assets/simple-mes.js。用新目錄預覽，勿手改產物。
- 開啟 portal-x7k9m4q2/index.html 匯入相同 Excel，使用一致的包含歷史設定，核對個別及全部下載的兩張流程表、工作表名稱、製令單明細、原始資料及其他表。
- 僅在明確授權後部署：核對備份與檔案清單，main 由 .github/workflows/deploy.yml 測試、--verify-live、上傳 _site 至 Pages。核對 Actions、線上版本與瀏覽器下載，不能用本機預覽代替。

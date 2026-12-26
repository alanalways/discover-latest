# DiscoverLatest 開發交接

## 新對話從這裡開始

專案為 `alanalways/discover-latest`，開發基準為 GitHub 的 `main`。第一到第四階段程式提交為 `18705f5992049cc2164e750d7e48c701363ed081`，本文件在後續提交。新環境可能從較舊快照啟動。先檢查工作樹，保留所有本機變更。

```bash
git status -sb
git fetch origin main
git log -3 --oneline origin/main
git merge-base --is-ancestor 18705f5992049cc2164e750d7e48c701363ed081 HEAD
```

最後一行回傳 0 表示已包含四階段提交。工作樹乾淨且目前分支落後時，可用 `git merge --ff-only origin/main`。若分支已分歧，先比對差異，不要強制覆寫。安裝與驗證指令見 [DELIVERY.md](DELIVERY.md)。新機器應重新建置前端與啟動服務，不依賴舊的虛擬環境、程序或預覽網址。

## 四階段成果

| 階段 | 已完成 | 驗證入口 |
|---|---|---|
| 1 | AI 額度原子扣除、資料庫異常處理、SPA 靜態檔案邊界檢查 | tests/test_quota_static.py、backend/migrations/004_ai_quota.sql |
| 2 | 同步與串流 API 一致性、斷線關閉分析管線、預算釋放、每日與滾動分鐘限制 | tests/test_analysis_api.py、tests/check_quota_postgres.py、005_analysis_limits.sql |
| 3 | 新版捲動互動、原版切換、頁面及圖表延遲載入、報告與工作區元件拆分、Gemini 路由 | frontend/src/App.tsx、components/、tests/check_analysis_browser.py、tests/test_gemini_routing.py |
| 4 | CI、手動發布、依賴鎖定、Docker 非 root 執行、管理員權限和自選股寫入錯誤修正 | .github/workflows/ci.yml、scripts/、tests/test_release.py、tests/test_permissions_watchlist.py |

保留導覽列的新版／原版切換與 localStorage 的 dl_theme。不要刪除舊版。示範站使用 tests.preview_analysis，沒有真實登入、行情或 Gemini。前端建置完成後可用以下指令在 Cloud 開啟展示，另確認 HTTP 預覽已允許 3000。

```bash
python -m uvicorn tests.preview_analysis:app --host 0.0.0.0 --port 3000 --lifespan off
```

## 優先接手 Gemini 連線

**尚未完成帶金鑰的模型清單查詢或生成測試。** 使用者已在 Codex Cloud 的 HTTP 機密資料介面設定過金鑰與網域。上次檢查時，這個對話的草稿有 GEMINI_API_KEY 宣告，has_saved_binding 為 false，執行環境有 0 筆機密且未收到占位值。先前無金鑰請求收到 403，無法據此判斷金鑰是否有效。請勿重複要求使用者設定、截圖或貼出金鑰。

1. 核對新環境與草稿、已發布版本、執行環境的綁定狀態。只檢查變數是否存在。HTTP 機密資料通常透過代理替換占位值，只允許送往 generativelanguage.googleapis.com 的 HTTPS 443。不要印出值、請求標頭或完整錯誤內容。若仍未綁定，記錄狀態差異，循平台的環境編輯或支援流程處理，勿重複建立同名項目。
2. 依 [OpenAI 官方文件](https://learn.chatgpt.com/docs/environments/cloud-environments#reuse-and-update-saved-state)，更新既有環境可從設定 → Codex Cloud → 環境 → ⋯ → 編輯進入重新發布流程。新任務採用新版本，舊任務保有自己的狀態。若桌面版提供[套用至目前對話](https://learn.chatgpt.com/docs/environments/cloud-environments#reuse-settings-from-a-running-task)，可用它更新當前任務。Git 推送不會發布雲端環境。
3. 有綁定後，用 x-goog-api-key 標頭對 https://generativelanguage.googleapis.com/v1beta/models 做 GET，核對分頁及 generateContent 支援。與 [Google 定價](https://ai.google.dev/gemini-api/docs/pricing)及[專案配額](https://aistudio.google.com/rate-limit)交叉確認。只針對符合免費要求的模型做短文字測試，提示可用「只回覆 OK」，不傳送專案或帳戶資料，不啟用搜尋等額外工具。若無法確認免費資格，先停在清單檢查。
4. 分開回報模型可見性、實際生成結果、免費層資格與配額。backend/config.py 目前配置 gemini-4-hydrogen、備援 gemini-3.8-flash、搜尋 gemini-2.5-flash-lite。這些是程式預設值，尚未經此專案金鑰驗證。tests/test_gemini_routing.py 使用替身。完整分析另依賴 NVIDIA 和資料庫，請分開測試。

## 後續計畫及驗收

1. **第五階段，資料一致性。** 優先修復 save_user_portfolio 先刪後寫造成的持股遺失，改用交易，驗證寫入失敗時原資料完整。review_upgrade 的訂閱與審核狀態應一起提交，通知只在成功後發一次。補上離線、重複審核和並發案例。
2. **第六階段，並發與成本。** 自選股採原子更新，測試跨分頁同時新增仍保留全部合法項目。統一訪客、排程、多程序和取消串流的模型預算，核對實際外部請求數。逐步移除 URL 中的登入權杖。
3. **第七階段，統計與效能。** 統一 accuracy 失敗狀態、回測跨市場和分頁統計，首頁各區塊獨立載入。以延遲來源及多市場資料驗收。詳細位置見 [第四階段 Code Review](CODE_REVIEW_PHASE4.md)。

## 發布前確認

先看 GitHub Actions 的 verify 與 container。第四階段本機驗證包含 36 項 pytest、暫存 PostgreSQL 80 次額度請求（依上限接受 7 次）、Chromium、前端建置與 Docker 離線測試。未對正式 Supabase 執行遷移，未發布正式 Space。先在測試庫依序核對 001 至 005，尤其是 service_role 的 RPC 權限。推送 main 只觸發 CI，手動發布到 Hugging Face 的條件與復原方式見 [發布文件](DELIVERY.md#發布與復原)。

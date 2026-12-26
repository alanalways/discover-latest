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

## 前四階段成果

| 階段 | 已完成 | 驗證入口 |
|---|---|---|
| 1 | AI 額度原子扣除、資料庫異常處理、SPA 靜態檔案邊界檢查 | tests/test_quota_static.py、backend/migrations/004_ai_quota.sql |
| 2 | 同步與串流 API 一致性、斷線關閉分析管線、預算釋放、每日與滾動分鐘限制 | tests/test_analysis_api.py、tests/check_quota_postgres.py、005_analysis_limits.sql |
| 3 | 新版捲動互動、原版切換、頁面及圖表延遲載入、報告與工作區元件拆分、Gemini 路由 | frontend/src/App.tsx、components/、tests/check_analysis_browser.py、tests/test_gemini_routing.py |
| 4 | CI、手動發布、依賴鎖定、Docker 非 root 執行、管理員權限和自選股寫入錯誤修正 | .github/workflows/ci.yml、scripts/、tests/test_release.py、tests/test_permissions_watchlist.py |

保留導覽列的新版／原版切換與 localStorage 的 dl_theme。不要刪除舊版。

### Cloud 個股行情與 Gemini 測試

使用私人 HTTP 預覽 3000，建置前端後從專案根目錄啟動單一程序。勿將此測試模式部署到公開站。後端讀取 GEMINI_API_KEY，無需寫入前端。停用排程以免背景分析消耗額度。

```bash
PREVIEW_GEMINI=1 .venv/bin/python -m uvicorn backend.main:app --host 0.0.0.0 --port 3000 --lifespan off --no-access-log
```

開啟 /analysis/2330?market=TW，核對 Yahoo Finance 交易日和報價，再手動點選「用 Gemini 解讀」。報價可能延遲。每程序 24 小時最多 10 次生成請求，含 502、503、504 的一次重試，重啟後重算。此模式只替換分析頁，不提供 NVIDIA 多代理報告。Supabase 尚未連線時不會補入虛構紀錄。tests.preview_analysis 僅供自動化測試，切勿用於行情預覽。

## Gemini 已驗證

從 GitHub main 的 72d2bc8 接手。此環境來源與已發布版本一致，HTTP 機密 GEMINI_API_KEY 已就緒，限 generativelanguage.googleapis.com。無需重新建立。用 x-goog-api-key 查 v1beta/models，兩頁均 HTTP 200，共 75 個項目。切換環境後應重新核對，不輸出金鑰或請求標頭。

依 [Google 更新紀錄](https://ai.google.dev/gemini-api/docs/changelog)及[免費層定價](https://ai.google.dev/gemini-api/docs/pricing#gemini-helium)，文字主模型改為 gemini-helium。專案 SDK 的無工具短測收到 OK，共 67 tokens。另有直接請求逾時及串流 503，尚未確認串流穩定性。[專案額度](https://aistudio.google.com/rate-limit)要求登入，未核實計費層及剩餘配額。保留 gemini-3.8-flash 備援與 gemini-2.5-flash-lite 搜尋，兩者未做實際生成。完整分析另需 NVIDIA 與資料庫。

## 第五階段，資料一致性

006_atomic_writes.sql 在單一交易內替換持股或審核升級。審核成功才嘗試通知一次，重複審核回 409。郵件仍採非同步寄送，程序中斷時沒有持久化補寄。方案取自 user_subscriptions，管理員清單保留 users.tier 顯示副本。同程序會清除方案快取，其他程序最長可保留 60 秒。核准沿用無自動計算到期日的模式，expires_at 設為 NULL。

驗證見 tests/test_atomic_writes.py 與 tests/check_quota_postgres.py。正式庫尚未套用 006。先按 [DELIVERY.md](DELIVERY.md) 驗證遷移，再部署後端。

## 後續計畫及驗收

1. **第六階段，並發與成本。** 自選股採原子更新，測試跨分頁同時新增仍保留全部合法項目。統一訪客、排程、多程序和取消串流的模型預算，核對實際外部請求數。逐步移除 URL 中的登入權杖。
2. **第七階段，統計與效能。** 統一 accuracy 失敗狀態、回測跨市場和分頁統計，首頁各區塊獨立載入。以延遲來源及多市場資料驗收。詳細位置見 [第四階段 Code Review](CODE_REVIEW_PHASE4.md)。

## 發布前確認

先看 GitHub Actions 的 verify 與 container。第四階段本機驗證包含 36 項 pytest、暫存 PostgreSQL 80 次額度請求（依上限接受 7 次）、Chromium、前端建置與 Docker 離線測試。未對正式 Supabase 執行遷移，未發布正式 Space。先在測試庫依序核對 001 至 006，尤其是 service_role 的 RPC 權限。推送 main 只觸發 CI，手動發布到 Hugging Face 的條件與復原方式見 [發布文件](DELIVERY.md#發布與復原)。

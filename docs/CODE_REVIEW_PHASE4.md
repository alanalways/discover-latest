# 第四階段 Code Review

審查涵蓋現行 FastAPI 路由、認證、Supabase 儲存與遷移、AI 分析與串流、React 頁面、依賴、Docker 和發布流程。獨立封存的舊版沒有逐檔複查。以下依使用者影響排序。檔案路徑與函式名稱對應本次工作區。

## 本次已修復

* backend/api/routes/auth.py 的 _is_admin_user 改以已驗證信箱白名單或受信任的 app_metadata 判定。方案後備值也排除使用者可修改的 metadata。上線前應檢查 DEFAULT_ADMIN_EMAIL 是否符合實際管理名單。
* backend/api/routes/watchlist.py 在儲存失敗時回報錯誤，批次寫入也檢查方案數量上限，並將同步儲存操作移出事件迴圈。tests/test_permissions_watchlist.py 包含權限及自選股回歸案例。

## P1 建議在正式開放寫入前處理

1. **持股可能永久遺失**。backend/data/storage/supabase_client.py 的 save_user_portfolio 先刪除舊持股，再轉換並新增資料。轉換或新增失敗時舊資料已消失，清空時也未檢查 DELETE 結果。先驗證全部代號、重複項與數值，再由單一 PostgreSQL 交易完成替換。測試新增中途失敗時原持股完整保留，以及清空失敗時 API 不回成功。
2. **升級通知與實際權益不一致**。backend/api/routes/admin.py 的 review_upgrade 未確認方案更新和申請狀態寫入結果就寄信。supabase_client.py 的 update_user_tier 忽略部分失敗，還將方案同步到已不採信的 user_metadata。統一以訂閱表為權益來源，用交易限制只有 pending 申請可轉移狀態，核對更新列數，提交成功後才通知。測試資料庫離線、重複審核、兩位管理員同時核准及拒絕，確保只通知一次。

## P2 正確性、成本與可用性

| 位置 | 影響 | 建議與驗收 |
|---|---|---|
| backend/api/routes/watchlist.py | 讀取、修改、覆寫分開進行，兩個分頁可能互相覆蓋 | 用資料庫原子操作或版本條件更新。兩個並發新增都應保留且不可超限 |
| backend/core/budget_guard.py、backend/agents/ceo_agent.py、backend/api/routes/analysis.py | 個人額度已有資料庫保護，供應商預算仍按程序計算。訪客、排程及取消中的外部請求可能低估成本 | 統一在模型呼叫邊界預留與結算，明訂訪客限制。用雙程序、排程及中途斷線測試，核對已送出的請求 |
| backend/api/routes/analysis.py | 舊版查詢參數可攜帶 token，URL 可能留在日誌 | 確認舊客戶端遷移後只接受 Authorization 標頭，驗證日誌不含權杖 |
| backend/api/routes/accuracy.py | 部分資料庫例外仍回 200 或輸出內部訊息，同步查詢也會阻塞其他請求 | 統一錯誤結構與 503，隔離同步查詢。模擬逾時並檢查其他路由延遲 |
| frontend/src/pages/Backtest.tsx | 週統計與市場篩選範圍可能不同，待結算數量受分頁影響 | 後端依同一組篩選產出總計。用跨市場、多頁資料核對切換前後數字 |
| backend/main.py、scripts/deploy_space.py | Space 啟動及健康探測無法證明額度函式已就緒，發布也不移除過期檔案 | 增加無副作用的 schema 版本檢查和發布後驗證。缺少 005 時應標示未就緒，發布前比對遠端清單 |

## P3 前端體驗

frontend/src/pages/MarketHome.tsx 等待 Promise.allSettled 完成後才一起呈現結果。建議各區塊獨立處理載入與失敗。測試刻意延遲一個來源時，其餘區塊仍可操作，範例資料仍有清楚標示。

## 驗證範圍

本機 36 項 pytest 通過。暫存 PostgreSQL 套用 001 至 005，重跑 004、005，兩帳號共 80 次請求按限制接受 7 次，並檢查滾動視窗到期。內嵌版缺少 uuid-ossp，測試用 gen_random_uuid() 替代。Chromium 驗證互動、切頁、串流取消與延遲載入。離線 Docker 驗證正式入口、降級健康狀態、API、SPA 及 JS。發布測試使用替身，沒有連接正式 Supabase、寄信、呼叫 Gemini 或實際發布到 Space。上述待修項目來自程式碼審查，並非每項都已在正式環境重現。

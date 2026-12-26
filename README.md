---
title: DiscoverLatest
emoji: 📊
colorFrom: blue
colorTo: indigo
sdk: docker
pinned: false
app_port: 7860
---

# DiscoverLatest 2.0 — AI 智慧投資分析平台

六大研究部門 × AI 矛盾仲裁 × 首席分析師報告

## 架構

### AI 分析引擎（混合架構）

| 用途 | 提供者 | 模型 | 限制 |
|------|--------|------|------|
| 搜尋新聞、宏觀與情緒資料 | Google Gemini | gemini-2.5-flash-lite | 需要有 Gemini 2.5 使用紀錄的專案 |
| 技術、基本面、籌碼、事件、宏觀與情緒分析 | NVIDIA NIM | kimi-k2.5 | 依專案配額 |
| 矛盾仲裁、首席分析師串流報告與 Gemini 掃描評分 | Google Gemini | gemini-4-hydrogen | 本機限額用盡時改用 gemini-3.8-flash |

在伺服器設定 `GEMINI_API_KEY` 或 `GEMINI_API_KEYS`。請勿使用前端的 VITE 變數儲存金鑰。
每次完整分析規劃兩次文字生成，搜尋快取未命中時另加一次搜尋。免費層的文字生成與 Google 搜尋權限不同。
未取得舊版搜尋資格時，管線會在缺少搜尋資料的情況下繼續，不會把搜尋轉到付費工具。
實際配額和費用取決於專案的計費層級，請參閱 [Google 定價](https://ai.google.dev/gemini-api/docs/pricing) 與 [模型適用條件](https://ai.google.dev/gemini-api/docs/deprecations)。

### 全市場掃描
1. **本地規則過濾**（0 API）：RSI/爆量/漲跌/均線突破/籌碼 → ~500 支縮減至 50-150 支
2. **NVIDIA 快速評分**：每支候選 1 次呼叫取得 score 1-10 → 取 Top 20
3. **Top 20 進入完整分析管線**

### 技術棧
- **後端**：FastAPI + Python 3.11
- **前端**：Vite + React + TypeScript + Tailwind CSS
- **資料庫**：Supabase（PostgreSQL）
- **部署**：HuggingFace Spaces（Docker）

## 開發與維運

- [新對話交接與後續開發計畫](docs/HANDOFF.md)

- [金鑰設定、測試與發布](docs/DELIVERY.md)
- [第四階段 Code Review](docs/CODE_REVIEW_PHASE4.md)

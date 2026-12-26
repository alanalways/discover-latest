"""
backend/main.py
FastAPI 主程式（Sonnet 撰寫）

- lifespan：啟動 heartbeat scheduler，關機時優雅停止
- 掛載所有 /api 路由
- 靜態檔案服務（前端 build）
- CORS 設定
- GET /health
"""

import os
import logging
import warnings
from contextlib import asynccontextmanager
from pathlib import Path

# ── 抑制 yfinance / pandas 棄用警告 ─────────────────────────────────
# 根本原因：pandas 在首次 import 時會呼叫
#   warnings.filterwarnings("always", category=Pandas4Warning)
# 並插入到 filter list 的最前面，蓋過之後設定的 ignore filter。
#
# 解法：先強制觸發 yfinance + pandas 的 import（讓它們先把 filter 加進去），
#       再加入我們的 ignore filter（插入位置 0，蓋過所有 library filter）。
#       此設定只影響 warnings.warn()，不影響 logger.warning()。
try:
    import yfinance   # noqa: F401 — 觸發 pandas warning filter 初始化
    import pandas     # noqa: F401
except ImportError:
    pass

warnings.filterwarnings("ignore")   # 覆蓋所有 library 設定的 filter

from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from backend.data.storage.supabase_client import QuotaUnavailable, quota_db_ready
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, Response

logger = logging.getLogger(__name__)


class FrontendAssetFiles(StaticFiles):
    """為 hash 過的前端資源補上長快取，避免 HTML 和 JS/CSS 混用舊版。"""

    def file_response(self, full_path, stat_result, scope, status_code=200) -> Response:  # type: ignore[override]
        response = super().file_response(full_path, stat_result, scope, status_code)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response


INDEX_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
    "Pragma": "no-cache",
    "Expires": "0",
}

# ─────────────────────────────────────────────────────────
# Lifespan：啟動 / 關機 鉤子
# ─────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    啟動：初始化 heartbeat scheduler
    關機：優雅停止 scheduler
    """
    scheduler = None
    try:
        from backend.core.heartbeat import start_heartbeat
        scheduler = start_heartbeat()
        logger.info("[Main] Heartbeat scheduler 已啟動")
    except Exception as e:
        logger.error(f"[Main] Heartbeat 啟動失敗（非致命）: {e}")

    yield  # 應用程式運行中

    if scheduler:
        try:
            scheduler.shutdown(wait=False)
            logger.info("[Main] Heartbeat scheduler 已停止")
        except Exception as e:
            logger.warning(f"[Main] Scheduler 停止時發生錯誤: {e}")


# ─────────────────────────────────────────────────────────
# FastAPI 應用程式
# ─────────────────────────────────────────────────────────

app = FastAPI(
    title       = "DiscoverLatest 2.0",
    description = "AI 智慧投資分析平台",
    version     = "2.0.0",
    lifespan    = lifespan,
)

# CORS（允許前端 dev server 和 HuggingFace 域名）
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",           # Vite dev server
        "http://localhost:3000",
        "https://*.hf.space",             # HuggingFace Spaces
        "https://huggingface.co",
    ],
    allow_credentials = True,
    allow_methods     = ["*"],
    allow_headers     = ["*"],
)

# ─────────────────────────────────────────────────────────
# API 路由掛載
# ─────────────────────────────────────────────────────────

from backend.api.routes import analysis, scanner, accuracy, watchlist, auth, user, admin, market, beta

live_preview = os.getenv("PREVIEW_GEMINI") == "1"
if live_preview:
    from backend.api.routes import preview_gemini
    app.include_router(preview_gemini.router)

app.include_router(auth.router,      prefix="/api")
app.include_router(analysis.router,  prefix="/api")
app.include_router(scanner.router,   prefix="/api")
app.include_router(accuracy.router,  prefix="/api")
app.include_router(watchlist.router, prefix="/api")
app.include_router(user.router,      prefix="/api")
app.include_router(admin.router,     prefix="/api")
app.include_router(market.router,    prefix="/api")
app.include_router(beta.router,      prefix="/api")


# ─────────────────────────────────────────────────────────
# 健康檢查
# ─────────────────────────────────────────────────────────

@app.exception_handler(QuotaUnavailable)
async def quota_error(request, exc):
    return JSONResponse(status_code=503, content={"detail": "暫時無法確認 AI 額度，請稍後再試"})


@app.get("/ready", tags=["system"])
def readiness():
    if not quota_db_ready():
        raise HTTPException(503, "資料庫無法使用")
    return {"status": "ready"}


@app.get("/health", tags=["system"])
def health_check():
    """存活檢查保留 HTTP 200，依賴異常時標記 degraded。"""
    db_ok = quota_db_ready()

    # FinMind token 狀態
    try:
        from backend.data.sources.finmind import get_token_status
        fm = get_token_status()
    except Exception:
        fm = {"token_count": 0, "total_remaining": 0}

    return {
        "status":  "ok" if db_ok else "degraded",
        "version": "2.0.0",
        "db":      "connected" if db_ok else "unavailable",
        "finmind": fm,
    }


# ─────────────────────────────────────────────────────────
# 靜態檔案服務（前端 build）
# ─────────────────────────────────────────────────────────

_FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"

def mount_frontend(application: FastAPI, dist: Path):
    root = dist.resolve()

    def checked_path(name: str) -> Path:
        if "\x00" in name or "\\" in name or ".." in Path(name).parts or Path(name).is_absolute():
            raise HTTPException(404)
        try:
            path = (root / name).resolve()
            if path.is_relative_to(root):
                return path
        except (OSError, RuntimeError, ValueError):
            pass
        raise HTTPException(404)

    application.mount("/assets", FrontendAssetFiles(directory=str(checked_path("assets"))), name="assets")

    @application.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.split("/", 1)[0] == "api":
            raise HTTPException(404)
        path = checked_path(full_path)
        if not path.is_file():
            path = checked_path("index.html")
        if not path.is_file():
            raise HTTPException(404)
        headers = INDEX_HEADERS if path.name == "index.html" else {"Cache-Control": "public, max-age=3600"}
        if live_preview and path.name == "index.html":
            html = path.read_text().replace("<head>", '<head><meta name="live-gemini" content="true">')
            return Response(html, media_type="text/html", headers=headers)
        return FileResponse(str(path), headers=headers)


if _FRONTEND_DIST.is_dir():
    mount_frontend(app, _FRONTEND_DIST)
else:
    logger.warning("[Main] frontend/dist 不存在，跳過靜態檔案掛載")

"""
backend/api/routes/analysis.py
分析 API — SSE Streaming + 背景任務

v2.2: 加速 Pipeline
- GET  /api/analysis/stream/{symbol}  — SSE streaming 即時分析（30-60 秒）
- POST /api/analysis                  — 同步分析（向後相容）
- GET  /api/analysis/{id}             — 查詢報告
- GET  /api/analysis/latest           — 查詢最新報告列表
"""

from contextlib import aclosing
import re
import json
import logging
import asyncio
from typing import Optional

from fastapi import Request, APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from backend.api.routes.auth import get_current_user, resolve_user_from_token, UserInfo
from backend.core.budget_guard import get_budget_guard
from backend.data.storage.supabase_client import get_client

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/analysis", tags=["analysis"])


# ─────────────────────────────────────────────────────────
# Models
# ─────────────────────────────────────────────────────────

class AnalysisRequest(BaseModel):
    symbol: str
    market: str = "TW"   # TW / TWO / US


class AnalysisResponse(BaseModel):
    report_id:    Optional[str] = None
    status:       str
    message:      Optional[str] = None
    final_report: Optional[str] = None
    rating:       Optional[str] = None
    confidence:   Optional[float] = None


async def _analysis_budget():
    # Request-scoped dependency: FastAPI keeps the reservation during SSE.
    guard = get_budget_guard()
    with guard.reserve(3) as (allowed, reason):
        if not allowed:
            raise HTTPException(429, reason)
        yield guard


async def _prepare(request, symbol, market, user, token=None):
    symbol, market = symbol.strip().upper(), market.strip().upper()
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9.-]{0,19}", symbol) or market not in {"TW", "TWO", "US"}:
        raise HTTPException(422, "請確認股票代號和市場")
    if not user and token:
        user = await asyncio.to_thread(resolve_user_from_token, token.strip())
    if not user and (token or request.headers.get("authorization")):
        raise HTTPException(401, "無法驗證登入狀態，請重新登入")
    if user:
        from backend.core.user_rate_limiter import get_user_rate_limiter
        allowed, reason = await asyncio.to_thread(get_user_rate_limiter().acquire_request, user.user_id)
        if not allowed:
            raise HTTPException(429, reason)
    return symbol, market, user.user_id if user else None


def _pipeline(symbol, market, user_id):
    from backend.agents.pipeline import fast_analysis
    return fast_analysis(symbol, market, user_id=user_id)


async def _events(args, guard):
    """Share the terminal event contract between POST and SSE."""
    async with aclosing(_pipeline(*args)) as pipeline:
        async for event in pipeline:
            if event["type"] == "error":
                raise HTTPException(502, "分析服務暫時無法完成報告")
            if event["type"] == "done":
                meta = event.get("meta") or {}
                from backend.config import GEMINI_GROUNDING_MODEL
                calls = meta.get("gemini_calls", 3)
                if calls > 2 and not meta.get("stage2_grounding_cached"):
                    guard.record_usage(GEMINI_GROUNDING_MODEL, calls=1)
                    calls -= 1
                guard.record_usage(calls=calls)
                if event.get("report_data"):
                    from backend.core.background_tasks import run_all_background_tasks
                    asyncio.create_task(run_all_background_tasks(event["report_data"], meta))
                # Never send internal artifacts or the account ID to the browser.
                yield {key: value for key, value in event.items() if key != "report_data"}
                return
            yield event
    raise HTTPException(502, "分析串流提前結束")


@router.get("/stream/{symbol}")
async def stream_analysis(
    request: Request,
    symbol: str,
    market: str = Query(default="TW"),
    token: Optional[str] = Query(default=None),
    user: Optional[UserInfo] = Depends(get_current_user),
    guard=Depends(_analysis_budget),
):
    args = await _prepare(request, symbol, market, user, token)

    async def event_stream():
        try:
            async with aclosing(_events(args, guard)) as events:
                async for event in events:
                    yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception:
            # Headers are already sent. Cancellation propagates as BaseException.
            logger.exception("Analysis stream failed")
            yield 'data: {"type":"error","message":"分析中斷，請稍後再試"}\n\n'

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers={
        "Cache-Control": "no-store", "X-Accel-Buffering": "no",
    })


@router.post("", response_model=AnalysisResponse)
async def trigger_analysis(
    request: Request,
    body: AnalysisRequest,
    user: Optional[UserInfo] = Depends(get_current_user),
    guard=Depends(_analysis_budget),
):
    args = await _prepare(request, body.symbol, body.market, user)
    chunks = []
    try:
        async with aclosing(_events(args, guard)) as events:
            async for event in events:
                if event["type"] == "chunk":
                    chunks.append(event["content"])
                elif event["type"] == "done":
                    return AnalysisResponse(
                        report_id=event.get("report_id"), status="completed",
                        final_report=event.get("final_report") or "".join(chunks),
                        rating=event.get("rating"), confidence=event.get("confidence"),
                    )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Analysis failed")
        raise HTTPException(502, "分析服務暫時無法使用") from exc


@router.get("/my-reports")
def get_my_reports(
    user: UserInfo = Depends(get_current_user),
    limit: int = Query(default=50, ge=1, le=200),
):
    """
    取得使用者自選股的分析報告。
    只回傳該使用者 watchlist 中股票的報告。
    需要登入。
    """
    if not user:
        raise HTTPException(status_code=401, detail="請先登入")

    client = get_client()
    if not client:
        raise HTTPException(503, "資料庫暫時無法使用")

    try:
        # 1. 取得使用者的 watchlist
        prefs_result = (
            client.table("user_prefs")
            .select("watchlist")
            .eq("user_id", user.user_id)
            .limit(1)
            .execute()
        )
        prefs_rows = prefs_result.data or []
        watchlist = prefs_rows[0].get("watchlist", []) if prefs_rows else []

        if not watchlist:
            return {"reports": [], "watchlist": [], "total_analyzed": 0, "remaining": 0}

        # 2. 用 watchlist 中的 symbol 查詢最新報告
        symbols = [w.get("symbol", "") for w in watchlist if w.get("symbol")]
        if not symbols:
            return {"reports": [], "watchlist": watchlist, "total_analyzed": 0, "remaining": 0}

        result = (
            client.table("reports")
            .select(
                "id, symbol, market, rating, confidence_score, "
                "target_price_low, target_price_high, created_at, final_report"
            )
            .in_("symbol", symbols)
            .eq("is_archived", False)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        reports = result.data or []

        # 3. 計算哪些 watchlist 股票已有報告
        analyzed_symbols = set(r["symbol"] for r in reports)
        total_analyzed = len(analyzed_symbols)
        remaining = len(symbols) - total_analyzed

        return {
            "reports": reports,
            "watchlist": watchlist,
            "total_analyzed": total_analyzed,
            "remaining": max(0, remaining),
        }

    except Exception as e:
        logger.error(f"[Analysis] my-reports 查詢失敗: {e}")
        raise HTTPException(503, "資料庫暫時無法使用")


@router.get("/stats")
def get_system_stats():
    """
    公開系統統計：總分析數、準確率。
    無需登入。
    """
    client = get_client()
    if not client:
        raise HTTPException(503, "資料庫暫時無法使用")

    try:
        # 總報告數
        reports_result = (
            client.table("reports")
            .select("id", count="exact")
            .eq("is_archived", False)
            .execute()
        )
        total_reports = reports_result.count or 0

        # 不重複股票數
        symbols_result = (
            client.table("reports")
            .select("symbol")
            .eq("is_archived", False)
            .execute()
        )
        unique_symbols = set(r["symbol"] for r in (symbols_result.data or []))
        total_symbols = len(unique_symbols)

        # 準確率
        accuracy_result = (
            client.table("outcomes")
            .select("direction_correct")
            .execute()
        )
        outcomes = accuracy_result.data or []
        if outcomes:
            correct = sum(1 for o in outcomes if o.get("direction_correct"))
            accuracy_pct = round(correct / len(outcomes) * 100, 1)
        else:
            accuracy_pct = 0

        return {
            "total_reports": total_reports,
            "total_symbols": total_symbols,
            "accuracy_pct": accuracy_pct,
        }

    except Exception as e:
        logger.error(f"[Analysis] stats 查詢失敗: {e}")
        raise HTTPException(503, "資料庫暫時無法使用")


class RateRequest(BaseModel):
    rating: int  # 1-5 星
    comment: Optional[str] = None


@router.post("/{report_id}/rate")
def rate_report(
    report_id: str,
    body: RateRequest,
    user: UserInfo = Depends(get_current_user),
):
    """
    使用者對分析報告評分（1-5 星）。
    需要登入。
    """
    if not user:
        raise HTTPException(status_code=401, detail="請先登入")
    if body.rating < 1 or body.rating > 5:
        raise HTTPException(status_code=400, detail="評分必須在 1-5 之間")

    client = get_client()
    if not client:
        raise HTTPException(status_code=503, detail="Database unavailable")

    try:
        # 用 upsert 避免重複評分（user_id + report_id 唯一）
        row = {
            "report_id": report_id,
            "user_id": user.user_id,
            "rating": body.rating,
            "comment": body.comment,
        }
        client.table("report_ratings").upsert(
            row, on_conflict="report_id,user_id"
        ).execute()
        return {"status": "ok", "rating": body.rating}

    except Exception as e:
        logger.error(f"[Analysis] rate 失敗: {e}")
        raise HTTPException(status_code=503, detail="資料庫操作失敗")


@router.get("/latest")
def get_latest_reports(
    market: Optional[str] = Query(default=None),
    limit:  int           = Query(default=20, ge=1, le=100),
):
    """取得最新報告列表（不含完整報告內文）。"""
    client = get_client()
    if not client:
        raise HTTPException(503, "資料庫暫時無法使用")

    try:
        query = (
            client.table("reports")
            .select(
                "id, symbol, market, report_type, tier, rating, "
                "confidence_score, target_price_low, target_price_high, "
                "created_at, final_report"
            )
            .eq("is_archived", False)
            .order("created_at", desc=True)
            .limit(limit)
        )
        if market:
            query = query.eq("market", market)

        result = query.execute()
        return {"reports": result.data or []}

    except Exception as e:
        logger.error(f"[Analysis] latest 查詢失敗: {e}")
        raise HTTPException(503, "資料庫暫時無法使用")


@router.get("/{report_id}")
def get_report(report_id: str):
    """查詢單一報告完整內容。"""
    client = get_client()
    if not client:
        raise HTTPException(status_code=503, detail="Database unavailable")

    try:
        result = (
            client.table("reports")
            .select("*")
            .eq("id", report_id)
            .limit(1)
            .execute()
        )
        rows = result.data or []
        if not rows:
            raise HTTPException(status_code=404, detail="Report not found")
        return rows[0]

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[Analysis] 查詢報告 {report_id} 失敗: {e}")
        raise HTTPException(status_code=503, detail="資料庫操作失敗")

"""Local UI fixture. Serve the built frontend with no external integrations.
From the repository root run python -m uvicorn tests.preview_analysis:app --port 3000
"""
from datetime import date, timedelta
from pathlib import Path
import os
import asyncio
import json
import re

from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse, HTMLResponse

from backend.api.routes.market import product_config
from backend.main import mount_frontend, _FRONTEND_DIST

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
app.get("/api/market/product-config")(product_config)


@app.get("/api/analysis/stream/{symbol}")
async def demo(symbol: str, market: str = "TW"):
    if not re.fullmatch(r"[A-Z0-9][A-Z0-9.-]{0,19}", symbol) or market not in {"US", "TW", "TWO"}:
        raise HTTPException(422, "請確認股票代號和市場")

    async def events():
        chunks = [
            f"## {symbol} · {market} 示範報告\n\n",
            "這是互動展示，沒有連接即時行情或 AI 模型。\n\n",
            "### 觀察價格\n\n比較最近收盤價與一個月均線，檢查走勢是否持續。\n\n",
            "### 檢查成交量\n\n將當日成交量與近二十日平均比較，確認價格變化是否伴隨放量。\n\n",
            "### 留意風險\n\n財報、匯率和市場波動都可能改變判斷。這份示範不構成投資建議。",
        ]
        for stage, chunk in zip(("data", "grounding", "agents", "arbitration", "report"), chunks):
            for event in ({"type": "status", "stage": stage}, {"type": "chunk", "content": chunk}):
                yield "data: " + json.dumps(event, ensure_ascii=False) + "\n\n"
            await asyncio.sleep(1.2)
        yield "data: " + json.dumps({"type": "done", "final_report": "".join(chunks)}) + "\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-store"})


dist = Path(os.environ.get("DEMO_DIST", _FRONTEND_DIST))

# Only this isolated fixture serves synthetic market data. Never load user accounts.
@app.get("/")
@app.get("/scanner")
@app.get("/backtest")
@app.get("/accuracy")
@app.get("/watchlist")
@app.get("/profile")
@app.get("/admin")
@app.get("/analysis")
@app.get("/analysis/{symbol}")
def demo_shell():
    html = (dist / "index.html").read_text()
    return HTMLResponse(html.replace("<head>", '<head><meta name="demo-preview" content="true">'),
                        headers={"Cache-Control": "no-store"})


samples = [
    ("2330", "TW", 83, 960), ("2454", "TW", 78, 1180), ("0050", "TW", 74, 181),
    ("2303", "TW", 71, 54), ("2317", "TW", 66, 172), ("6488", "TWO", 63, 900),
    ("NVDA", "US", 80, 118), ("AAPL", "US", 71, 208), ("MSFT", "US", 68, 400),
]


@app.get("/api/scanner")
def scanner(market: str = ""):
    return {"items": [
        dict(id=f"demo-{symbol}", symbol=symbol, market=region, confidence_score=pct/100,
             rating="bullish" if pct > 75 else "neutral", target_price_low=low,
             target_price_high=round(low*1.06), created_at="2026-04-10")
        for symbol, region, pct, low in samples if not market or market == region
    ]}


@app.get("/api/accuracy")
def accuracy(market: str = ""):
    rows = [
        dict(symbol=symbol, market=region, timeframe="7d", total_predictions=20,
             correct_count=correct, accuracy_pct=correct*5, tracking_since="2026-01-01")
        for (symbol, region, _, _), correct in zip(samples, [15, 14, 13, 12, 10, 9, 14, 11, 13])
        if not market or market == region
    ]
    total = len(rows)*20
    hits = sum(row["correct_count"] for row in rows)
    return dict(total_predictions=total, total_correct=hits, by_symbol=rows,
                overall_accuracy_pct=round(hits * 100 / total, 1) if total else 0)


@app.get("/api/accuracy/weekly-trend")
def trend():
    return {"weeks": [(date(2026, 1, 5) + timedelta(weeks=n)).isoformat() for n in range(12)],
            "accuracy_pcts": [52, 55, 61, 54, 58, 68, 64, 59, 62, 65, 72, 67]}


@app.get("/api/accuracy/predictions")
def predictions():
    return {"predictions": [], "total": 0, "pending_count": 0}


@app.get("/api/accuracy/history")
def history(symbol: str, market: str):
    known = any(s == symbol and m == market for s, m, *_ in samples)
    return {"records": [
        dict(prediction_id=str(i), symbol=symbol, prediction_date=f"2026-03-{20-i:02}",
             verify_date=f"2026-03-{27-i:02}", predicted_direction="up",
             actual_direction="up" if change > 0 else "down", actual_change_pct=change,
             direction_correct=change > 0, score=int(change > 0))
        for i, change in enumerate([1.7, -0.8, 2.4]) if known
    ]}


# Synthetic records belong only to the isolated browser test server.
@app.get("/api/market/indices")
def fixture_indices():
    rows = [dict(symbol=s, price=p, change_pct=1) for s, _, _, p in samples[:4]]
    return {"tw": rows[:1], "us": rows[1:]}


@app.get("/api/scanner/top-bullish")
def fixture_reports():
    return {"items": scanner("TW")["items"][:2] + scanner("US")["items"][:2]}


mount_frontend(app, dist)

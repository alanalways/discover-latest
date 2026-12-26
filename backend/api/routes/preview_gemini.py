"""Optional Gemini playground for the private, single-worker preview only."""
import asyncio
from collections import deque
import os
import secrets
from time import monotonic

import httpx
from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.config import GEMINI_TEXT_MODEL
from backend.services.market_overview import _fetch_yf_quote

router = APIRouter(prefix="/api/preview/gemini")
attempts = deque()
jobs = {}


class Ticker(BaseModel):
    ticker: str = Field(pattern=r"^(?:[A-Z]{1,6}(?:-[A-Z])?|[0-9]{4,6}[A-Z]?\.(TW|TWO))$")


class Question(Ticker):
    question: str = Field(min_length=1, max_length=300)


quotes = {}


@router.post("/quote")
async def quote(body: Ticker):
    now = monotonic()
    for key, (created, _) in list(quotes.items()):
        if now - created > 300:
            del quotes[key]
    if body.ticker not in quotes:
        if len(quotes) >= 100:
            raise HTTPException(429, "查詢過於頻繁，請稍後再試。")
        value = await asyncio.to_thread(_fetch_yf_quote, body.ticker)
        if not value:
            raise HTTPException(503, "無法取得報價，請確認市場和代號或稍後重試。")
        quotes[body.ticker] = (now, value)
    return quotes[body.ticker][1]


async def generate(question: str):
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_TEXT_MODEL}:generateContent"
    payload = {
        "systemInstruction": {"parts": [{"text": "請用繁體中文在 150 字內簡答。僅依所附 Yahoo Finance 日線解讀，標註交易日，不推測新聞或提供買賣指令。"}]},
        "contents": [{"parts": [{"text": question}]}],
        "generationConfig": {"maxOutputTokens": 768, "thinkingConfig": {"thinkingLevel": "minimal"}},
    }
    try:
        async with httpx.AsyncClient(timeout=95) as client:
            for attempt in range(2):
                if attempt:
                    await asyncio.sleep(2)
                    if len(attempts) >= 10:
                        break
                    attempts.append(monotonic())
                res = await client.post(url, headers={"x-goog-api-key": os.environ["GEMINI_API_KEY"]}, json=payload)
                if res.status_code not in (502, 503, 504):
                    break
        if res.status_code in (502, 503, 504):
            return {"error": "Gemini 服務忙碌，請稍後手動重試。"}
        if res.status_code == 429:
            return {"error": "Gemini 額度或速率已達上限，請稍後再試。"}
        res.raise_for_status()
        data = res.json()
        parts = data["candidates"][0]["content"]["parts"]
        answer = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
        if answer:
            return {"answer": answer, "model": data.get("modelVersion") or GEMINI_TEXT_MODEL,
                    "tokens": data.get("usageMetadata", {}).get("totalTokenCount")}
    except httpx.TimeoutException:
        return {"error": "Gemini 回覆逾時，請稍後再試。"}
    except (httpx.HTTPError, KeyError, IndexError, ValueError, TypeError):
        pass
    return {"error": "Gemini 暫時無法回覆，請稍後再試。"}


@router.post("")
async def start(body: Question, x_preview: str = Header("")):
    if x_preview != "gemini" or not body.question.strip():
        raise HTTPException(400, "請輸入問題。")
    now = monotonic()
    while attempts and now - attempts[0] >= 86400:
        attempts.popleft()
    for key, (created, task) in list(jobs.items()):
        if task.done() and now - created > 300:
            del jobs[key]
    if len(attempts) >= 10:
        raise HTTPException(429, "預覽站已達 24 小時內 10 次的測試上限。")
    if any(not task.done() for _, task in jobs.values()) or (attempts and now - attempts[-1] < 12):
        raise HTTPException(429, "請等上一筆生成完成，兩次測試至少間隔 12 秒。")
    if not os.getenv("GEMINI_API_KEY"):
        raise HTTPException(503, "Gemini 暫時無法使用。")
    item = quotes.get(body.ticker)
    if not item or now - item[0] > 300:
        raise HTTPException(409, "請重新查詢報價再送出。")
    prompt = f"報價（closes 由舊到新）：{item[1]}。問題：{body.question.strip()}"
    attempts.append(now)
    key = secrets.token_urlsafe(24)
    jobs[key] = (now, asyncio.create_task(generate(prompt)))
    asyncio.get_running_loop().call_later(300, jobs.pop, key, None)
    return {"id": key}


@router.get("/{key}")
async def result(key: str):
    item = jobs.get(key)
    if not item or monotonic() - item[0] > 300:
        jobs.pop(key, None)
        raise HTTPException(404, "測試結果已過期。")
    task = item[1]
    if not task.done():
        return JSONResponse({"pending": True}, headers={"Cache-Control": "no-store"})
    jobs.pop(key)
    return JSONResponse(task.result(), headers={"Cache-Control": "no-store"})

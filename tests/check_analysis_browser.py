"""Run with Playwright and Chromium against tests.preview_analysis only."""
import os
import shutil
from playwright.sync_api import expect, sync_playwright

BASE = os.getenv("DEMO_ORIGIN", "http://127.0.0.1:3000")


def check(page):
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: requests.append(req.url) if "/api/analysis/stream/" in req.url else None)
    page.route("https://**", lambda route: route.abort())
    page.set_default_timeout(9000)
    page.goto(BASE)
    expect(page.locator(".indices article")).to_have_count(4)
    for width in (1360, 1024, 768, 390, 320):
        page.set_viewport_size({"width": width, "height": 800})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.set_viewport_size({"width": 1360, "height": 800})
    page.mouse.wheel(0, 520)
    page.wait_for_function("parseFloat(document.querySelector('.market-scene').style.getPropertyValue('--drift')) > 0")
    expect(page.locator(".desk-panel.entered")).to_be_visible()
    page.get_by_role("button", name="美股", exact=True).click()
    expect(page.locator("a.equity")).to_have_count(2)
    page.emulate_media(reduced_motion="reduce")
    page.wait_for_function("document.querySelector('.market-scene').style.getPropertyValue('--drift') === '0px'")
    page.get_by_role("button", name="切換原版").click()
    expect(page.locator(".fintech-hero")).to_be_visible()
    page.reload()
    page.get_by_role("button", name="切換新版").click()
    page.get_by_label("搜尋股票代號").fill("2330")
    page.get_by_role("button", name="開始分析").click()
    report = page.get_by_label("AI 分析報告")
    expect(report).to_contain_text("2330 · TW")
    page.get_by_role("button", name="取消分析").click()
    expect(report).to_have_count(0)
    assert len(requests) == 1, requests
    page.get_by_label("股票代號").fill("2454")
    page.get_by_role("button", name="AI 分析", exact=True).click()
    expect(report).to_contain_text("2454 · TW")
    page.evaluate("""() => {
        history.pushState({}, '', '/analysis?symbol=NVDA&market=US')
        dispatchEvent(new PopStateEvent('popstate'))
    }""")
    expect(report).to_contain_text("NVDA · US")
    expect(page.get_by_role("button", name="取消分析")).to_have_count(0, timeout=10000)
    expect(report).not_to_contain_text("2454")
    expect(report).to_contain_text("留意風險")
    assert len(requests) == 3, requests
    assert not errors, errors
    print("Layout, motion, filters, theme persistence, cancellation and route change passed")



def check_workspaces(page):
    errors, assets = [], []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("request", lambda req: assets.append(req.url) if req.resource_type == "script" else None)
    page.route("https://**", lambda route: route.abort())
    page.set_default_timeout(9000)
    page.goto(BASE)
    expect(page.locator(".indices article")).to_have_count(4)
    assert not any(name in url for url in assets for name in
                   ("Dashboard-", "AccuracyCharts-", "ReportBody-", "Admin-", "Scanner-")), assets

    for route in ("scanner", "accuracy", "backtest", "watchlist", "profile", "admin"):
        page.goto(BASE + "/" + route)
        expect(page.locator(".work-banner")).to_be_visible()
        expect(page.locator(".route-loader")).to_have_count(0)
        if route == "scanner":
            page.get_by_role("button", name="美股", exact=True).click()
            expect(page.locator(".scanner-highlight-card")).to_have_count(3)
            page.get_by_label("搜尋股票代號").fill("nvda")
            expect(page.locator(".scanner-highlight-card")).to_have_count(1)
            expect(page.locator(".scanner-highlight-card")).to_contain_text("NVDA")
            page.get_by_role("button", name="切換原版").click()
            expect(page.locator(".scanner-hero-panel")).to_be_visible()
            page.get_by_role("button", name="切換新版").click()
        elif route == "backtest":
            page.locator(".week-bar").first.click()
            expect(page.locator("output")).to_contain_text("52%")
            page.get_by_placeholder("輸入股票代號，例如 2330").fill("2330")
            page.get_by_role("button", name="查詢", exact=True).click()
            expect(page.get_by_text("歷史驗證記錄", exact=True)).to_be_visible()
        elif route == "accuracy":
            page.get_by_text("整體準確率", exact=True).first.scroll_into_view_if_needed()
            page.evaluate("window.scrollTo(0, 450)")
            expect(page.locator(".recharts-wrapper")).to_have_count(2)
        else:
            expect(page.get_by_text("需要登入", exact=True)).to_be_visible()
        for width in (390, 320, 1360):
            page.set_viewport_size({"width": width, "height": 820})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (route, width)
    assert not any("/Admin-" in url for url in assets)

    # Simulate a signed-in session only inside this disposable browser page.
    user = dict(user_id="fixture", name="Demo user", email="demo@example.invalid", tier="free", is_admin=True)
    page.evaluate("""user => {
      localStorage.setItem('dl_token', 'fixture')
      localStorage.setItem('dl_user', JSON.stringify(user))
    }""", user)
    mocks = {
        "watchlist": {"watchlist": [{"symbol": "2330", "market": "TW"}]},
        "auth/me": user, "user/limits": {"tier": "free", "daily_used": 0, "daily_limit": 5},
        "admin/system": {"budget": {"pct_used": 0}, "overview": {"users_total": 1, "reports_total": 0}},
    }
    for endpoint, body in mocks.items():
        page.route("**/api/" + endpoint, lambda route, request, value=body: route.fulfill(json=value))
    for route, selector in (("watchlist", "form"), ("profile", ".workspace .glass-card"),
                            ("admin", ".admin-tabs")):
        page.goto(BASE + "/" + route)
        expect(page.locator(selector).first).to_be_visible()
        if route == "admin":
            page.locator(".admin-tab").nth(1).click()
            expect(page.locator(".admin-tab").nth(1)).to_have_class("admin-tab active")
        page.set_viewport_size({"width": 390, "height": 820})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), route
    assert not errors, errors
    print("Lazy loading, six workspaces, protected views, filters and interactive charts passed")


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=shutil.which("chromium"))
        check_workspaces(browser.new_page())
        check(browser.new_page())
        browser.close()

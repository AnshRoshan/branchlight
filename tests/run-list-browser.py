"""Optional: BASE_URL=http://127.0.0.1:PORT python tests/run-list-browser.py
Requires Python Playwright + Chromium; CHROMIUM_PATH can override its bundled binary.
The production UI runs on loopback. All workspace traffic is intercepted with synthetic fixtures.
"""
import asyncio
import json
import os
import re
from urllib.parse import parse_qs, urlparse

from playwright.async_api import async_playwright, expect

BASE = os.environ.get("BASE_URL", "")
assert urlparse(BASE).hostname in ("127.0.0.1", "localhost", "::1")
PROJECTS = [
    {"id": key, "name": f"Fictional {key}", "keyHint": "", "allowlist": []}
    for key in ("one", "two")
]


def run(project, number, lifecycle):
    return {
        "id": f"{project}-{number}", "projectId": project, "traceId": f"trace-{project}-{number}",
        "taskHash": "fixture-hash", "taskDigest": "Example task", "status": lifecycle,
        "framework": "fixture", "startedAt": f"2025-01-0{number}", "createdAt": f"2025-01-0{number}",
        "nodeCount": 1, "dneCount": 0, "errorCount": 0, "toolCount": 0, "model": "Fictional model",
    }


async def exercise():
    rows = [run("one", 1, "pending"), run("one", 2, "finalized")]
    requests, errors = [], []
    wait = asyncio.Event()
    fail_next_read = False
    other_empty = False

    async def route_request(route):
        nonlocal fail_next_read
        url = urlparse(route.request.url)
        if url.netloc != urlparse(BASE).netloc:
            return await route.abort()
        if not url.path.startswith("/api/"):
            return await route.continue_()
        query = parse_qs(url.query)
        action = query.get("action", ["overview"])[0]
        requests.append((route.request.method, action, query))
        assert url.path == "/api/workspace" and route.request.method == "GET", requests[-1]
        if action == "runs":
            await wait.wait()
            if fail_next_read:
                fail_next_read = False
                return await route.fulfill(status=503, json={"error": {"message": "Fixture unavailable"}})
            data = {"runs": rows if query["projectId"] == ["one"] else ([] if other_empty else [run("two", 1, "finalized")])}
        elif action == "run":
            row = next(r for r in rows if r["id"] == query["id"][0])
            span = {"id": "span", "spanId": "span", "parentSpanId": None, "name": "Example step",
                    "operation": "work", "kind": "unknown", "status": "ok", "attributes": {}, "output": None}
            data = {"run": row, "project": PROJECTS[0], "spans": [span], "analysis": {"calls": [], "missing": []}}
        elif action == "diff":
            data = {"a": {"run": rows[0], "spans": []}, "b": {"run": rows[1], "spans": []},
                    "differences": [{"type": "equal", "detail": "Fixture"}]}
        elif action == "overview":
            data = {"projects": PROJECTS, "email": "fixture@example.test"}
        else:
            raise AssertionError(f"Unexpected request: {action}")
        await route.fulfill(status=200, content_type="application/json", body=json.dumps(data))

    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"))
        context = await browser.new_context(service_workers="block")
        await context.route("**/*", route_request)
        page = await context.new_page()
        page.on("pageerror", lambda err: errors.append(str(err)))
        try:
            await page.goto(f"{BASE}/app")
            await expect(page.get_by_text("Loading runs…", exact=True)).to_be_visible()
            await expect(page.get_by_role("heading", name="No runs recorded")).to_have_count(0)
            wait.set()
            await expect(page.get_by_text("2 of 2 loaded runs.")).to_be_visible()
            search = page.get_by_label("Filter runs")
            lifecycle = page.get_by_label("Run lifecycle")
            sort = page.get_by_label("Sort runs")
            boxes = page.get_by_role("checkbox")
            before = len(requests)
            await page.keyboard.press("/")
            await expect(search).to_be_focused()
            await boxes.nth(0).check()
            await boxes.nth(1).check()
            await lifecycle.focus()
            await page.keyboard.press("ArrowDown")
            await expect(lifecycle).to_have_value("pending")
            await expect(page.get_by_role("status")).to_contain_text("1 of 2 loaded runs. 1 selected")
            await search.fill("nonmatching synthetic query")
            await expect(page.get_by_role("heading", name="No matching runs")).to_be_visible()
            await expect(page.get_by_role("status")).to_contain_text("0 of 2 loaded runs. 2 selected")
            await page.get_by_role("button", name="Clear filters").click()
            await expect(search).to_be_focused()
            await expect(lifecycle).to_have_value("all")
            await expect(boxes.nth(0)).to_be_checked()
            await expect(boxes.nth(1)).to_be_checked()
            await sort.select_option("oldest")
            await expect(boxes.nth(0)).to_have_accessible_name("Select run trace-one-1")
            await lifecycle.select_option("finalized")
            await search.fill("EXAMPLE")
            assert len(requests) == before, "Local controls made a network request"
            await page.get_by_role("button", name=re.compile("Compare selected")).click()
            await expect(page.get_by_role("heading", name="Run comparison")).to_be_visible()
            diff_call = requests[-1]
            assert diff_call[1] == "diff" and {diff_call[2]["a"][0], diff_call[2]["b"][0]} == {"one-1", "one-2"}
            await page.get_by_role("button", name="← Runs").click()
            await page.get_by_role("button", name="Open trace").click()
            await expect(page.get_by_text("RECORDED SPAN TREE", exact=False)).to_be_visible()
            await page.keyboard.press("/")
            find = page.locator("#find-spans")
            await expect(find).to_be_focused()
            await find.fill("Example step")
            await expect(page.locator(".tree-row")).to_have_count(1)
            await page.get_by_role("navigation", name="Workspace").get_by_role("button", name=re.compile("Runs")).click()
            await expect(search).to_have_value("EXAMPLE")
            await expect(lifecycle).to_have_value("finalized")
            fail_next_read = True
            await page.get_by_role("button", name=re.compile("Refresh")).click()
            await expect(page.locator("main").get_by_role("alert")).to_contain_text("Showing the last loaded runs")
            await expect(boxes).to_have_count(1)
            await page.get_by_role("button", name="Retry").click()
            await expect(page.locator("main").get_by_role("alert")).to_have_count(0)
            fail_next_read = True
            await page.get_by_label("Current project").select_option("two")
            await expect(page.locator("main").get_by_role("alert")).to_contain_text("Could not load runs")
            await expect(page.get_by_role("heading", name="No runs recorded")).to_have_count(0)
            await page.get_by_role("button", name="Retry").click()
            await expect(page.get_by_text("1 of 1 loaded runs.")).to_be_visible()
            await expect(search).to_have_value("")
            await expect(lifecycle).to_have_value("all")
            await expect(sort).to_have_value("newest")
            await expect(boxes.nth(0)).not_to_be_checked()
            await expect(page.get_by_role("button", name=re.compile("Compare selected"))).to_be_disabled()
            await expect(page.get_by_text("trace-one-1", exact=False)).to_have_count(0)
            other_empty = True
            await page.get_by_role("button", name=re.compile("Refresh")).click()
            await expect(page.get_by_role("heading", name="No runs recorded")).to_be_visible()
            assert not errors, errors
            print("PASS: lifecycle/search/sort, hidden compare selections, keyboard, stale/read failures, project reset and true empty. Only synthetic GETs.")
        finally:
            await context.close()
            await browser.close()


if __name__ == "__main__":
    asyncio.run(exercise())

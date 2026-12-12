"""Three isolated Chrome profiles, one disconnected writer, one shared Yjs document."""

import hashlib
import json
import time
from pathlib import Path
from uuid import uuid4
from playwright.sync_api import sync_playwright, expect

URL = "http://localhost:8102/?file=balance-" + uuid4().hex[:5] + ".js"


def snapshot(page):
    with page.expect_download(timeout=8000) as result:
        page.get_by_text("Download", exact=True).click()
    return result.value.path().read_text()


def ready(page):
    expect(page.get_by_text("Connected", exact=True)).to_be_visible(timeout=20000)


def wait_same(pages, markers):
    last = []
    for _ in range(30):
        last = [snapshot(p) for p in pages]
        if len(set(last)) == 1 and all(marker in last[0] for marker in markers):
            return last[0]
        pages[0].wait_for_timeout(350)
    raise AssertionError(last)


def insert(page, name):
    page.locator(".monaco-editor .view-lines").first.click(
        position={"x": 45, "y": 10}, force=True
    )
    page.keyboard.press("Control+Home")
    page.keyboard.insert_text("// " + name + " change\n")


def main(browser):
    pages = [
        browser.new_context(viewport={"width": 1360, "height": 866}).new_page()
        for _ in range(3)
    ]
    for p, name in zip(pages, ["Aria", "Noah", "Imani"]):
        p.on("pageerror", lambda e: print("Page error", e, flush=True))
        p.goto(URL)
        ready(p)
        p.get_by_label("Your name").fill(name)
    a, b, c = pages
    a.get_by_text("Load example").click()
    original = wait_same(pages, ["balance = 1200"])
    a.get_by_text("Save version").click()
    expect(a.get_by_role("button", name="Restore v").first).to_be_visible()
    c.context.set_offline(True)
    expect(c.get_by_text("Offline", exact=True)).to_be_visible(timeout=10000)
    # Each writer edits the original document start, including a disconnected peer.
    insert(c, "Imani")
    insert(a, "Aria")
    insert(b, "Noah")
    assert "Imani change" in snapshot(c)
    assert "Imani change" not in snapshot(a)
    c.context.set_offline(False)
    ready(c)
    merged = wait_same(
        pages, ["Imani change", "Aria change", "Noah change", "console.log"]
    )
    assert all(merged.count(n + " change") == 1 for n in ["Imani", "Aria", "Noah"])
    a.get_by_text("Debug", exact=True).click()
    a.get_by_text("▶ Run").click()
    expect(b.locator("aside pre")).to_have_text("965")
    expect(c.locator("aside pre")).to_have_text("965")
    expect(a.locator(".people")).to_contain_text("Imani")
    assert (
        len(
            set(
                a.locator(".people span").evaluate_all(
                    "(spans)=>spans.map(s=>getComputedStyle(s).color)"
                )
            )
        )
        == 3
    )
    expect(a.locator(".yRemoteSelectionHead").first).to_be_attached()
    a.screenshot(path="artifacts/dashboard.png")
    a.get_by_text("History", exact=True).click()
    a.get_by_role("button", name="Restore v").first.click()
    expect(a.get_by_role("button", name="Restore v").nth(1)).to_be_visible()
    for _ in range(30):
        if all(snapshot(p) == original for p in pages):
            break
        a.wait_for_timeout(300)
    else:
        raise AssertionError("Snapshot restore did not reach all peers")
    for p in pages:
        p.context.close()
    fresh = browser.new_page()
    fresh.goto(URL)
    ready(fresh)
    assert snapshot(fresh) == original
    result = {
        "profiles": 3,
        "concurrent_edits_preserved": 3,
        "merged_sha256": hashlib.sha256(merged.encode()).hexdigest(),
        "shared_output": 965,
        "restore": True,
        "fresh_profile": True,
    }
    print(json.dumps(result))
    Path("artifacts/convergence.json").write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    Path("artifacts").mkdir(exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        main(browser)
        browser.close()

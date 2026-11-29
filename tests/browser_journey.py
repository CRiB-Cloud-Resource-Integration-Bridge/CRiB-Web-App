"""Run against a local mock-only Flask server with Playwright installed."""
import os
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

BASE_URL = os.environ.get("CRIB_TEST_URL", "http://127.0.0.1:8000")
PASSWORD = "Synthetic-test-password-42"


def signup(page, email, name):
    page.goto(BASE_URL + "/signup")
    page.get_by_label("Name", exact=True).fill(name)
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password", exact=True).fill(PASSWORD)
    page.get_by_role("button", name="Create account").click()


def fits_viewport(page):
    assert page.evaluate("""() => {
        const main = document.querySelector('main');
        return document.documentElement.scrollWidth <= innerWidth &&
            main.scrollWidth <= main.clientWidth;
    }""")


def run(browser):
    desktop = browser.new_context(viewport={"width": 1440, "height": 1000})
    mobile = browser.new_context(viewport={"width": 375, "height": 812}, is_mobile=True, has_touch=True)
    first = desktop.new_page()
    second = mobile.new_page()
    email = f"{uuid4().hex}@example.test"

    first.goto(BASE_URL)
    first.keyboard.press("Tab")
    expect(first.get_by_role("link", name="Skip to main content")).to_be_focused()
    fits_viewport(first)
    second.goto(BASE_URL)
    fits_viewport(second)
    first.goto(BASE_URL + "/dashboard")
    expect(first).to_have_url(BASE_URL + "/signin")
    signup(first, email, "<b>Desktop user</b>")
    expect(first.get_by_role("heading", name="Welcome, <b>Desktop user</b>.")).to_be_visible()
    first.get_by_role("link", name="Connect cloud storage").click()
    first.get_by_role("button", name="Connect demo storage").click()
    expect(first.get_by_role("link", name="Welcome.txt")).to_be_visible()
    first.get_by_role("link", name="University").click()
    expect(first.get_by_role("link", name="Web development notes.txt")).to_be_visible()
    first.get_by_role("link", name="Up one folder").click()
    first.get_by_label("Search name").fill("brief")
    first.get_by_label("Type", exact=True).select_option("folder")
    first.get_by_role("button", name="Apply").click()
    expect(first.get_by_role("heading", name="No results")).to_be_visible()
    first.get_by_label("Type", exact=True).select_option("file")
    first.get_by_role("button", name="Apply").click()
    first.get_by_role("link", name="Project brief.txt").click()
    expect(first.get_by_text("44 bytes")).to_be_visible()
    with first.expect_download() as event:
        first.get_by_role("link", name="Download file").click()
    download = event.value
    assert download.suggested_filename == "Project brief.txt"
    assert Path(download.path()).read_bytes() == b"CRiB: connect, browse, search and download.\n"
    download_url = first.get_by_role("link", name="Download file").get_attribute("href")
    first.get_by_role("link", name="Back to folder").click()
    first.get_by_role("link", name="Restricted sample.txt").click()
    expect(first.get_by_text("Download is not permitted")).to_be_visible()
    assert desktop.request.get(first.url + "/download").status == 403
    first.get_by_role("link", name="Dashboard").click()
    expect(first.get_by_role("heading", name="Recent root resources")).to_be_visible()

    signup(second, f"{uuid4().hex}@example.test", "Mobile user")
    fits_viewport(second)
    expect(second.get_by_role("heading", name="No cloud storage connected yet.")).to_be_visible()
    second.get_by_role("link", name="Connect cloud storage").click()
    fits_viewport(second)
    second.get_by_role("button", name="Connect demo storage").click()
    fits_viewport(second)
    expect(second.get_by_role("link", name="Welcome.txt")).to_be_visible()
    assert mobile.request.get(BASE_URL + download_url).status == 404
    second.get_by_role("link", name="Welcome.txt").click()
    fits_viewport(second)

    first.get_by_role("link", name="Connected providers").click()
    first.get_by_text("Disconnect provider", exact=True).click()
    first.get_by_role("button", name="Confirm disconnect").click()
    expect(first.get_by_role("heading", name="No cloud storage connected yet.")).to_be_visible()
    first.get_by_role("link", name="Connect cloud storage").click()
    first.get_by_role("button", name="Connect demo storage").click()
    first.get_by_role("button", name="Sign out").click()
    expect(first).to_have_url(BASE_URL + "/")
    first.goto(BASE_URL + "/files")
    expect(first).to_have_url(BASE_URL + "/signin")
    first.get_by_label("Email").fill(email)
    first.get_by_label("Password").fill(PASSWORD)
    first.get_by_role("button", name="Sign in").click()
    expect(first.get_by_role("heading", name="Your CRiB workspace")).to_be_visible()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CRIB_CHROMIUM"))
        run(browser)
        browser.close()
    print("PASS: desktop and 375px mobile mock-provider journey")

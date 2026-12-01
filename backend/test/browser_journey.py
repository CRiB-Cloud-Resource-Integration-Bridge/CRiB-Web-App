"""Chromium check against the local Node server with the Google fixture loaded."""
import os
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("CRIB_TEST_URL", "http://127.0.0.1:18402")
assert urlsplit(BASE).hostname in {"127.0.0.1", "localhost", "::1"}, "Use the local fixture server."


def authorize(route):
    response = route.fetch(max_redirects=0)
    assert response.status == 302
    query = parse_qs(urlsplit(response.headers["location"]).query)
    drive = "drive.readonly" in query["scope"][0]
    params = urlencode({"code": "drive" if drive else "signin", "state": query["state"][0]})
    route.fulfill(response=response, headers={
        **response.headers, "location": BASE + "/auth/google/callback?" + params,
    })


def fits(page):
    assert page.evaluate("""() => [...document.querySelectorAll(
        '.screen, .landing-nav, .app-main, .hero-copy, .purpose-panel, .auth-form, .authz-card, .table'
    )].every(element => {
        const rect = element.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth && element.scrollWidth <= element.clientWidth + 1;
    })""")


def journey(browser, width):
    context = browser.new_context(viewport={"width": width, "height": 900}, has_touch=width < 700)
    context.route(BASE + "/auth/google", authorize)
    context.route(BASE + "/auth/drive/connect", authorize)
    page = context.new_page()
    violations = []
    page.on("console", lambda msg: violations.append(msg.text) if "Content Security Policy" in msg.text else None)
    page.goto(BASE + "/#files")
    expect(page.get_by_role("heading", name="Sign in to CRiB")).to_be_visible()
    fits(page)
    page.get_by_role("link", name="Continue with Google").click()
    expect(page.get_by_text("You are signed in with Google.")).to_be_visible()
    page.get_by_role("button", name="Dismiss notice").focus()
    page.keyboard.press("Enter")
    expect(page.get_by_text("You are signed in with Google.")).to_have_count(0)
    page.get_by_role("link", name="Connect cloud storage").click()
    page.get_by_role("link", name="Connect provider").click()
    fits(page)
    page.get_by_role("link", name="Continue to Google").click()
    expect(page.get_by_text("Google Drive is now connected.")).to_be_visible()
    page.get_by_role("link", name="Browse files").last.click()
    page.get_by_role("button", name="Load more").click()
    expect(page.get_by_text("資料" * 120 + ".txt", exact=True)).to_be_visible()
    fits(page)
    page.get_by_role("link", name="Team folder", exact=False).click()
    expect(page.get_by_role("heading", name="Team folder")).to_be_visible()
    page.get_by_role("button", name="Back", exact=True).click()
    expect(page.get_by_role("heading", name="My files")).to_be_visible()
    page.reload()
    page.get_by_role("button", name="Forward", exact=True).click()
    expect(page.get_by_role("heading", name="Team folder")).to_be_visible()
    page.reload()
    expect(page.get_by_role("heading", name="Team folder")).to_be_visible()
    page.get_by_role("button", name="Up one level").click()
    page.get_by_label("Search files and folders").fill("notes")
    page.get_by_role("button", name="Search", exact=True).click()
    page.locator("[data-choice-menu=kind] summary").click()
    page.get_by_role("button", name="Folders", exact=True).click()
    expect(page.get_by_role("heading", name="No matching resources.")).to_be_visible()
    page.locator("[data-choice-menu=kind] summary").click()
    page.get_by_role("button", name="Files", exact=True).click()
    page.get_by_role("link", name="<team> notes.txt", exact=False).click()
    expect(page.get_by_role("heading", name="<team> notes.txt")).to_be_visible()
    page.reload()
    expect(page.get_by_role("heading", name="<team> notes.txt")).to_be_visible()
    assert page.locator("team").count() == 0
    fits(page)
    with page.expect_download() as downloaded:
        page.get_by_role("button", name="Download file").click()
    assert Path(downloaded.value.path()).read_bytes() == b"A synthetic CRiB text file.\n"
    page.get_by_role("link", name="Back to files", exact=True).click()
    expect(page.get_by_role("heading", name="Search results")).to_be_visible()
    page.get_by_role("link", name="0.1.0-alpha.4").click()
    expect(page.get_by_role("heading", name="Changelog")).to_be_visible()
    page.get_by_role("link", name="Back to CRiB").click()
    if width <= 900:
        page.get_by_role("button", name="Menu", exact=True).click()
    page.get_by_role("link", name="Cloud connections", exact=True).click()
    page.get_by_text("Disconnect Google Drive", exact=True).click()
    page.get_by_role("button", name="Confirm disconnect").click()
    expect(page.get_by_role("heading", name="No cloud storage connected yet.")).to_be_visible()
    page.get_by_text("My profile", exact=True).click()
    page.get_by_role("button", name="Sign out").click()
    expect(page.get_by_role("heading", name="Your cloud files. One interface.", exact=False)).to_be_visible()
    fits(page)
    assert not violations, violations
    context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.environ.get("CRIB_CHROMIUM"))
        for width in (1440, 820, 375):
            journey(browser, width)
            print(f"PASS: Chromium {width}px")
        browser.close()

"""Responsive and appearance regression checks with optional synthetic screenshots."""
from pathlib import Path
import os

from playwright.sync_api import sync_playwright, expect
from browser_journey import BASE, authorize

SIZES = [(320,568),(375,667),(390,844),(768,1024),(820,1180),(1024,600),
         (1280,720),(1366,768),(1440,900),(1920,1080),(2560,1440)]


def capture(page, name):
    directory = os.environ.get("CRIB_SCREENSHOTS")
    if directory:
        output = Path(directory)
        output.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=output / (name + ".png"), full_page=True)


def check_size(page, width, height):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (page.url,width,height)
    shell = page.locator(".app-shell")
    if shell.count():
        rect = shell.bounding_box()
        assert abs(width - rect["width"]) <= 34 and rect["height"] >= height - 33, (page.url,rect,width,height)


def run(browser):
    context = browser.new_context(viewport={"width":1440,"height":900}, color_scheme="light")
    context.route(BASE + "/auth/google", authorize)
    context.route(BASE + "/auth/drive/connect", authorize)
    page = context.new_page()
    page.goto(BASE + "/#signin")
    page.get_by_role("link", name="Continue with Google").click()
    page.get_by_role("link", name="Connect cloud storage").click()
    page.get_by_role("link", name="Connect provider").click()
    page.get_by_role("link", name="Continue to Google").click()
    expect(page.get_by_text("Google Drive is now connected.")).to_be_visible()

    def route(name):
        page.evaluate("(name) => location.hash = name", name)
        expect(page).to_have_url(BASE + "/#" + name)
        page.wait_for_function("() => document.querySelector('h1,h2') !== null")
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")

    route("dashboard")
    expect(page.get_by_text("950 B", exact=True)).to_be_visible()
    assert page.locator('a[href^="/__"]').count() == 0
    capture(page,"dashboard-desktop-standard-light")
    expect(page.get_by_text("Less than 10% of Google account storage is available.")).to_be_visible()
    expect(page.get_by_label("1 active account")).to_have_count(1)
    requests = []
    def record_drive(request):
        if "/auth/drive/" in request.url:
            requests.append(request.url)
    page.on("request", record_drive)
    for width,height in [(1280,600), (1920,1080), (1024,500), (1440,900)]:
        page.set_viewport_size({"width":width, "height":height})
        pane = page.locator(".app-main .content")
        pane.evaluate("e => e.scrollTop = e.scrollHeight")
        if height == 500:
            assert pane.evaluate("e => e.scrollTop > 0")
        for selector in (".topbar", ".profile-menu summary", ".global-footer"):
            rect = page.locator(selector).bounding_box()
            assert 0 <= rect["y"] and rect["y"] + rect["height"] <= height
        assert page.evaluate("document.documentElement.scrollHeight <= innerHeight+1")
    assert not requests, requests
    page.remove_listener("request", record_drive)
    for width,height in SIZES:
        page.set_viewport_size({"width":width,"height":height})
        for screen in ("dashboard","files","settings","account","manage","providers","authorize","privacy","help","changelog","landing"):
            route(screen)
            check_size(page,width,height)
        if width in (375,820):
            route("dashboard")
            expect(page.get_by_text("950 B", exact=True)).to_be_visible()
            capture(page,"dashboard-" + str(width))
    # A CSS viewport half the desktop size exercises equivalent reflow at 200%.
    page.set_viewport_size({"width":640,"height":360})
    route("files")
    check_size(page,640,360)
    page.set_viewport_size({"width":1440,"height":900})
    route("settings")
    page.get_by_label("Theme").select_option("system")
    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-theme","dark")
    page.get_by_label("Interface style").select_option("minimal")
    page.reload()
    expect(page.get_by_label("Interface style")).to_have_value("minimal")
    capture(page,"settings-minimal-dark")
    for style in ("minimal","standard"):
        for theme in ("light","dark"):
            route("settings")
            page.get_by_label("Theme").select_option(theme)
            page.get_by_label("Interface style").select_option(style)
            route("files")
            expect(page.get_by_role("link",name="Team folder")).to_be_visible()
            capture(page,"files-" + style + "-" + theme)
    page.get_by_role("button",name="Grid view").click()
    expect(page.locator(".grid-view")).to_be_visible()
    page.get_by_label("Actions for <team> notes.txt",exact=True).click()
    expect(page).to_have_url(BASE + "/#files")
    context.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE)
    page.get_by_role("button",name="Copy provider link").click()
    expect(page.get_by_text("Provider link copied.",exact=True)).to_be_visible()
    assert page.evaluate("navigator.clipboard.readText()") == "https://drive.google.com/open?id=synthetic"
    page.get_by_label("Actions for <team> notes.txt",exact=True).click()
    page.get_by_role("button",name="Details",exact=True).click()
    expect(page.get_by_role("heading",name="<team> notes.txt")).to_be_visible()
    capture(page,"details-dark")
    page.get_by_role("link",name="Back to files",exact=True).click()
    page.locator(".resource-row").filter(has_text="Team folder").locator(".muted").first.click()
    expect(page.get_by_role("heading",name="Team folder")).to_be_visible()
    for path in ("/__design","/__sitemap"):
        calls = []
        def check_request(request):
            if "/auth/" in request.url:
                calls.append(request.url)
        page.on("request",check_request)
        response = page.goto(BASE + path)
        assert response.headers["x-robots-tag"].startswith("noindex")
        expect(page.get_by_role("heading",level=1)).to_be_visible()
        assert not calls
        capture(page,path[3:])
        if path == "/__design":
            page.get_by_role("button", name="Disconnect sample storage").click()
            expect(page.get_by_role("dialog")).to_be_visible()
            page.keyboard.press("Escape")
            expect(page.get_by_role("dialog")).not_to_be_visible()
            page.get_by_role("combobox",name="Category",exact=True).select_option("Files")
            expect(page.locator(".sample:visible")).to_have_count(4)
            page.get_by_label("Preview width").select_option("phone")
            assert page.locator(".lab-grid").bounding_box()["width"] <= 375
            page.get_by_role("combobox",name="Category",exact=True).select_option("")
            page.get_by_label("Find a component").fill("TXT-001-B")
            expect(page.locator("article.card:visible")).to_have_count(1)
        else:
            canvas = page.locator("#route-canvas")
            original = canvas.get_attribute("viewBox")
            page.get_by_role("button",name="Zoom in").click()
            zoomed = canvas.get_attribute("viewBox")
            assert original != zoomed
            canvas.focus()
            page.keyboard.press("ArrowRight")
            assert canvas.get_attribute("viewBox") != zoomed
            box = canvas.bounding_box()
            page.mouse.move(box["x"]+8, box["y"]+8)
            page.mouse.down()
            previous = canvas.get_attribute("viewBox")
            page.mouse.move(box["x"]+48,box["y"]+28,steps=4)
            page.mouse.up()
            assert canvas.get_attribute("viewBox") != previous
            page.get_by_role("button",name="Fit to view").click()
            assert canvas.get_attribute("viewBox") == original
            page.locator('[data-node="files"]').click()
            expect(page.locator("#node-info")).to_contain_text("File details")
            page.get_by_role("button",name="Reset",exact=True).click()
            assert canvas.get_attribute("viewBox") == original
        assert not calls
        page.remove_listener("request",check_request)
    assert page.locator('a[href^="/__"]').count() == 0
    peer = context.new_page()
    peer.goto(BASE + "/#files")
    expect(peer.get_by_role("link",name="Team folder")).to_be_visible()
    page.goto(BASE + "/#account")
    page.get_by_text("My profile",exact=True).click()
    page.get_by_role("button",name="Sign out").click()
    expect(peer.get_by_role("heading",name="Sign in to CRiB")).to_be_visible()
    expect(peer.get_by_role("link",name="Team folder")).to_have_count(0)
    context.close()


if __name__ == "__main__":
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=os.environ.get("CRIB_CHROMIUM"))
        run(browser)
        browser.close()
    print("PASS 11 viewport sizes, compact reflow, appearance, context actions and review pages")

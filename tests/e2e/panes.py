"""The browser-storage section is folded by default; suites that use its buttons open it first, as a user would."""
def open_storage(page):
    page.locator('#previewPanel .side .section-toggle').wait_for(state='attached')
    toggle = page.locator('#previewPanel .side .section-toggle[aria-expanded=false]')
    if toggle.count():
        toggle.click()


def resize(page, size):
    """Change the window size and wait for the page to react: charts are drawn again when the width crosses the phone layout."""
    page.set_viewport_size(size)
    page.wait_for_function('w => innerWidth === w', arg=size['width'])
    page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')

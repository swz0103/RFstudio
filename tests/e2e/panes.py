"""The browser-storage section is folded by default; suites that use its buttons open it first, as a user would."""
def open_storage(page):
    page.locator('#previewPanel .side .section-toggle').wait_for(state='attached')
    toggle = page.locator('#previewPanel .side .section-toggle[aria-expanded=false]')
    if toggle.count():
        toggle.click()

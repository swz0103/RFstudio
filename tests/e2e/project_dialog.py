"""Explicit consent for legacy test cases that intentionally replace a workspace.

The app guard remains enabled; failed preflight must not present a discard dialog.
Dedicated workspace_storage.py tests exercise cancel, save and save failure.
"""
def confirm_project_replacement(page):
    result = page.wait_for_function("""() => {
        if (document.querySelector('#unsavedWorkspaceDialog[open]')) return 'prompt';
        const bar = document.querySelector('main > .bar');
        const status = document.querySelector('#status').textContent;
        return !bar.inert && (status.includes('完整性驗證通過') || status.includes('專案載入失敗')) ? 'finished' : false;
    }""").json_value()
    if result == 'prompt':
        page.locator('#unsavedWorkspaceDialog [data-action=discard]').click()

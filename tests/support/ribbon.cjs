/** Press a tool that stands behind 「更多」. */
exports.more = async (page, name) => { await page.locator('.w-rib').getByRole('button', { name: '更多功能', exact: true }).click(); await page.locator('.context-menu').getByText(name, { exact: true }).click(); };

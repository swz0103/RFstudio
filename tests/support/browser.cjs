// The browser the suites run in: Chromium, or RF_BROWSER=firefox|webkit. RF_BROWSER_PATH points at another build, such as Edge.
const os = require('node:os');
const path = require('node:path');
const { mkdtempSync, rmSync } = require('node:fs');
const playwright = require(process.env.RF_PLAYWRIGHT || 'playwright');

const kind = process.env.RF_BROWSER || 'chromium', type = playwright[kind];
const executablePath = process.env.RF_BROWSER_PATH || (kind === 'chromium' ? process.env.RF_CHROMIUM : '') || undefined;
/** Switches exist for Chromium only. */
const options = ({ args, ...rest } = {}) => ({ ...rest, executablePath, ...(kind === 'chromium' && args ? { args } : {}) });
const launchPersistentContext = (dir, o) => type.launchPersistentContext(dir, options(o));

async function launch(o) {
  if (kind !== 'webkit') return type.launch(options(o));
  // An ordinary WebKit test window is a private one, which cannot keep files; a profile on disk is what a user has.
  const open = [];
  const newContext = async c => { const dir = mkdtempSync(path.join(os.tmpdir(), 'rf-webkit-')), context = await launchPersistentContext(dir, { ...o, ...c }); open.push([dir, context]); return context; };
  return { newContext, newPage: async c => (await newContext(c)).newPage(), close: async () => { for (const [dir, context] of open) { await context.close(); rmSync(dir, { recursive: true, force: true }); } } };
}
/** Where an element is on screen. Playwright misplaces parts of a drawing in WebKit. */
const boxOf = locator => locator.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });

module.exports = { kind, executablePath: () => executablePath || type.executablePath(), engine: { launch, launchPersistentContext }, boxOf };

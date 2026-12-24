// PCB schematic beside the calibration forms. Run after `npm run build`: node tests/e2e/calibration-schematic.cjs
const assert = require('node:assert/strict');
const { PAGE, panels, resize } = require('./product.cjs');
const { chromium } = require(process.env.RF_PLAYWRIGHT || 'playwright');

(async () => {
  const browser = await chromium.launch(process.env.RF_CHROMIUM ? { executablePath: process.env.RF_CHROMIUM, args: ['--no-sandbox'] } : {});
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  p.setDefaultTimeout(10000);
  const errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await p.goto(PAGE);
  await p.getByRole('button', { name: '示範資料', exact: true }).first().click();
  await p.waitForFunction(() => document.querySelectorAll('#soltDut option').length > 1);
  const tool = n => panels(p, n);
  const slots = () => p.locator('.cal-diagram [data-slot]').evaluateAll(a => a.map(g => g.dataset.slot));
  const planes = slot => p.evaluate(slot => {
    const marks = [...document.querySelectorAll('.cal-diagram .cal-plane-line')].map(x => x.getBoundingClientRect());
    const r = document.querySelector(`.cal-diagram [data-slot="${slot}"]`).getBoundingClientRect();
    return marks.filter(m => m.top + m.height / 2 > r.top && m.top + m.height / 2 < r.bottom).map(m => m.left).sort((a, b) => a - b);
  }, slot);

  await tool(1);
  assert.deepEqual(await slots(), ['short', 'open', 'load', 'thru', 'dut', 'isolation']);
  // SOLT without the guide: choices are buttons, files are picked by name, rarely used parts stay folded.
  assert.equal(await p.locator('#soltVerifyGrid').isVisible(), false);
  await p.locator('.setup-mode button[data-value="ideal"]').evaluate(b => b.click());
  assert.equal(await p.locator('#soltStandardMode').inputValue(), 'ideal');
  await p.locator('.setup-file[aria-label="獨立 DUT"] button').evaluate(b => b.click());
  await p.locator('.source-choices button').first().click();
  assert.ok(await p.locator('#soltDut').inputValue());
  await p.locator('.setup-mode button[data-value="separate"]').evaluate(b => b.click());
  assert.equal(await p.locator('#soltMeasuredShortField').evaluate(e => e.hidden), true);
  await tool(2);
  assert.deepEqual(await slots(), ['line0', 'line1', 'r1', 'dut']);
  assert.equal(await p.locator('.cal-diagram').count(), 1);
  console.log('PASS: one schematic, matching the selected calibration');

  // The drawing is a second way to assign a file, through the same control.
  await p.locator('.cal-diagram [data-slot=line0] .cal-art').click();
  await p.locator('.source-choices button').first().click();
  assert.ok(await p.locator('#trlThru').inputValue());
  await p.waitForSelector('.cal-diagram [data-slot=line0].done');
  assert.equal(await p.locator('.cal-diagram .cal-std.done').count(), 1);
  console.log('PASS: click a standard to assign its file; the tick follows the native control');

  // Output plane: two ends of the thru, or one shared plane at its middle.
  assert.equal((await planes('line0')).length, 2);
  const ends = await planes('line1');
  await p.evaluate(() => { const s = document.querySelector('#trlPlane'); s.value = 'thru-midpoint'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await p.waitForFunction(() => document.querySelector('.cal-diagram .cal-caption').textContent.includes('中點'));
  assert.equal((await planes('line0')).length, 1);
  const middle = await planes('line1');
  assert.ok(middle[0] > ends[0] && middle[1] < ends[1]);
  console.log('PASS: reference planes follow the chosen output plane');

  await tool(3);
  assert.deepEqual(await slots(), ['line0', 'line1', 'line2', 'r1', 'dut']);
  await p.getByRole('button', { name: '增加校正線' }).click();
  await p.getByRole('button', { name: '增加校正線' }).click();
  await p.waitForSelector('.cal-diagram [data-slot=line4]');
  assert.deepEqual(await slots(), ['line0', 'line1', 'line2', 'line4', 'r1', 'dut']);
  await tool(6);
  assert.equal(await p.locator('.cal-diagram').count(), 0);
  await tool(3);
  await resize(p, { width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('PASS: line count, tools without a schematic, phone width');
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });

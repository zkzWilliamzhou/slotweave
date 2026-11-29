import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 4185;
const server = spawn(process.execPath, ['scripts/serve.mjs'], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: 'ignore',
});
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
for (let i = 0; i < 40; i += 1) {
  try {
    if ((await fetch(`http://127.0.0.1:${port}/`)).ok) break;
  } catch {}
  await wait(100);
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
const consoleErrors = [];
page.on('console', (message) => {
  if (message.type() === 'error') consoleErrors.push(message.text());
});
page.on('pageerror', (error) => consoleErrors.push(error.message));
const results = [];
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  if (!condition) throw new Error(`${name}${detail ? `: ${detail}` : ''}`);
}

try {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  check('document title', (await page.title()).includes('Slotweave'));
  check('one host card renders', await page.locator('.host-card').count() === 1);
  const stats = await page.locator('#stats').innerText();
  check('card sample stats', /2\s+SLOTS/i.test(stats) && /3\s+ASSIGNED/i.test(stats), stats);

  const live = await page.locator('#preview-frame').evaluate((iframe) => {
    const doc = iframe.contentDocument;
    const host = doc.querySelector('my-card');
    const root = host?.shadowRoot;
    return {
      root: Boolean(root),
      slots: root ? root.querySelectorAll('slot').length : 0,
      assigned: root ? root.querySelector('slot[name="title"]').assignedElements().map((el) => el.tagName) : [],
      assignedSlot: doc.querySelector('h2[slot="title"]')?.assignedSlot?.name || null,
    };
  });
  check('live declarative shadow root exists', live.root, JSON.stringify(live));
  check('live slot assignment resolves', live.slots === 2 && live.assigned[0] === 'H2' && live.assignedSlot === 'title', JSON.stringify(live));

  await page.selectOption('#sample-select', 'nested');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  check('nested sample has two hosts', await page.locator('.host-card').count() === 2);

  await page.selectOption('#sample-select', 'orphan');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  const orphanText = await page.locator('#diagnostics-list').innerText();
  check('orphan sample reports duplicate slot', orphanText.includes('DUPLICATE_SLOT_NAME'));
  check('orphan sample reports typo', orphanText.includes('SLOT_NAME_TYPO'));
  check('orphan sample reports unmatched child', orphanText.includes('UNMATCHED_SLOT'));

  await page.selectOption('#sample-select', 'closed');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  check('closed root is reported honestly', (await page.locator('#diagnostics-list').innerText()).includes('CLOSED_ROOT_UNINSPECTABLE'));

  const sandbox = await page.locator('#preview-frame').getAttribute('sandbox');
  check('preview sandbox has no scripts', !/allow-scripts/.test(sandbox), sandbox);
  const csp = await page.locator('#preview-frame').evaluate((iframe) => iframe.contentDocument?.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content') || '');
  check('preview CSP blocks scripts', /script-src 'none'/.test(csp), csp);

  await page.selectOption('#sample-select', 'card');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  await page.screenshot({ path: 'docs/evidence/slotweave-desktop.png', fullPage: false });
  await page.setViewportSize({ width: 390, height: 844 });
  await wait(200);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('no horizontal overflow at 390px', !overflow);
  await page.screenshot({ path: 'docs/evidence/slotweave-mobile.png', fullPage: false });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await wait(200);

  const payload = `<!doctype html><html><head><meta http-equiv="refresh" content="0;url=https://example.com/"><link rel="stylesheet" href="https://example.com/x.css"></head><body><my-card id="probe"><template shadowrootmode="open"><slot></slot></template><script>parent.__slotweavePwned=true</script><img src="https://example.com/x.png" onerror="parent.__slotweavePwned=true"><b onclick="parent.__slotweavePwned=true">Probe</b></my-card></body></html>`;
  await page.fill('#html-input', payload);
  await page.click('#inspect-button');
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Inspected'), null, { timeout: 10000 });
  await wait(250);
  check('script and handlers do not execute', !(await page.evaluate(() => Boolean(window.__slotweavePwned))));
  const refreshed = await page.locator('#preview-frame').evaluate((iframe) => [...iframe.contentDocument.querySelectorAll('meta')].some((meta) => (meta.getAttribute('http-equiv') || '').toLowerCase() === 'refresh'));
  check('meta refresh removed', !refreshed);

  await page.click('#method-button');
  check('method dialog opens', await page.locator('#method-dialog').evaluate((el) => el.open));
  await page.click('#close-method');
  check('method dialog closes', !(await page.locator('#method-dialog').evaluate((el) => el.open)));

  const unlabeled = await page.evaluate(() => {
    const controls = [...document.querySelectorAll('button, input, select, textarea')];
    return controls.filter((el) => el.offsetParent !== null).filter((el) => {
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
      if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
      if (el.closest('label')) return false;
      return !(el.textContent || '').trim();
    }).map((el) => el.id || el.outerHTML.slice(0, 80));
  });
  check('visible controls have accessible names', unlabeled.length === 0, JSON.stringify(unlabeled));

  const unexpected = consoleErrors.filter((message) => !/Content Security Policy|ERR_BLOCKED_BY_CSP/.test(message));
  check('no unexpected console errors', unexpected.length === 0, unexpected.join(' | '));
  console.log(JSON.stringify({ ok: true, checks: results, consoleErrors }, null, 2));
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: error.message, checks: results, consoleErrors }, null, 2));
  await page.screenshot({ path: 'docs/evidence/slotweave-failure.png', fullPage: false }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.kill();
}

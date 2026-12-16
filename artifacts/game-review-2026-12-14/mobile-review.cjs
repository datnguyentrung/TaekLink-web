const { chromium } = require('playwright');
const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: 'C:/Users/Dat Nguyen/AppData/Local/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-win64/chrome-headless-shell.exe' });
  const context = await browser.newContext({ viewport: { width: 393, height: 783 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, recordVideo: { dir: path.join(__dirname, 'video'), size: { width: 393, height: 783 } } });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const logs = [], requests = [], sockets = [], checks = [];
  page.on('pageerror', e => logs.push({ type: 'pageerror', message: e.message }));
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) logs.push({ type: m.type(), message: m.text() }); });
  page.on('response', r => { if (r.url().includes('/api/')) requests.push({ url: r.url(), status: r.status(), method: r.request().method() }); });
  page.on('websocket', s => { const rec = { url: s.url().replace(/([?&](?:token|access_token)=)[^&]+/gi, '$1[redacted]'), received: 0, sent: 0, errors: [] }; sockets.push(rec); s.on('framereceived', () => rec.received++); s.on('framesent', () => rec.sent++); s.on('socketerror', e => rec.errors.push(String(e))); s.on('close', () => rec.closed = true); });
  const snap = async name => { await page.screenshot({ path: path.join(__dirname, name + '.png'), fullPage: true }); const overflow = await page.evaluate(() => [...document.querySelectorAll('*')].filter(e => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => ({ tag: e.tagName, cls: String(e.className).slice(0,100), sw: e.scrollWidth, cw: e.clientWidth, ox: getComputedStyle(e).overflowX, text: e.innerText?.slice(0,90) }))); checks.push({ name, viewport: page.viewportSize(), overflow }); return { name, overflow }; };
  await page.goto('http://localhost:5173/game');
  await page.waitForLoadState('networkidle');
  console.log('READY', await page.locator('body').innerText());
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (line === 'EXIT') break;
    try { const fn = new Function('page','context','browser','snap','logs','requests','sockets','checks','fs','dir','return (async()=>{' + line + '})()'); console.log('RESULT', JSON.stringify(await fn(page,context,browser,snap,logs,requests,sockets,checks,fs,__dirname))); }
    catch (e) { console.log('ERROR', e.message); }
  }
  fs.writeFileSync(path.join(__dirname, 'telemetry.json'), JSON.stringify({ logs, requests, sockets, checks }, null, 2));
  await context.close();
  await browser.close();
})();

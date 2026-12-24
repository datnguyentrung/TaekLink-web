import { chromium } from 'playwright'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
const server = await createServer({
  server: { host: '127.0.0.1', port: 5215, strictPort: true, hmr: false },
})
let b
try {
  await server.listen()
  b = await chromium.launch({
    channel: 'chrome',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  })
  const p = await b.newPage({ viewport: { width: 1300, height: 980 } })
  p.setDefaultTimeout(20000)
  // Chrome's fake camera ends its own track a moment after opening, so a painted canvas stands in.
  await p.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 })
      const context = canvas.getContext('2d')
      setInterval(() => context.fillRect(0, 0, 640, 480), 33)
      return Promise.resolve(canvas.captureStream(30))
    }
  })
  p.on('pageerror', (e) => console.log('pageerror', e.message))
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const tab = (name) => p.getByRole('tab', { name, exact: true })
  const click = (name) => btn(name).or(tab(name)).first().click()
  const shot = (name) => p.screenshot({ path: '.motion-local/' + name + '.png', fullPage: true })
  await p.goto('http://127.0.0.1:5215/support/motion-lab')
  await p.getByRole('heading', { name: 'Motion Lab' }).waitFor({ timeout: 90000 })
  console.log((await p.locator('body').innerText()).slice(0, 450))
  await click('Video')
  const clips = p.getByLabel('Video thử nghiệm')
  await clips.locator('option').first().waitFor({ state: 'attached', timeout: 60000 })
  await click('Phân tích video')
  await btn('Phân tích lại').waitFor({ timeout: 150000 })
  await click('Phát')
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.25)
  await click('Tạm dừng')
  await click('Về đầu')
  await click('Tới một khung')
  await click('Thông số')
  await p.locator('.ml-fields input').first().press('ArrowRight')
  await click('Lưu hồ sơ')
  await click('Mặc định')
  await click('Kết quả')
  await p.locator('details summary').nth(4).click()
  await p
    .getByRole('button', { name: /^Đỉnh / })
    .first()
    .click()
  await p.waitForSelector('.mv-overlay line')
  await shot('developer')
  await click('Gán nhãn')
  await p.getByRole('button', { name: /Nhập gợi ý/ }).click()
  assert.ok((await p.locator('.mr-review details').count()) > 0)
  await click('Benchmark')
  await p
    .getByText(/ms mỗi lượt/)
    .first()
    .waitFor()
  await shot('benchmark')
  for (const [width, height] of [
    [320, 500],
    [375, 812],
    [430, 800],
  ]) {
    await p.setViewportSize({ width, height })
    for (const name of ['Benchmark', 'Gán nhãn', 'Thông số', 'Kết quả', 'Học viên']) {
      await click(name)
      const overflow = await p.evaluate(() =>
        [...document.querySelectorAll('main,main *')]
          .filter(
            (e) =>
              e.clientWidth &&
              e.scrollWidth > e.clientWidth + 1 &&
              !e.matches('input,select,option,svg *,[role=tablist]') &&
              getComputedStyle(e).overflowX === 'visible',
          )
          .map((e) => [e.tagName, e.className, e.scrollWidth, e.clientWidth])
          .slice(0, 4),
      )
      assert.deepEqual(overflow, [], name + width + JSON.stringify(overflow))
      if (name === 'Học viên') {
        await shot('student' + width)
        await click('Về phòng lab')
      }
    }
  }
  await click('Camera')
  await click('Mở camera')
  p.setDefaultTimeout(45000)
  await p.waitForFunction(
    () =>
      document.querySelector('video')?.srcObject?.active &&
      document.body.textContent.includes('khung đã đo'),
  )
  await p.evaluate(() => (window.testTrack = document.querySelector('video').srcObject.getTracks()[0]))
  await p.getByRole('button', { name: /^Dừng/ }).click()
  await p.waitForFunction(() => window.testTrack.readyState === 'ended')
  console.log('PASS motion UI + fake camera teardown')
} catch (error) {
  console.error(await b?.contexts()[0]?.pages()[0]?.locator('body').innerText())
  throw error
} finally {
  await b?.close()
  await server.close()
}


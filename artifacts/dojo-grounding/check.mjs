import { chromium } from 'playwright';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage();
await page.route('**/grounding-check', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style></head><body><div id="root"></div><script type="module">
import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>t=>t; window.__vite_plugin_react_preamble_installed__=true;
await import('/src/features/game/styles/game.scss');
const React=await import('/node_modules/.vite/deps/react.js'); const {createRoot}=await import('/node_modules/.vite/deps/react-dom_client.js');
const {GameApp}=await import('/src/features/game/app/GameApp.tsx'); const {useGameStore}=await import('/src/features/game/state/useGameStore.ts');window.store=useGameStore;
createRoot(document.getElementById('root')).render(React.createElement(GameApp));
</script></body></html>` }));
const results=[];
for (const [width,height] of [[320,500],[375,812],[430,800]]) {
 await page.setViewportSize({width,height});
 await page.goto('http://localhost:5173/grounding-check');
 await page.getByTestId('game-hub').waitFor();
 await page.waitForTimeout(500);
 for (const zoom of [1,1.25]) {
  await page.evaluate(z=>document.documentElement.style.zoom=z,zoom);
  await page.waitForTimeout(150);
  const result=await page.evaluate(()=>{const img=document.querySelector('img[alt="Chỉ huy"]');const btn=img.parentElement;const shadow=btn.previousElementSibling;return {alignment:getComputedStyle(btn).alignItems,gap:shadow.getBoundingClientRect().bottom-img.getBoundingClientRect().bottom,overflow:[...document.querySelectorAll('.tk-game-root *')].filter(e=>e.clientWidth>0&&e.scrollWidth>e.clientWidth+1).map(e=>({tag:e.tagName,cls:e.className,delta:e.scrollWidth-e.clientWidth}))};});
  results.push({width,height,zoom,...result});
  await page.screenshot({path:`artifacts/dojo-grounding/${width}x${height}-${zoom}.png`,fullPage:true});
 }
}
console.log(JSON.stringify(results,null,2));
await browser.close();

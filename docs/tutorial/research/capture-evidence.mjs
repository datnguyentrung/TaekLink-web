import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import path from 'node:path';
const origin=process.env.TUTORIAL_PREVIEW_URL||'http://127.0.0.1:4181';
const base='docs/tutorial';
await fs.mkdir(`${base}/research/current-screens`,{recursive:true});
await fs.mkdir(`${base}/mockups/screenshots`,{recursive:true});
const browser=await chromium.launch({channel:process.env.TUTORIAL_BROWSER||'msedge',headless:true});
const findings=[];
const mockupResults=[];
async function seed(page){
 await page.goto(origin+'/login');
 await page.evaluate(()=>{
  const tenant={tenantId:'audit',name:'Audit only',path:'van-quan'};
  const ctx={contextId:'audit',displayName:'Audit',role:'STUDENT'};
  localStorage.setItem('taeklink.web.auth.tokens',JSON.stringify({accessToken:'demo',refreshToken:'demo',isDemo:true}));
  localStorage.setItem('taeklink.web.auth.snapshot',JSON.stringify({user:{id:'audit-fixture',phoneNumber:'0900000000'},activeTenant:tenant,availableTenants:[tenant],activeContext:ctx,availableContexts:[ctx],requiresTenantSelection:false,requiresContextSelection:false}));
  localStorage.removeItem('tk_game_state_v2');
 });
 await page.goto(origin+'/game');
 await page.getByTestId('welcome-screen').waitFor();
}
async function state(page){return page.evaluate(()=>JSON.parse(localStorage.getItem('tk_game_state_v2')||'{}'));}
try{
 // Isolated browser contexts only; no user browser/profile is used.
 for(const [width,height]of [[320,500],[375,812]]){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
  const page=await context.newPage();await seed(page);
  await page.screenshot({path:`${base}/research/current-screens/welcome-${width}.png`});
  await page.getByTestId('welcome-start-btn').click();
  await page.screenshot({path:`${base}/research/current-screens/gift-${width}.png`});
  await page.getByTestId('open-starter-gift-btn').click();
  await page.getByTestId('formation-screen').waitFor();
  await page.screenshot({path:`${base}/research/current-screens/formation-${width}.png`});
  const geometry=await page.evaluate(()=>{
   const target=document.querySelector('[data-tutorial-anchor="formation.slot0"]');
   const bubble=document.querySelector('[data-testid="guide-overlay"] .pointer-events-auto');
   const t=target?.getBoundingClientRect(),b=bubble?.getBoundingClientRect();
   return {target:t?.toJSON(),bubble:b?.toJSON(),intersects:!!(t&&b&&t.left<b.right&&t.right>b.left&&t.top<b.bottom&&t.bottom>b.top)};
  });
  await page.getByTestId('formation-slot-0').click();
  await page.getByTestId('pick-hero-H02').click();
  findings.push({case:'H02 placed in draft',width,stepAfter:(await state(page)).guide?.coreStepId,geometry});
  await page.reload();await page.getByTestId('formation-screen').waitFor();
  findings.push({case:'reload unsaved formation draft',width,slot0Text:await page.getByTestId('formation-slot-0').innerText()});
  // Demonstrate missing tutorial guard by saving only CH, using the normal UI.
  await page.getByTestId('formation-save-btn').click();
  await page.getByTestId('deck-builder-screen').waitFor();
  findings.push({case:'save formation with only CH',width,stepAfter:(await state(page)).guide?.coreStepId,formation:(await state(page)).formation});
  await context.close();
 }
 const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'});
 const page=await context.newPage();await seed(page);
 await page.getByTestId('welcome-start-btn').click();await page.getByTestId('open-starter-gift-btn').click();
 await page.getByRole('button',{name:'Chỉ huy',exact:true}).click();
 findings.push({case:'navigation outside target at F62.03',overlayCount:await page.getByTestId('guide-overlay').count(),pageText:(await page.locator('main').innerText()).slice(0,160),stepAfter:(await state(page)).guide?.coreStepId});
 await context.close();

 const sizes=[[320,568],[360,640],[360,800],[375,667],[390,844],[412,915],[430,932],[320,500],[375,812],[430,800]];
 for(const [width,height]of sizes){
  const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
  const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin+'/docs/tutorial/mockups/index.html');await p.locator('.chest').waitFor();
  await p.getByRole('button',{name:'Mở quà',exact:true}).click();
  await p.waitForFunction(()=>[...document.images].every(i=>i.complete));
  await p.screenshot({path:`${base}/mockups/screenshots/reward-${width}x${height}.png`,fullPage:true});
  const gift=await check(p,'gift');
  await p.getByRole('button',{name:'Lập đội nào!',exact:true}).click();
  await p.locator('.focus-ring').waitFor();
  await p.screenshot({path:`${base}/mockups/screenshots/formation-${width}x${height}.png`,fullPage:true});
  const formation=await check(p,'formation');
  const before=await p.locator('.phone').getAttribute('data-phase');
  await p.locator('.dock button').last().evaluate(el=>el.click());
  const blocked=before===await p.locator('.phone').getAttribute('data-phase');
  await p.locator('[data-target="slot-0"]').click();await p.locator('[data-target="pick-H02"]').click();
  await p.locator('[data-target="slot-1"]').click();await p.locator('[data-target="pick-H01"]').click();
  await p.locator('[data-target="save"]').click();
  await p.selectOption('#scene-select','battle');
  await p.locator('[data-target="card-C01"]').click();
  await p.locator('[data-target="actor-CH"]').click();
  await p.screenshot({path:`${base}/mockups/screenshots/battle-${width}x${height}.png`,fullPage:true});
  const battle=await check(p,'battle');
  await p.locator('[data-target="end-turn"]').click();
  await p.screenshot({path:`${base}/mockups/screenshots/unlock-${width}x${height}.png`,fullPage:true});
  const unlock=await check(p,'unlock');
  mockupResults.push({width,height,gift,formation,battle,unlock,blockedOutsideTarget:blocked,errors});
  await ctx.close();
 }
 const metadata={capturedAt:new Date().toISOString(),browser:await browser.version(),channel:process.env.TUTORIAL_BROWSER||'msedge',realDevices:false,findings,mockupResults};
 await fs.writeFile(`${base}/research/BROWSER-EVIDENCE.json`,JSON.stringify(metadata,null,2));
 console.log(JSON.stringify(metadata,null,2));
}finally{await browser.close();}

async function check(page,label){return page.evaluate(label=>{
 const overflow=[...document.querySelectorAll('body *')].filter(e=>e.clientWidth>0&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&e.scrollWidth>e.clientWidth+1).map(e=>`${e.tagName}.${e.className}`);
 const hole=document.querySelector('.focus-ring')?.getBoundingClientRect(),bubble=document.querySelector('.guide-bubble')?.getBoundingClientRect();
 return {label,documentOverflow:document.documentElement.scrollWidth>innerWidth+1,overflow,dialogueTargetOverlap:!!(hole&&bubble&&hole.left<bubble.right&&hole.right>bubble.left&&hole.top<bubble.bottom&&hole.bottom>bubble.top),brokenImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src'))};
},label);}

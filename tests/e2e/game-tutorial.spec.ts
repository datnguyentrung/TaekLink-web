import { test, expect, type Page } from '@playwright/test';
async function fresh(page: Page) {
  await page.goto('/login');
  await page.evaluate(() => {
    const tenant = { tenantId:'audit', name:'Audit', path:'van-quan' };
    const ctx = { contextId:'audit', role:'STUDENT', displayName:'Test' };
    localStorage.setItem('taeklink.web.auth.tokens', JSON.stringify({ accessToken:'demo', refreshToken:'demo', isDemo:true }));
    localStorage.setItem('taeklink.web.auth.snapshot', JSON.stringify({ user:{id:'tutorial-test',phoneNumber:'0900000000'}, activeTenant:tenant,availableTenants:[tenant],activeContext:ctx,availableContexts:[ctx],requiresTenantSelection:false,requiresContextSelection:false }));
    localStorage.removeItem('tk_game_state_v2');
  });
  await page.goto('/game'); await expect(page.getByTestId('welcome-screen')).toBeVisible();
}
async function saved(page: Page) { return page.evaluate(() => JSON.parse(localStorage.getItem('tk_game_state_v2') ?? '{}')); }
async function noOverflow(page: Page) {
  const bad=await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')].filter(e=>e.clientWidth>0&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&e.scrollWidth>e.clientWidth+1).map(e=>`${e.tagName}.${String(e.className).slice(0,70)}: ${e.scrollWidth}/${e.clientWidth}`));
  expect(bad).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
}
async function guideReady(page: Page) { await expect(page.getByTestId('guide-overlay')).toHaveAttribute('data-guide-state','ready',{timeout:30000});
  await expect(page.getByTestId('guide-overlay')).not.toContainText('F62.'); }
for(const [width,height] of [[320,500],[375,812],[430,800],[320,568],[360,640],[360,800],[375,667],[390,844],[412,915],[430,932]]) {
 test(`complete real FTUE ${width}x${height}`,async({page},info)=>{
  const errors:string[]=[];page.on('pageerror',e=>{errors.push(e.message); console.log('PAGEERROR',e.message);});
  await page.setViewportSize({width,height});await fresh(page);
  await page.getByTestId('welcome-start-btn').click();
  await page.getByTestId('open-starter-gift-btn').click();
  await expect(page.getByTestId('starter-gift-continue')).toContainText('Lập đội nào!');
  await noOverflow(page);await page.screenshot({path:info.outputPath('starter.png')});
  expect((await saved(page)).wallet).toEqual({goldG:500,attendanceJ:0,cardFragments:2});
  await page.reload();await expect(page.getByTestId('starter-gift-continue')).toBeVisible();
  await page.getByTestId('starter-gift-continue').click();await guideReady(page);
  await page.getByRole('button',{name:'Chỉ huy',exact:true}).evaluate(el=>(el as HTMLElement).click());
  expect((await saved(page)).guide.coreStepId).toBe('F62.03');
  await expect(page.getByTestId('formation-screen')).toBeVisible();
  await page.getByTestId('formation-save-btn').evaluate(el=>(el as HTMLElement).click());
  expect((await saved(page)).guide.coreStepId).toBe('F62.03');
  await page.getByTestId('formation-slot-0').click();await guideReady(page);
  await page.getByTestId('pick-hero-H01').evaluate(el=>(el as HTMLElement).click());
  expect((await saved(page)).guide.coreStepId).toBe('F62.03');
  await noOverflow(page);await page.screenshot({path:info.outputPath('picker.png')});
  await page.getByTestId('pick-hero-H02').click();
  expect((await saved(page)).guide.coreStepId).toBe('F62.04');
  await page.reload();await guideReady(page);
  await expect(page.getByTestId('formation-slot-0')).toContainText('Thiết Sơn');
  await page.getByTestId('formation-slot-1').click();await guideReady(page);
  await page.getByTestId('pick-hero-H01').click();await guideReady(page);
  expect((await saved(page)).guide.coreStepId).toBe('F62.05');
  await noOverflow(page);await page.screenshot({path:info.outputPath('formation.png')});
  await page.getByTestId('formation-save-btn').click();await guideReady(page);
  for(const id of ['C05','C01','C04'])await page.locator(`[data-tutorial-anchor="deck.card.${id}"]`).click();
  expect((await saved(page)).guide.coreStepId).toBe('F62.07');
  await page.reload();await guideReady(page);
  await expect(page.locator('[data-card-id="C05"]')).toHaveAttribute('aria-pressed','true');
  await noOverflow(page);await page.screenshot({path:info.outputPath('deck.png')});
  await page.getByTestId('deck-save-btn').click();await guideReady(page);
  await page.getByTestId('battle-prep-start-btn').click();
  expect((await saved(page)).stamina).toBe(90);
  await guideReady(page);
  await page.locator('[data-tutorial-anchor="battle.pause"]').click();
  await expect(page.getByRole('button',{name:'Tiếp tục trận đấu',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Tiếp tục trận đấu',exact:true}).click();await guideReady(page);
  await page.locator('[data-tutorial-anchor="battle.hand.C01"]').click();
  await guideReady(page);
  await page.locator('[data-tutorial-anchor="battle.actor.CH"]').click();await guideReady(page);
  expect((await saved(page)).guide.coreStepId).toBe('F62.10');
  await noOverflow(page);await page.screenshot({path:info.outputPath('first-command.png')});
  await page.locator('[data-tutorial-anchor="battle.endTurn"]').click();
  await expect(page.getByTestId('guide-overlay')).toHaveCount(0);
  for(let i=0;i<12;i++){
    if(await page.getByTestId('tutorial-victory-reward').isVisible())break;
    const skip=page.getByRole('button',{name:'Bỏ qua ⏭',exact:true});
    if(await skip.isVisible())await skip.click();
    if(await page.getByTestId('tutorial-victory-reward').isVisible())break;
    const end=page.locator('[data-tutorial-anchor="battle.endTurn"]');
    await expect(end).toBeVisible();
    const card=page.locator('[data-tutorial-anchor="battle.hand.C01"]');
    if(await card.isEnabled()){
      await card.click();await page.locator('[data-tutorial-anchor="battle.actor.CH"]').click();
    }
    await end.click();
  }
  await expect(page.getByTestId('tutorial-victory-reward')).toBeVisible();
  const win=await saved(page);
  expect(win.lastBattleReceipt).toMatchObject({outcome:'WIN',stageNumber:1,firstClear:true,gainG:160,gainXp:10,rewardHeroes:['H03'],rewardCards:['C02']});
  expect(win.wallet.goldG).toBe(660);expect(win.profile.accountXp).toBe(10);expect(win.stamina).toBe(90);
  await noOverflow(page);await page.screenshot({path:info.outputPath('victory.png')});
  await page.reload();await expect(page.getByTestId('tutorial-victory-reward')).toBeVisible();
  expect((await saved(page)).wallet.goldG).toBe(660);
  await expect(page.getByTestId('quick-setup-open-btn')).toContainText('Xem đội');
  await page.getByTestId('quick-setup-open-btn').click();await guideReady(page);
  await page.getByTestId('quick-add-h03-btn').click();
  await page.getByTestId('quick-add-c02-btn').click();await guideReady(page);
  await noOverflow(page);await page.screenshot({path:info.outputPath('quick-setup.png')});
  await page.reload();await guideReady(page);
  await page.getByTestId('quick-save-deck4-btn').click();
  const final=await saved(page);expect(final.guide.coreState).toBe('DONE');expect(final.decks[0].cardIds).toHaveLength(4);expect(final.wallet.goldG).toBe(660);
  expect(final.formation.some((f:{unitId:string;slot:number})=>f.unitId==='H03'&&f.slot===3)).toBe(true);
  await noOverflow(page);expect(errors).toEqual([]);
  await page.reload();await page.locator('.game-shell').waitFor();
  await expect(page.getByTestId('victory-screen')).toHaveCount(0);
  await expect(page.getByTestId('tutorial-victory-reward')).toHaveCount(0);
  expect((await saved(page)).wallet.goldG).toBe(660);
 });
}

for (const [width,height] of [[320,500],[375,812],[430,800]]) {
 test(`large text, keyboard and missing-target recovery ${width}x${height}`,async({page},info)=>{
  await page.setViewportSize({width,height});await fresh(page);
  await page.getByTestId('welcome-start-btn').click();await page.getByTestId('open-starter-gift-btn').click();
  await expect(page.getByTestId('starter-gift-continue')).toContainText('Lập đội nào!');
  for(const scale of [1.5,2]){
   await page.evaluate(scale=>document.documentElement.style.fontSize=16*scale+'px',scale);
   await noOverflow(page);await page.screenshot({path:info.outputPath(`gift-text-${scale}.png`)});
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='16px');
  await page.getByTestId('starter-gift-continue').click();await guideReady(page);
  for(const scale of [1.5,2]){
   await page.evaluate(scale=>document.documentElement.style.fontSize=16*scale+'px',scale);
   await guideReady(page);await noOverflow(page);await page.screenshot({path:info.outputPath(`formation-text-${scale}.png`)});
  }
  await page.evaluate(()=>document.documentElement.style.fontSize='16px');
  await page.getByTestId('formation-slot-0').evaluate(el=>el.removeAttribute('data-tutorial-anchor'));
  await expect(page.getByTestId('guide-overlay')).toHaveAttribute('data-guide-state','waiting');
  await expect(page.locator('.tutorial-focus-ring')).toHaveCount(0);
  await page.getByTestId('formation-slot-0').evaluate(el=>el.setAttribute('data-tutorial-anchor','formation.slot0'));
  await guideReady(page);expect((await saved(page)).guide.coreStepId).toBe('F62.03');
  await page.getByRole('button',{name:'Để sau',exact:true}).click();
  await page.getByRole('button',{name:'Tiếp tục hướng dẫn',exact:true}).click();await guideReady(page);
  await page.getByTestId('formation-slot-0').evaluate(el => { const node=el as HTMLElement;node.style.transition='transform 300ms linear';node.style.transform='translateY(12px)'; });
  await page.waitForTimeout(150); // Inspect a moving target, not only the final CSS position.
  const alignment=await page.evaluate(()=>{
   const target=document.querySelector('[data-testid="formation-slot-0"]')!.getBoundingClientRect();
   const ring=document.querySelector('.tutorial-focus-ring')!.getBoundingClientRect();
   return Math.abs(target.top-(ring.top+4));
  });
  expect(alignment).toBeLessThanOrEqual(3);
  await page.getByTestId('formation-slot-0').evaluate(el=>{const node=el as HTMLElement;node.style.transition='none';node.style.transform='none';});
  await page.getByTestId('formation-slot-0').focus();await page.keyboard.press('Tab');
  await expect(page.getByRole('button',{name:'Để sau',exact:true})).toBeFocused();
  await page.getByTestId('guide-skip-btn').click();await expect(page.getByRole('dialog')).toBeVisible();
  await noOverflow(page);await page.getByRole('button',{name:'Tiếp tục học',exact:true}).click();await guideReady(page);
  expect((await saved(page)).guide.coreStepId).toBe('F62.03');
  await page.getByTestId('guide-skip-btn').click();await page.getByTestId('tutorial-confirm-skip').click();
  const result=await saved(page);expect(result.guide.coreState).toBe('SKIPPED');expect(result.stamina).toBe(100);expect(result.wallet.goldG).toBe(500);
  expect(result.lastBattleReceipt).toBeNull();
 });
}

for(const [width,height] of [[320,500],[375,812],[430,800]]) {
 test(`unowned cards, long effects and upgrade sheet fit ${width}x${height}`,async({page},info)=>{
  await page.setViewportSize({width,height});await fresh(page);
  await page.evaluate(()=>localStorage.setItem('tk_game_state_v2',JSON.stringify({schemaVersion:62,startVersion:'V62',guide:{coreState:'DONE',coreStepId:'F62.13',giftOpened:true},profile:{id:'layout-fixture',studentId:'layout',visualId:'P01',accountXp:0,accountLevel:1,highestStageCleared:8,tutorialCompleted:true,leaderboardOptIn:false},ownedCards:{C01:{level:1},C04:{level:1},C05:{level:1}},wallet:{goldG:500,attendanceJ:0,cardFragments:2}})));
  await page.reload();
  await page.locator('.game-shell').waitFor();
  await page.evaluate(async()=>{
   const url=performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/src/features/game/state/useGameStore.ts'))!;
   const {useGameStore}=await import(url);useGameStore.getState().navigate('U18_CARDS');
  });
  await expect(page.getByTestId('cards-screen')).toBeVisible();
  for(const scale of [1,1.5,2]) {
   await page.evaluate(scale=>document.documentElement.style.fontSize=16*scale+'px',scale);
   await page.getByRole('group',{name:'Lọc theo trạng thái sở hữu'}).getByRole('button',{name:/Chưa có/}).click();
   await noOverflow(page);await page.locator('[data-card-id="C36"]').click();
   await expect(page.getByTestId('card-inspector-locked')).toBeVisible();await noOverflow(page);
   await page.screenshot({path:info.outputPath(`unowned-${scale}.png`)});
   await page.getByRole('button',{name:'Đóng',exact:true}).click();
   await page.getByRole('group',{name:'Lọc theo trạng thái sở hữu'}).getByRole('button').first().click();
   await page.locator('[data-card-id="C01"]').click();await expect(page.getByRole('dialog')).toBeVisible();
   await noOverflow(page);await page.screenshot({path:info.outputPath(`upgrade-${scale}.png`)});
   await page.getByRole('button',{name:'Đóng',exact:true}).click();
  }
 });
}

test('valid V6.0 saves retain their 12-card deck instead of being forced into the three-card core',async({page})=>{
 await fresh(page);
 const ids=Array.from({length:12},(_,i)=>`C${String(i+1).padStart(2,'0')}`);
 await page.evaluate(ids=>localStorage.setItem('tk_game_state_v2',JSON.stringify({schemaVersion:60,startVersion:'V60',guide:{coreState:'ACTIVE',coreStepId:'F62.06'},profile:{id:'legacy',studentId:'legacy',visualId:'P01',accountXp:0,accountLevel:1,highestStageCleared:0,tutorialCompleted:false,leaderboardOptIn:false},ownedCards:Object.fromEntries(ids.map(id=>[id,{level:1}])),wallet:{goldG:9200,attendanceJ:20,cardFragments:40},decks:[{presetIndex:1,name:'Legacy',cardIds:ids}]})),ids);
 await page.reload();await page.locator('.game-shell').waitFor();
 await expect(page.getByTestId('guide-overlay')).toHaveCount(0);
 // Trigger an ordinary UI preference save to inspect the normalized snapshot.
 await page.getByRole('button',{name:'Cài đặt',exact:true}).click();
 const data=await saved(page);expect(data.guide.coreState).toBe('SKIPPED');expect(data.decks[0].cardIds).toEqual(ids);
 expect(data.wallet).toEqual({goldG:9200,attendanceJ:20,cardFragments:40});expect(Object.keys(data.ownedCards)).toHaveLength(12);
});

test('old S01 completion without a stored receipt resumes quick setup without granting rewards again',async({page})=>{
 await fresh(page);
 await page.evaluate(()=>localStorage.setItem('tk_game_state_v2',JSON.stringify({schemaVersion:62,startVersion:'V62',guide:{coreState:'ACTIVE',coreStepId:'F62.11',giftOpened:true},profile:{id:'old-s01',studentId:'old-s01',visualId:'P01',accountXp:10,accountLevel:1,highestStageCleared:1,tutorialCompleted:false,leaderboardOptIn:false},stageStars:{1:3},ownedCards:{C01:{level:1},C02:{level:1},C04:{level:1},C05:{level:1}},ownedHeroes:{H01:{level:1},H02:{level:1},H03:{level:1}},decks:[{presetIndex:1,name:'First',cardIds:['C01','C04','C05']}],wallet:{goldG:660,attendanceJ:0,cardFragments:2}})));
 await page.reload();await guideReady(page);await expect(page.getByTestId('quick-add-c02-btn')).toBeVisible();
 expect((await saved(page)).wallet.goldG).toBe(660);
 await page.getByTestId('quick-add-c02-btn').click();await page.getByTestId('quick-save-deck4-btn').click();
 expect((await saved(page)).guide.coreState).toBe('DONE');expect((await saved(page)).wallet.goldG).toBe(660);
});

test('game reduced-motion preference disables tutorial animations independently of OS preference',async({page})=>{
 await page.emulateMedia({reducedMotion:'no-preference'});await fresh(page);
 await page.getByTestId('welcome-start-btn').click();await page.getByTestId('open-starter-gift-btn').click();
 await page.evaluate(async()=>{
  const url=performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('/src/features/game/state/useGameStore.ts'))!;
  const {useGameStore}=await import(url);useGameStore.getState().setReducedMotion(true);
 });
 await expect.poll(()=>page.locator('.tutorial-reward-heroes article').first().evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
 await page.getByTestId('starter-gift-continue').click();await guideReady(page);
 await expect.poll(()=>page.locator('.tutorial-hand').evaluate(el=>getComputedStyle(el).animationName)).toBe('none');
});

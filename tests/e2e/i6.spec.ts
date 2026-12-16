import {setupApiMocks} from './game-v7-fixtures';
import { expect, test, type Page } from '@playwright/test';

async function checkNoHorizontalOverflow(page: Page) {
  const result = await page.evaluate(() => {
    const docOverflow =
      document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const overflowingElements = [...document.querySelectorAll<HTMLElement>('body *')]
      .filter((el) => {
        if (el.clientWidth <= 0 || el.getClientRects().length === 0) return false;
        const style = getComputedStyle(el);
        if (style.visibility === 'hidden') return false;
        // Recharts SVG containers can report svg inner width; check layout boxes
        if (el.tagName.toLowerCase() === 'svg' || el.closest('.recharts-wrapper')) return false;
        return el.scrollWidth > el.clientWidth + 1;
      })
      .map((el) => `${el.tagName}.${el.className}`);
    return { docOverflow, overflowingElements };
  });
  expect(result.docOverflow).toBe(false);
  expect(result.overflowingElements).toEqual([]);
}

for (const [width, height] of [
  [320, 500], [360,640], [430,932], [1280,900],
  [375, 812],
  [390, 844], [430, 800],
]) {
  test(`V7 camera hardware simulation no-overflow at ${width}x${height}`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    await setupApiMocks(page, true);
    await page.addInitScript(() => {
      const tracks: MediaStreamTrack[]=[];
      const stopped: MediaStreamTrack[]=[];
      Object.assign(window,{tracks,stopped});
      const stop=MediaStreamTrack.prototype.stop;
      MediaStreamTrack.prototype.stop=function(){
        stopped.push(this);
        return stop.call(this);
      };
      navigator.mediaDevices.getUserMedia=async ()=>{
        // Real local MediaStream, deterministic test pattern. No video leaves the browser.
        const canvas = document.createElement('canvas');
        canvas.width=320;
        canvas.height=240;
        const ctx=canvas.getContext('2d')!;
        const stream=canvas.captureStream(8);
        const tick=window.setInterval(()=>{
          if (!stream.active) return clearInterval(tick);
          ctx.fillStyle='#123456';
          ctx.fillRect(0,0,320,240);
          ctx.fillStyle='white';
          ctx.fillText(String(performance.now()),30,40);
        },125);
        tracks.push(...stream.getTracks());
        return stream;
      };
    });

    await page.addInitScript(() => {
      localStorage.setItem(
        'taeklink.web.auth.tokens',
        JSON.stringify({ accessToken: 'demo', refreshToken: 'demo', isDemo: true })
      );
      const tenant = { tenantId: 't1', name: 'Văn Quán', path: 'van-quan', code: 'VQ', status: 'ACTIVE' };
      const context = { userPersonId: 'up1', personId: 'stu-1', relationshipType: 'OWNER', personCode: 'HS01', displayName: 'HLV Test', gender: true };
      localStorage.setItem(
        'taeklink.web.auth.snapshot',
        JSON.stringify({
          user: { userId: 'u1', phoneNumber: '0900000000', status: 'ACTIVE', roles: ['ROLE_COACH'], permissions: ['attendance:confirm'] },
          activeTenant: tenant,
          availableTenants: [tenant],
          activeContext: context,
          availableContexts: [context],
          requiresTenantSelection: false,
          requiresContextSelection: false,
        })
      );
      localStorage.setItem(
        'tk_game_state_v2',
        JSON.stringify({
          schemaVersion: 62,
          wallet: { goldG: 500, attendanceJ: 3, cardFragments: 0 },
          guide: { coreState: 'DONE', coreStepId: 'F62.13' },
        })
      );
    });

    page.on('response', r => {
      if(r.url().includes('/motion/v1/')) console.log(r.status(),r.url(),r.headers()['content-type'],r.headers()['cache-control']);
    });
    await page.goto('/game');
    await expect(page.getByTestId('v7-lobby')).toBeVisible();

    // 1. Navigate to Missions List
    await page.getByRole('button', { name: 'Nhiệm vụ', exact: true }).click();
    await expect(page.getByTestId('missions-screen')).toBeVisible();
    await expect(page.getByTestId('standard-completed-count')).toHaveText('2/5');
    await expect(page.getByTestId('attendance-card')).toBeVisible();
    await checkNoHorizontalOverflow(page);
    await page.screenshot({ path: testInfo.outputPath(`missions-${width}.png`), fullPage: true });

    // 2. Mission detail and production camera with synthetic input
    await page.getByTestId('mission-slot-PHY_1').getByRole('button', { name: /Thực hiện|Tập thêm/ }).click();
    await expect(page.getByTestId('mission-detail-screen')).toBeVisible();
    await checkNoHorizontalOverflow(page);

    await page.getByTestId('start-motion-attempt-btn').click();
    await expect(page.getByTestId('mission-intro-start-btn')).toBeVisible();
    for (const font of [16,20]) {
      await page.evaluate(size=>document.documentElement.style.fontSize=size+'px',font);
      await page.screenshot({path:'test-results/i6/intro-'+width+'-'+font+'.png'});
      await checkNoHorizontalOverflow(page);
    }
    // Denied permission or unavailable model must recover without leaking a track.
    if(width===320 || width===375){
      if(width===320){
        await page.evaluate(()=>{
          const getStream=navigator.mediaDevices.getUserMedia;
          navigator.mediaDevices.getUserMedia=async options=>{
            navigator.mediaDevices.getUserMedia=getStream;
            throw new DOMException('Camera denied','NotAllowedError');
          };
        });
      } else {
        await page.route('**/motion/v1/pose.task', route=>route.abort(),{times:1});
      }
      await page.getByTestId('mission-intro-start-btn').click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect.poll(()=>page.evaluate(()=> (window as Window & {tracks:MediaStreamTrack[]}).tracks.length)).toBe(0);
    }
    const start=Date.now();
    if(width===320 || width===375) await page.getByRole('button',{name:'Thử lại'}).click();
    else
    await page.getByTestId('mission-intro-start-btn').click();
    await expect(page.getByTestId('mission-prep-view')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>Math.max(...[...document.querySelectorAll('video')].map(v=>v.currentTime))),{timeout:20000}).toBeGreaterThan(0);
    const playback=Date.now()-start;
    const launcher = page.getByTestId('motion-session-launcher');
    const samples = new Map<number,number>();
    await expect.poll(async () => {
      const {frameMs,inferenceMs}=await launcher.evaluate(el=>({...el.dataset}));
      if(frameMs && Number(inferenceMs)>0) samples.set(Number(frameMs),Number(inferenceMs));
      return samples.size;
    }, {intervals:[80,120,200],timeout:12000}).toBeGreaterThan(3);
    console.log(JSON.stringify({width,playback,elapsed:Date.now()-start,samples:[...samples]}));
    await page.screenshot({path:testInfo.outputPath('camera.png')});
    await checkNoHorizontalOverflow(page);
    if(width===360){
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
      });
    } else if(width===390){
      await page.getByRole('button',{name:/Chuyển sang Quiz/}).click();
    } else {
      await page.getByTestId('mission-prep-cancel-btn').click();
    }
    await expect.poll(()=>page.evaluate(()=>{
      const {tracks,stopped}=window as Window & {tracks:MediaStreamTrack[],stopped:MediaStreamTrack[]};
      return tracks.map(track=>[track.readyState,stopped.includes(track)]);
    })).toEqual([['ended',true]]);
  });
}


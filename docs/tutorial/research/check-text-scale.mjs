import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import sharp from 'sharp';
const base='docs/tutorial';
const browser=await chromium.launch({channel:'chrome',headless:true});
const results=[];
try {
 for(const scale of [1.5,2]){
  const page=await browser.newPage({viewport:{width:320,height:500},reducedMotion:'reduce'});
  await page.goto('http://127.0.0.1:4181/docs/tutorial/mockups/index.html');
  for(const scene of ['gift','formation','battle','unlock']){
   await page.evaluate(()=>document.querySelector('#text-scale-rules')?.remove());
   await page.selectOption('#scene-select',scene);
   if(scene==='gift')await page.getByRole('button',{name:'Mở quà',exact:true}).click();
   await page.evaluate(scale=>{
    document.querySelector('#text-scale-rules')?.remove();
    const rules=new Map();
    for(const el of document.querySelectorAll('.phone *')){
     if(!(el instanceof HTMLElement))continue;
     const selector='.phone '+el.tagName.toLowerCase()+[...el.classList].map(c=>'.'+CSS.escape(c)).join('');
     rules.set(selector,parseFloat(getComputedStyle(el).fontSize)*scale);
    }
    const style=document.createElement('style');style.id='text-scale-rules';
    style.textContent=[...rules].map(([selector,size])=>selector+'{font-size:'+size+'px!important}').join('\n');
    document.head.append(style);window.dispatchEvent(new Event('resize'));
   },scale);
   await page.waitForTimeout(100);
   const check=await page.evaluate(()=>{
    const r=e=>e?.getBoundingClientRect();const a=r(document.querySelector('.focus-ring')),b=r(document.querySelector('.guide-bubble'));const target=r(document.querySelector('[data-target="slot-0"]'));const coords=target?{target:target.toJSON(),ring:a?.toJSON()}:null;
    const node=document.querySelector('[data-target="slot-0"]');const hit=target?document.elementFromPoint(target.x+target.width/2,target.y+target.height/2):null;return {coords,targetCovered:!!(node&&hit&&!node.contains(hit)),overflow:[...document.querySelectorAll('.phone *')].filter(e=>e.clientWidth&&e.getClientRects().length&&e.scrollWidth>e.clientWidth+1).map(e=>e.className),overlap:!!(a&&b&&a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top),bubbleOutside:!!(b&&(b.top<0||b.bottom>innerHeight)),brokenImages:[...document.images].filter(i=>i.complete&&!i.naturalWidth).length};
   });
   await page.screenshot({path:`${base}/mockups/screenshots/text-${scale*100}-${scene}-320x500.png`,fullPage:true});
   results.push({scale,scene,...check});
  }
  await page.close();
 }
}finally{await browser.close();}
await fs.writeFile(`${base}/research/TEXT-SCALE-EVIDENCE.json`,JSON.stringify({method:'Computed font sizes multiplied by 1.5/2 at 320x500; desktop emulation, not native Android font settings or browser zoom.',results},null,2));
const files=['formation-375x812.png','reward-375x812.png','battle-375x812.png'];
const tiles=await Promise.all(files.map(f=>sharp(`${base}/mockups/screenshots/${f}`).resize({width:375}).png().toBuffer()));
const metas=await Promise.all(tiles.map(b=>sharp(b).metadata()));
await sharp({create:{width:1165,height:Math.max(...metas.map(m=>m.height))+40,channels:4,background:'#081118'}}).composite(tiles.map((input,i)=>({input,left:10+i*385,top:20}))).png().toFile(`${base}/mockups/OVERVIEW.png`);
console.log(JSON.stringify(results,null,2));

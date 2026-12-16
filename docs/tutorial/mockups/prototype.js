const $ = s => document.querySelector(s);
const world = $('#world');
const layer = $('#guide-layer');
const phone = $('.phone');
const assets = {
  bot:'/images/chibi/goat-chatbot.png',chest:'/items/CHEST_BRONZE.png',
  H02:'/character/h02_thiet_son/character.png',H01:'/character/h01_minh_phong/character.png',
  CH:'/character/p01_commander_male/character.png',H03:'/character/h03_thanh_van/character.png',
  C01:'/cards/C01_da_truoc.png',C04:'/cards/C04_thu_the.png',C05:'/cards/C05_hoi_suc.png',C02:'/cards/C02_da_vong_cau.png',
};
const names = {H02:'Thiết Sơn',H01:'Minh Phong',CH:'Chỉ huy',H03:'Thanh Vân',C01:'Đá trước',C04:'Thủ thế',C05:'Hồi sức',C02:'Đá vòng cầu'};
const icon = id => `<img src="${assets[id]}" alt="${names[id]||id}">`;
let scene = new URLSearchParams(location.search).get('scene') || 'gift';
let phase = 'closed';
let formation = ['','','CH',''];
let chosenSlot = 0;
let selectedCard = false;
let pendingFrame = 0;
let currentTarget = null;
const dock = () => `<nav class="dock" aria-label="Điều hướng game mẫu">${['Võ đường','Nhiệm vụ','Đội hình','Chiến dịch'].map((n,i)=>`<button data-action="dock" data-index="${i}"><svg viewBox="0 0 24 24"><path d="M4 19V9l8-6 8 6v10H4zM9 19v-7h6v7"/></svg>${n}</button>`).join('')}</nav>`;
const header = (name,detail) => `<header class="scene-header"><h2>${name}</h2><span>${detail}</span></header>`;
const resources = (gold='500',st='100',shards='2') => `<div class="resources"><div class="resource"><img src="/items/G_COIN.png" alt="Xu"><strong>${gold}</strong></div><div class="resource"><img src="/items/ST_STAMINA.png" alt="Thể lực"><strong>${st}</strong></div><div class="resource"><img src="/items/CARD_FRAGMENT.png" alt="Mảnh thẻ"><strong>×${shards}</strong></div></div>`;
function gift() {
  const opened = phase === 'opened';
  return `<div class="screen"><div class="content"><div class="reward-head"><div class="eyebrow">Hành trình võ sĩ bắt đầu</div><h1 class="hero-title">${opened?'Đồng đội đã sẵn sàng!':'Quà khởi đầu'}</h1></div>
    <div class="mascot-intro"><img src="${assets.bot}" alt="TBot"><p>${opened?'Thiết Sơn bảo vệ đội. Minh Phong cùng bạn ra đòn!':'Mở rương và gặp những người bạn đầu tiên nào!'}</p></div>
    ${!opened?`<div class="chest-stage"><button class="chest" data-action="open-gift" aria-label="Mở quà khởi đầu"><img src="${assets.chest}" alt="Rương khởi đầu"></button></div><p class="small-caption">Đồng hành, kỹ năng và hành trang đang chờ bạn.</p>`:
    `<div class="companions">${['H02','H01'].map(id=>`<article class="companion">${icon(id)}<h3>${names[id]}</h3><p>${id==='H02'?'Hộ vệ hàng trước':'Tấn công'}</p></article>`).join('')}</div>
    <div class="skills">${['C01','C04','C05'].map(id=>`<div class="skill">${icon(id)}<span>${names[id]}</span></div>`).join('')}</div>${resources()}<p class="receipt-note">Đây là hành trang khởi đầu của bạn.</p>`}</div>
    <footer class="footer"><button class="gold-button" data-action="${opened?'to-formation':'open-gift'}">${opened?'Lập đội nào!':'Mở quà'}</button>${!opened?'<button class="quiet-button" data-action="to-formation">Xem nhanh phần thưởng</button>':''}</footer></div>`;
}
function formationView() {
  const pick = phase==='pick0'||phase==='pick1';
  const complete = phase==='done';
  return `<div class="screen">${header('Đội hình',`${formation.filter(Boolean).length}/4 võ sĩ`)}<div class="formation-content"><p class="direction">HƯỚNG ĐỐI THỦ</p><div class="formation-mat">${[0,1].map(row=>`<div class="row-label">HÀNG ${row===0?'TRƯỚC':'SAU'}</div><div class="slots">${[row*2,row*2+1].map(i=>`<button class="slot ${formation[i]?'':'empty'}" data-action="slot" data-slot="${i}" data-target="slot-${i}" aria-label="Ô ${i+1}${formation[i]?', '+names[formation[i]]:''}">${formation[i]?icon(formation[i]):'<strong class="plus">+</strong>'}<span>${formation[i]?names[formation[i]]:'Ô '+(i+1)}</span></button>`).join('')}</div>`).join('')}</div>${complete?'<p class="success-message">Đội hình đã sẵn sàng.<br>Cùng chọn kỹ năng cho trận đầu nào!</p>':''}</div><div class="formation-controls"><button class="gold-button" data-action="save-formation" data-target="save">Lưu &amp; chọn thẻ</button></div>${dock()}
    ${pick?`<section class="picker" aria-label="Chọn đồng hành"><h3>Chọn võ sĩ cho Ô ${chosenSlot+1}</h3><div class="hero-choices">${['H02','H01'].map(id=>`<button class="hero-choice" data-action="hero" data-hero="${id}" data-target="pick-${id}">${icon(id)}<span>${names[id]}</span></button>`).join('')}</div></section>`:''}</div>`;
}
function battle() {
  return `<div class="screen">${header('Ải 1 · Mầm Gió','Vòng 1')}<div class="intent">Đối thủ đang nhắm hàng trước.</div><div class="arena"><button data-action="assign" data-target="actor-CH" aria-label="Chọn Chỉ huy">${icon('CH')}<span>Chỉ huy</span></button><div class="enemy"><img src="/campaign_enemies/ch01/S01_mam_gio/character.png" alt="Mầm Gió" onerror="this.style.visibility='hidden'"><span>Mầm Gió</span></div></div><div class="battle-bottom"><div class="energy">Năng lượng <strong>${phase==='end-turn'?'2':'3'}/3</strong></div><div class="battle-cards">${['C01','C04','C05'].map(id=>`<button class="battle-card ${selectedCard&&id==='C01'?'selected':''}" data-action="card" data-card="${id}" data-target="card-${id}">${icon(id)}<span>${names[id]}</span><span>${id==='C05'?2:1} NL</span></button>`).join('')}</div><button class="gold-button" data-action="end-turn" data-target="end-turn">Kết thúc lượt</button></div></div>`;
}
function unlock() {
  return `<div class="screen"><div class="content"><div class="reward-head"><p class="reward-crown">Chiến thắng đầu tiên</p><h1 class="hero-title">Người bạn mới!</h1><p class="subline">Thanh Vân và Đá vòng cầu đã gia nhập.</p></div><div class="chest-stage">${icon('H03')}</div><div class="skills"><div class="skill">${icon('H03')}<span>Thanh Vân · Hỗ trợ</span></div><div class="skill">${icon('C02')}<span>Đá vòng cầu</span></div><div class="skill"><img src="/items/G_COIN.png" alt="Xu"><span>+160 Xu · +10 XP</span></div></div><div class="mascot-intro"><img src="${assets.bot}" alt="TBot"><p>Thêm Đá vòng cầu để bộ bài đủ 4 thẻ nhé!</p></div><p class="receipt-note">Thưởng sau chiến thắng S01, không phải quà khởi đầu.</p></div><footer class="footer"><button class="gold-button" data-action="review-deck">Xem đội &amp; thẻ mới</button><button class="quiet-button" data-action="free">Để sau</button></footer></div>`;
}
function definition() {
  if(scene==='formation') {
    if(phase==='slot0')return {target:'slot-0',text:'Hàng trước bảo vệ đồng đội. Chạm vào ô này nhé!'};
    if(phase==='pick0')return {target:'pick-H02',text:'Chọn Thiết Sơn, Hộ vệ của đội!'};
    if(phase==='slot1')return {target:'slot-1',text:'Đặt Minh Phong cạnh Thiết Sơn nhé!'};
    if(phase==='pick1')return {target:'pick-H01',text:'Minh Phong tấn công giỏi. Chọn bạn ấy nào!'};
    if(phase==='save')return {target:'save',text:'Đội đã sẵn sàng. Lưu và chọn kỹ năng nào!'};
  }
  if(scene==='battle') {
    if(phase==='card')return {target:'card-C01',text:'Chọn Đá trước. Thẻ này dùng 1 năng lượng.'};
    if(phase==='actor')return {target:'actor-CH',text:'Chọn Chỉ huy để gán Đá trước nhé!'};
    if(phase==='end-turn')return {target:'end-turn',text:'Cho cả đội hành động nào!'};
  }
  return null;
}
function measure() {
  pendingFrame=0;const def=definition();currentTarget=def?.target||null;
  const el=def?world.querySelector(`[data-target="${def.target}"]`):null;
  if(!el||!el.isConnected||!el.getClientRects().length){layer.innerHTML='';return;}
  const frame=phone.getBoundingClientRect(),r=el.getBoundingClientRect();
  if(r.bottom<=frame.top||r.top>=frame.bottom||r.width===0||r.height===0){layer.innerHTML='';return;}
  const x=r.left-frame.left,y=r.top-frame.top,w=r.width,h=r.height,W=phone.clientWidth,H=phone.clientHeight;
  const text=def.text;const bw=Math.min(306,W-24);
  layer.innerHTML=`<svg class="mask" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><mask id="focus-hole"><rect width="${W}" height="${H}" fill="white"/><rect x="${x-4}" y="${y-4}" width="${w+8}" height="${h+8}" rx="13" fill="black"/></mask></defs><rect width="${W}" height="${H}" fill="#020a0f" opacity=".83" mask="url(#focus-hole)"/></svg><div class="focus-ring" style="left:${x-4}px;top:${y-4}px;width:${w+8}px;height:${h+8}px"></div><div class="guide-bubble" style="width:${bw}px" role="group" aria-label="Hướng dẫn của TBot"><div class="dialogue-main"><img src="${assets.bot}" alt="TBot"><div><h3>TBot</h3><p>${text}</p></div></div><div class="guide-actions"><button data-demo-allowed data-action="leave">Để sau</button><button data-demo-allowed data-action="leave">Bỏ qua</button></div></div><div class="tap-ripple"></div><svg class="hand" viewBox="0 0 42 52" aria-hidden="true"><path d="M14 25V7c0-6 7-6 7 0v15-4c0-5 7-5 7 0v5-2c0-4 7-4 7 0v8c0-4 6-3 6 2v8c0 9-6 12-14 12-7 0-10-3-13-9L6 31c-4-6 2-10 6-6l2 2" fill="#ffe4a1" stroke="#9f6b22" stroke-width="2"/></svg>`;
  const bubble=layer.querySelector('.guide-bubble');
  const spaceBelow=H-y-h-26,spaceAbove=y-26;
  const naturalHeight=bubble.offsetHeight;
  const below=naturalHeight<=spaceBelow || (naturalHeight>spaceAbove && spaceBelow>=spaceAbove);
  bubble.style.maxHeight=Math.max(80,below?spaceBelow:spaceAbove)+'px';
  const bh=bubble.offsetHeight;let by=below?y+h+16:y-bh-16;
  if(by<10)by=Math.max(10,H-bh-10);
  const bx=Math.max(12,Math.min(W-bw-12,x+w/2-bw/2));
  bubble.style.left=bx+'px';bubble.style.top=by+'px';bubble.classList.toggle('above',!below);
  bubble.style.setProperty('--arrow-x',Math.max(18,Math.min(bw-24,x+w/2-bx))+'px');
  const hand=layer.querySelector('.hand'),ripple=layer.querySelector('.tap-ripple');
  const hx=Math.min(W-41,x+w-19),hy=Math.max(3,Math.min(H-48,y+h-28));
  hand.style.left=hx+'px';hand.style.top=hy+'px';ripple.style.left=hx+'px';ripple.style.top=hy+'px';
}
function schedule(){if(!pendingFrame)pendingFrame=requestAnimationFrame(measure);}
function render(){world.innerHTML=scene==='gift'?gift():scene==='formation'?formationView():scene==='battle'?battle():unlock();phone.dataset.scene=scene;phone.dataset.phase=phase;schedule();}
function chooseScene(value){scene=value;phase=value==='formation'?'slot0':value==='battle'?'card':'closed';formation=['','','CH',''];selectedCard=false;$('#scene-select').value=value;render();}
// The prototype uses real DOM targets and capture guards. Production requires the domain guard described in the architecture.
phone.addEventListener('click',e=>{
 const button=e.target.closest('button');if(!button)return;
 const d=definition();if(d&&!button.hasAttribute('data-demo-allowed')&&button.dataset.target!==d.target){e.preventDefault();e.stopImmediatePropagation();return;}
},true);
phone.addEventListener('pointerdown',e=>{const d=definition();if(d&&!e.target.closest(`[data-target="${d.target}"],[data-demo-allowed]`)){e.preventDefault();e.stopImmediatePropagation();}},true);
phone.addEventListener('keydown',e=>{
 if(e.key==='Escape'){phase='done';render();return;}
 if(e.key==='Tab'&&definition()){
  const def=definition(),targets=[...phone.querySelectorAll(`[data-target="${def.target}"], [data-demo-allowed]`)];
  const i=targets.indexOf(document.activeElement);e.preventDefault();targets[(i+(e.shiftKey?-1:1)+targets.length)%targets.length]?.focus();
 }
},true);
phone.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;const action=b.dataset.action;
 if(action==='open-gift'){phase='opened';render();}
 if(action==='to-formation'){if(phase!=='opened'){phase='opened';render();}else chooseScene('formation');}
 if(action==='slot'){chosenSlot=Number(b.dataset.slot);phase=chosenSlot===0?'pick0':'pick1';render();}
 if(action==='hero'){formation[chosenSlot]=b.dataset.hero;phase=chosenSlot===0?'slot1':'save';render();}
 if(action==='save-formation'){phase='done';render();}
 if(action==='leave'){phase='done';render();}
 if(action==='card'){selectedCard=true;phase='actor';render();}
 if(action==='assign'){phase='end-turn';render();}
 if(action==='end-turn')chooseScene('unlock');
 if(action==='review-deck'){phase='closed';chooseScene('battle');}
});
$('#scene-select').addEventListener('change',e=>chooseScene(e.target.value));
new ResizeObserver(schedule).observe(phone);window.addEventListener('resize',schedule);window.addEventListener('scroll',schedule,true);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);world.addEventListener('load',schedule,true);
chooseScene(['gift','formation','battle','unlock'].includes(scene)?scene:'gift');

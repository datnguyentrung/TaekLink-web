import { useEffect, useState } from 'react';
import { CARDS_BY_ID, COMPANIONS_BY_ID } from '../catalog';
import { useGameStore, type BattleReceipt } from '../state/useGameStore';
import { TutorialControls } from './TutorialControls';

export function RewardCeremony({ kind, receipt, onContinue }: { kind: 'starter' | 'victory'; receipt?: BattleReceipt; onContinue: () => void }) {
  const revealed = useGameStore(s => kind === 'victory' || Boolean(s.guide.checkpoint?.giftRevealed));
  const reducedMotion = useGameStore(s => s.reducedMotion);
  const [revealDone, setReady] = useState(false);
  const ready = reducedMotion || revealDone;
  useEffect(() => {
    if (!revealed || reducedMotion) return;
    const id = window.setTimeout(() => setReady(true), kind === 'starter' ? 1100 : 1800);
    return () => window.clearTimeout(id);
  }, [revealed, reducedMotion, kind]);
  const heroes = kind === 'starter' ? ['H02', 'H01'] : receipt?.rewardHeroes ?? [];
  const cards = kind === 'starter' ? ['C01', 'C04', 'C05'] : receipt?.rewardCards ?? [];
  const reveal = () => { useGameStore.getState().revealStarterGift(); setReady(reducedMotion); };
  return <section className={`tutorial-reward tutorial-reward--${kind} ${revealed ? 'is-revealed' : ''}`} data-reduced-motion={reducedMotion || undefined} data-testid={kind === 'starter' ? 'starter-gift-panel' : 'tutorial-victory-reward'}>
    <div className="tutorial-reward-body">
      <div className="tutorial-eyebrow">{kind === 'starter' ? 'Hành trình võ sĩ bắt đầu' : 'Chiến thắng đầu tiên'}</div>
      <h1>{kind === 'starter' ? revealed ? 'Đồng đội đã sẵn sàng!' : 'Quà khởi đầu' : 'Người bạn mới!'}</h1>
      <div className="tutorial-mascot"><img src="/images/chibi/goat-chatbot.png" alt="TBot" /><p>{kind === 'starter' ? revealed ? 'Thiết Sơn bảo vệ đội. Minh Phong cùng bạn ra đòn!' : 'Mở rương và gặp những người bạn đầu tiên nào!' : 'Thanh Vân và Đá vòng cầu đã gia nhập. Cùng chuẩn bị bộ bài cho ải tiếp nhé!'}</p></div>
      {!revealed ? <button type="button" className="tutorial-chest" onClick={reveal} aria-label="Mở rương khởi đầu"><img src="/items/CHEST_BRONZE.png" alt="Rương khởi đầu" /></button> : <>
        <div className="tutorial-reward-heroes">{heroes.map(id => { const hero = COMPANIONS_BY_ID.get(id); return hero && <article key={id}><img src={`/character/${hero.assetDir}/character.png`} alt={hero.name} /><h2>{hero.name}</h2><p>{id === 'H02' ? 'Hộ vệ hàng trước' : id === 'H01' ? 'Tấn công' : 'Hồi máu cuối vòng'}</p></article>; })}</div>
        <div className="tutorial-reward-cards">{cards.map(id => { const card = CARDS_BY_ID.get(id); return card && <article key={id}><img src={card.artPath} alt="" /><span>{card.name}</span></article>; })}</div>
        <div className="tutorial-resources">
          <div><img src="/items/G_COIN.png" alt="Xu" /><strong>{kind === 'starter' ? '500' : `+${receipt?.gainG ?? 0}`}</strong></div>
          {kind === 'starter' ? <><div><img src="/items/ST_STAMINA.png" alt="Thể lực" /><strong>100</strong></div><div><img src="/items/CARD_FRAGMENT.png" alt="Mảnh thẻ" /><strong>×2</strong></div></> : <><div><strong>+{receipt?.gainXp ?? 0} XP</strong></div>{Boolean(receipt?.gainFragments) && <div><img src="/items/CARD_FRAGMENT.png" alt="Mảnh thẻ" /><strong>+{receipt?.gainFragments}</strong></div>}</>}
        </div>
        <p className="tutorial-reward-note">{kind === 'starter' ? 'Hành trang khởi đầu của bạn.' : 'Phần thưởng đã được lưu. Không nhận lại khi xem lại.'}</p>
      </>}
    </div>
    <footer className="tutorial-reward-footer">
      <button type="button" className="rpg-btn-primary" data-testid={revealed ? kind === 'starter' ? 'starter-gift-continue' : 'quick-setup-open-btn' : 'open-starter-gift-btn'} onClick={() => !revealed ? reveal() : !ready ? setReady(true) : onContinue()}>{!revealed ? 'Mở quà' : !ready ? 'Xem ngay' : kind === 'starter' ? 'Lập đội nào!' : 'Xem đội & thẻ mới'}</button>
      <TutorialControls />
    </footer>
  </section>;
}

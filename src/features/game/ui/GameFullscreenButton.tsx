import { useState } from 'react';
import { useGameImmersive } from '../immersive/useGameImmersive';
import { GameBottomSheet } from './GameBottomSheet';

export function GameFullscreenButton() {
  const { capabilities, isFullscreen, toggleFullscreen } = useGameImmersive();
  const [showHelp, setShowHelp] = useState(false);

  const handleClick = async () => {
    if (capabilities.isIOSWebKit) {
      setShowHelp(true);
      return;
    }
    await toggleFullscreen();
  };

  const label = isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-600 bg-slate-900/90 text-slate-200"
        aria-label={label}
        aria-pressed={isFullscreen}
        title={label}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {isFullscreen ? (
            <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
          ) : (
            <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
          )}
        </svg>
      </button>
      {capabilities.isIOSWebKit && <GameBottomSheet
        open={showHelp}
        onClose={() => setShowHelp(false)}
        title="Chơi toàn màn hình"
        variant="dialog"
        preserveBackground
        sheetClassName="rpg-ios-fullscreen-guide"
        footer={(
          <button type="button" className="rpg-ios-fullscreen-done" onClick={() => setShowHelp(false)}>Đã hiểu, quay lại game</button>
        )}
      >
          <div className="rpg-ios-fullscreen-content">
            <div className="rpg-ios-fullscreen-emblem" aria-hidden="true">
              <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M9 15l6-6m-6 0h6v6" />
              </svg>
            </div>
            <h4>Thêm không gian.<br />Thỏa sức ra đòn.</h4>
            <p className="rpg-ios-fullscreen-intro">Chọn cách chơi phù hợp trên iPhone.</p>
            <section className="rpg-ios-fullscreen-option" aria-label="Ẩn tạm thanh địa chỉ">
              <h5><span aria-hidden="true">↑</span> Vuốt lên, chơi ngay</h5>
              <p>Đóng hướng dẫn, rồi <strong>vuốt nhẹ lên trên thanh game</strong> để thu gọn thanh địa chỉ. Thanh địa chỉ có thể hiện lại khi vuốt xuống.</p>
            </section>
            <section className="rpg-ios-fullscreen-option" aria-label="Mở ứng dụng PWA">
              <h5><span aria-hidden="true">⌂</span> Mở như ứng dụng (PWA)</h5>
              <p>Thiết lập một lần để mở game không có thanh địa chỉ.</p>
            <ol className="rpg-ios-fullscreen-steps">
              <li><span aria-hidden="true">1</span><p>Trong Safari, mở menu <strong>Chia sẻ</strong>.</p></li>
              <li><span aria-hidden="true">2</span><p>Chọn <strong>Thêm vào Màn hình chính</strong>. Bật <strong>Mở dưới dạng ứng dụng web</strong> nếu có, rồi nhấn <strong>Thêm</strong>.</p></li>
              <li><span aria-hidden="true">3</span><p>Mở lại game bằng <strong>biểu tượng TaekLink</strong> vừa thêm.</p></li>
            </ol>
            </section>
          </div>
      </GameBottomSheet>}
    </>
  );
}

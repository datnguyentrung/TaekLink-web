import { useState } from 'react';
import { useGameStore } from '../state/useGameStore';
import { GameBottomSheet } from '../ui/GameBottomSheet';

export function TutorialSkipButton() {
  const [confirm, setConfirm] = useState(false);
  const replaying = useGameStore(s => Boolean(s.tutorialReplayBackup));
  return <>
    <button type="button" className="tutorial-skip-button" data-tutorial-control data-testid="guide-skip-btn" onClick={() => setConfirm(true)}>Bỏ qua hướng dẫn</button>
    <GameBottomSheet open={confirm} onClose={() => setConfirm(false)} title="Bỏ qua hướng dẫn?" variant="dialog" tutorialControl>
      <div className="space-y-3 text-sm">
        <p>{replaying ? 'Kết thúc buổi tập và trở về tiến trình thật của bạn?' : 'Dùng đội Thiết Sơn, Minh Phong và Chỉ huy cùng bộ bài gợi ý miễn phí? Không tự bắt đầu hay hoàn thành trận đấu.'}</p>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className="rpg-btn-secondary min-h-[44px]" onClick={() => setConfirm(false)}>Tiếp tục học</button>
          <button type="button" data-testid="tutorial-confirm-skip" className="rpg-btn-primary min-h-[44px]" onClick={() => { useGameStore.getState().skipCoreTutorial(); setConfirm(false); }}>Xác nhận bỏ qua</button>
        </div>
      </div>
    </GameBottomSheet>
  </>;
}
export function TutorialControls() {
  return <div className="tutorial-controls" data-tutorial-control>
    <button type="button" onClick={() => useGameStore.getState().deferCoreTutorial()}>Để sau</button>
    <TutorialSkipButton />
  </div>;
}

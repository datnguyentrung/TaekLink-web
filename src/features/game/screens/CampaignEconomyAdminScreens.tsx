import { useState } from 'react';
import { gameAudio } from '../audio/GameAudioDirector';
import { SubScreenHeader } from '../components/SubScreenHeader';
import { GameAccountActions } from '../components/GameAccountActions';
import { useGameStore } from '../state/useGameStore';
import { useGameImmersive } from '../immersive/useGameImmersive';

export function SettingsParentAdminScreen({ mode }: { mode: 'SETTINGS' | 'PLAYTIME' | 'PARENT' | 'ADMIN' }) {
  const { qualityTier, setQualityTier, reducedMotion, setReducedMotion, autoBasicEnabled, setAutoBasicEnabled, policy, gameplayUsedSec, screenUsedSec, updateParentPolicy, featureFlags, toggleFeatureFlag, navigate, adventureResetTutorials } = useGameStore();
  const [audioMuted, setAudioMuted] = useState(gameAudio.getSettings().muted);
  const [savedNotice, setSavedNotice] = useState(false);
  const [tutorialResetNotice, setTutorialResetNotice] = useState(false);

  if (mode === 'PLAYTIME') {
    const playLimitMin = Math.floor(policy.dailyGameplayLimitSec / 60);
    const screenLimitMin = Math.floor(policy.dailyScreenLimitSec / 60);
    const playUsedMin = Math.floor(gameplayUsedSec / 60);
    const screenUsedMin = Math.floor(screenUsedSec / 60);
    const playRemain = Math.max(0, playLimitMin - playUsedMin);
    const screenRemain = Math.max(0, screenLimitMin - screenUsedMin);

    return (
      <div className="space-y-3" data-testid="playtime-screen">
        <SubScreenHeader title="Giới hạn thời gian chơi" fallback="U43_SETTINGS" />
        <div className="rpg-hud-bar space-y-3 p-3.5 text-xs">
          <div>
            <div className="flex justify-between font-bold">
              <span>Thời gian chơi trận hôm nay</span>
              <span className="text-emerald-300">Còn {playRemain}/{playLimitMin} phút</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, (playRemain / Math.max(1, playLimitMin)) * 100)}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between font-bold">
              <span>Tổng thời gian mở màn hình game</span>
              <span className="text-amber-300">Còn {screenRemain}/{screenLimitMin} phút</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (screenRemain / Math.max(1, screenLimitMin)) * 100)}%` }} />
            </div>
          </div>
          <p className="text-[11px] text-slate-300">
            Thời lượng được đặt lại lúc 00:00 mỗi ngày. Phụ huynh có thể điều chỉnh trong mục Bảng điều khiển Phụ huynh.
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'SETTINGS') {
    const { capabilities, isFullscreen, toolbarState, toggleFullscreen } = useGameImmersive();
    const TIER_LABELS: Record<'HIGH' | 'NORMAL' | 'LOW' | 'STATIC', string> = {
      HIGH: 'Cao',
      NORMAL: 'Chuẩn',
      LOW: 'Nhẹ',
      STATIC: 'Tĩnh',
    };
    return (
      <div className="space-y-3" data-testid="settings-screen">
        <SubScreenHeader title="Cài đặt & Trợ năng" fallback="U04_HUB" />
        <div className="space-y-2 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Tắt âm thanh</span>
            <input type="checkbox" checked={audioMuted} onChange={(e) => { setAudioMuted(e.target.checked); gameAudio.updateSettings({ muted: e.target.checked }); }} className="h-5 w-5" />
          </label>
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Giảm chuyển động</span>
            <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} className="h-5 w-5" />
          </label>
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Tự đánh cơ bản trong Boss Arena</span>
            <input
              type="checkbox"
              data-testid="settings-auto-basic-toggle"
              checked={autoBasicEnabled}
              onChange={(e) => setAutoBasicEnabled(e.target.checked)}
              className="h-5 w-5"
            />
          </label>
          <div className="pt-1">
            <div className="mb-1 font-bold">Chất lượng đồ họa</div>
            <div className="grid grid-cols-4 gap-1.5">
              {(['HIGH', 'NORMAL', 'LOW', 'STATIC'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setQualityTier(t)} className={`min-h-[44px] rounded-lg border font-bold ${qualityTier === t ? 'border-amber-400 bg-amber-500/20 text-amber-200' : 'border-slate-700 bg-slate-900'}`}>
                  {TIER_LABELS[t]}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              Chọn &ldquo;Nhẹ&rdquo; hoặc &ldquo;Tĩnh&rdquo; để tiết kiệm pin và mượt hơn trên máy cấu hình thấp.
            </p>
          </div>
          <div className="border-t border-slate-800 pt-2">
            <div className="flex min-w-0 flex-col items-stretch gap-2">
              <div className="min-w-0">
                <div className="font-bold text-slate-100">Thanh trình duyệt</div>
                <div className="text-[11px] text-slate-400">
                  {capabilities.supportsFullscreen && capabilities.strategy !== 'SAFE_VIEWPORT_ONLY'
                    ? isFullscreen
                      ? 'Đang ẩn thanh trình duyệt. Bạn có thể hiện lại bằng nút bên dưới.'
                      : 'Ẩn thanh trình duyệt bằng chế độ toàn màn hình để có thêm không gian chơi.'
                    : capabilities.isIOSWebKit
                      ? `Vuốt nhẹ màn hình để thu gọn thanh Safari (${toolbarState === 'COLLAPSED' ? 'đã thu gọn' : 'tự động thích ứng'}).`
                      : 'Tự động thích ứng theo khung nhìn trình duyệt.'}
                </div>
              </div>
              {capabilities.supportsFullscreen && capabilities.strategy !== 'SAFE_VIEWPORT_ONLY' && (
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  aria-label={isFullscreen ? 'Hiện thanh trình duyệt' : 'Ẩn thanh trình duyệt'}
                  aria-pressed={isFullscreen}
                  className="rpg-btn-secondary min-h-[44px] w-full whitespace-normal break-words px-3 py-2 text-xs"
                >
                  {isFullscreen ? 'Hiện thanh trình duyệt' : 'Ẩn thanh trình duyệt'}
                </button>
              )}
            </div>
          </div>
          <div className="border-t border-slate-800 pt-2">
            <div className="flex min-w-0 flex-col items-stretch gap-2">
              <div className="min-w-0">
                <div className="font-bold text-slate-100">Hướng dẫn chơi</div>
                <div className="text-[11px] text-slate-400">
                  Đặt lại hướng dẫn Leo tháp và Đánh Boss để xem lại khi vào trận.
                </div>
              </div>
              <button
                type="button"
                data-testid="settings-replay-tutorial-btn"
                onClick={() => {
                  gameAudio.playCue('UI_TAP');
                  void adventureResetTutorials();
                  setTutorialResetNotice(true);
                }}
                className="rpg-btn-secondary min-h-[44px] w-full whitespace-normal break-words px-3 py-2 text-xs"
              >
                Chơi lại hướng dẫn
              </button>
              {tutorialResetNotice && (
                <p data-testid="settings-replay-tutorial-notice" className="text-[11px] text-emerald-300">
                  Đã bật lại hướng dẫn! Hướng dẫn Leo tháp và Đánh Boss sẽ tự động hiện khi bạn vào lại từng chế độ.
                </p>
              )}
            </div>
          </div>
        </div>
        <button type="button" onClick={() => navigate('U44_PLAYTIME_LIMIT')} className="min-h-[44px] w-full rounded-xl bg-slate-800 text-xs font-bold">
          Xem giới hạn thời gian chơi ({Math.floor(policy.dailyGameplayLimitSec / 60)}/{Math.floor(policy.dailyScreenLimitSec / 60)} phút)
        </button>
        <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
          <button type="button" onClick={() => navigate('U46_PARENT_DASHBOARD')} className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 font-semibold text-slate-200">
            🛡️ Phụ huynh
          </button>
          <button type="button" onClick={() => navigate('U48_ADMIN')} className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 font-semibold text-slate-200">
            ⚙️ Quản trị
          </button>
        </div>
        <GameAccountActions />
      </div>
    );
  }

  if (mode === 'PARENT') {
    const playLimitMin = Math.floor(policy.dailyGameplayLimitSec / 60);
    const screenLimitMin = Math.floor(policy.dailyScreenLimitSec / 60);
    return (
      <div className="space-y-3" data-testid="parent-dashboard">
        <SubScreenHeader title="Bảng điều khiển Phụ huynh" fallback="U43_SETTINGS" />
        <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 text-xs">
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Cho phép chơi Game</span>
            <input type="checkbox" checked={policy.gameEnabled} onChange={(e) => { updateParentPolicy({ gameEnabled: e.target.checked }); setSavedNotice(true); }} className="h-5 w-5" />
          </label>
          <label className="flex min-h-[44px] items-center justify-between">
            <span>Đồng ý Camera AI (Vận động tại nhà)</span>
            <input type="checkbox" checked={policy.cameraConsentGranted} onChange={(e) => { updateParentPolicy({ cameraConsentGranted: e.target.checked }); setSavedNotice(true); }} className="h-5 w-5" />
          </label>
          <div>
            <div className="flex justify-between font-semibold">
              <span>Giới hạn gameplay/ngày (tối đa 20 phút)</span>
              <strong className="text-amber-300">{playLimitMin} phút</strong>
            </div>
            <input
              type="range"
              min={5}
              max={20}
              step={5}
              value={playLimitMin}
              onChange={(e) => { updateParentPolicy({ dailyGameplayLimitSec: Number(e.target.value) * 60 }); setSavedNotice(true); }}
              className="mt-1 w-full accent-amber-500"
            />
          </div>
          <div>
            <div className="flex justify-between font-semibold">
              <span>Giới hạn màn hình/ngày (tối đa 30 phút)</span>
              <strong className="text-amber-300">{screenLimitMin} phút</strong>
            </div>
            <input
              type="range"
              min={10}
              max={30}
              step={5}
              value={screenLimitMin}
              onChange={(e) => { updateParentPolicy({ dailyScreenLimitSec: Number(e.target.value) * 60 }); setSavedNotice(true); }}
              className="mt-1 w-full accent-amber-500"
            />
          </div>
          {savedNotice && (
            <div className="rounded-lg bg-emerald-950/70 px-3 py-1.5 text-center font-semibold text-emerald-300">
              ✓ Đã lưu thiết lập phụ huynh
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="admin-console">
      <SubScreenHeader title="Quản trị hệ thống" fallback="U43_SETTINGS" />
      <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-800/60 p-3 text-xs">
        {(['aiCameraEnabled'] as const).map((k) => (
          <label key={k} className="flex min-h-[44px] items-center justify-between">
            <span>Camera AI trong nhiệm vụ vận động</span>
            <input type="checkbox" checked={featureFlags[k]} onChange={(e) => toggleFeatureFlag(k, e.target.checked)} className="h-5 w-5" />
          </label>
        ))}
      </div>
    </div>
  );
}

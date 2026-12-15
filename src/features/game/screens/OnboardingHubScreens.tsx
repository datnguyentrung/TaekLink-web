import { useGameStore } from '../state/useGameStore';
import { V7LobbyScreen } from '../v7/screens/V7LobbyScreen';

export function WelcomeScreen() {
  return <V7LobbyScreen />;
}

export function TutorialScreen() {
  return <V7LobbyScreen />;
}

export function GameHubScreen() {
  return <V7LobbyScreen />;
}

export function ConsentScreen() {
  const { policy, updateParentPolicy, navigate } = useGameStore();
  return (
    <div className="space-y-4 py-2">
      <h2 className="text-lg font-extrabold">Quyền riêng tư &amp; Phụ huynh</h2>
      <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-800/70 p-4 text-xs text-slate-200">
        <p>• Game hoàn toàn miễn phí, không nạp tiền thật, không quảng cáo.</p>
        <p>• AI Camera mặc định <strong>TẮT</strong>. Khi chưa bật, em làm Quiz kiến thức để nhận đủ thưởng ngày.</p>
        <label className="flex min-h-[44px] items-center justify-between rounded-xl bg-slate-900 px-3 py-2">
          <span>Cho phép Camera AI vận động (Phụ huynh duyệt)</span>
          <input
            type="checkbox"
            checked={policy.cameraConsentGranted}
            onChange={(e) => updateParentPolicy({ cameraConsentGranted: e.target.checked })}
            className="h-5 w-5 accent-amber-500"
          />
        </label>
      </div>
      <button
        type="button"
        onClick={() => navigate('U04_HUB')}
        className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-bold text-slate-950"
      >
        Về Võ Đường
      </button>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { SubScreenHeader } from '../../components/SubScreenHeader';
import { useGameStore } from '../../state/useGameStore';
import { createIdempotencyKey } from '../api/game-mission.api';

const COACH_ROLES = new Set([
  'ROLE_COACH',
  'ROLE_HEAD_COACH',
  'ROLE_ASSISTANT',
  'ROLE_MANAGER_SENIOR',
  'SYSTEM_ADMIN',
  'SUPER_ADMIN',
]);

export function CoachAttendanceScreen() {
  const user = useAuthStore((s) => s.user);
  const { adventureMissionLoading, adventureAttendanceHistory, adventureConfirmAttendance, navigate } = useGameStore();

  const isCoach =
    Boolean(user?.roles?.some((r) => COACH_ROLES.has(r))) ||
    Boolean(user?.permissions?.includes('attendance:confirm')) ||
    Boolean(user?.permissions?.includes('game:attendance:confirm'));

  const [studentId, setStudentId] = useState('');
  const [classSessionId, setClassSessionId] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  if (!isCoach) {
    return (
      <div className="min-w-0 space-y-3" data-testid="coach-attendance-denied">
        <SubScreenHeader title="Xác nhận điểm danh (HLV)" fallback="U05_MISSIONS" />
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/50 bg-rose-950/70 p-4 text-xs text-rose-200 space-y-2"
        >
          <div className="font-extrabold">Không có quyền truy cập</div>
          <p>
            Chức năng xác nhận điểm danh chỉ dành cho Huấn luyện viên hoặc Quản lý võ đường. Võ sinh
            không thể tự xác nhận điểm danh.
          </p>
          <button
            type="button"
            onClick={() => navigate('U05_MISSIONS')}
            className="min-h-[40px] rounded-xl border border-rose-400/50 px-3 font-bold"
          >
            Quay lại Nhiệm vụ
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sId = studentId.trim();
    const cId = classSessionId.trim();
    if (!sId || !cId) {
      setFormError('Vui lòng nhập đầy đủ Mã võ sinh và Mã buổi tập (classSessionId).');
      return;
    }
    setFormError(null);
    const res = await adventureConfirmAttendance({
      studentId: sId,
      classSessionId: cId,
      note: note.trim() || undefined,
      idempotencyKey: createIdempotencyKey(`att:${sId}:${cId}`),
    });
    if (res?.confirmed) {
      setStudentId('');
      setNote('');
    }
  };

  return (
    <div className="min-w-0 space-y-3 pb-24" data-testid="coach-attendance-screen">
      <SubScreenHeader title="HLV Xác nhận điểm danh" fallback="U05_MISSIONS" />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl border border-slate-700 bg-slate-900/85 p-3.5 space-y-3 text-xs"
      >
        <div className="font-extrabold uppercase tracking-wider text-emerald-300">
          Xác nhận có mặt theo buổi tập
        </div>

        <div className="space-y-1">
          <label htmlFor="att-student-id" className="block font-bold text-slate-200">
            Mã võ sinh (studentId)
          </label>
          <input
            id="att-student-id"
            data-testid="coach-att-student-input"
            type="text"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
            placeholder="Ví dụ: student-uuid-01"
            className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="att-session-id" className="block font-bold text-slate-200">
            Mã buổi học (classSessionId)
          </label>
          <input
            id="att-session-id"
            data-testid="coach-att-session-input"
            type="text"
            value={classSessionId}
            onChange={(e) => setClassSessionId(e.target.value)}
            placeholder="Ví dụ: session-2026-12-16-pm"
            className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          />
        </div>

        <div className="space-y-1">
          <label htmlFor="att-note" className="block font-bold text-slate-200">
            Ghi chú (tùy chọn)
          </label>
          <input
            id="att-note"
            data-testid="coach-att-note-input"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Thái độ tập luyện tốt"
            className="min-h-[44px] w-full min-w-0 rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
          />
        </div>

        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/50 bg-rose-950/70 p-2.5 text-rose-200"
          >
            {formError}
          </div>
        )}

        <button
          type="submit"
          disabled={adventureMissionLoading}
          data-testid="coach-att-submit-btn"
          className="min-h-[48px] w-full rounded-xl bg-emerald-500 font-extrabold text-slate-950 disabled:opacity-50"
        >
          {adventureMissionLoading ? 'Đang xác nhận...' : 'Xác nhận điểm danh'}
        </button>
      </form>

      {/* Confirmation History */}
      <section className="space-y-2" aria-label="Lịch sử xác nhận điểm danh">
        <div className="px-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
          Lịch sử xác nhận trong phiên ({adventureAttendanceHistory.length})
        </div>
        {adventureAttendanceHistory.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-center text-xs text-slate-400">
            Chưa có lượt xác nhận nào trong phiên làm việc này.
          </div>
        ) : (
          <div className="space-y-2">
            {adventureAttendanceHistory.map((item) => (
              <div
                key={item.claim.claimId}
                data-testid="coach-att-history-item"
                className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-1 font-bold text-white">
                  <span className="break-all">Võ sinh: {item.studentId}</span>
                  <span className="text-emerald-300">
                    +{item.claim.coinsDelta} G · +{item.claim.expDelta} XP
                  </span>
                </div>
                <div className="break-words text-[11px] text-slate-300">
                  Buổi học: {item.classSessionId}
                  {item.note ? ` · ${item.note}` : ''}
                </div>
                <div className="text-[10px] text-slate-400">
                  {new Date(item.confirmedAt).toLocaleString('vi-VN')}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

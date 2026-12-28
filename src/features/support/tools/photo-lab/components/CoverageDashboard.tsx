import type { DatasetCoverageStats } from '../auto/types';
import styles from '../styles/photoLab.module.scss';

interface CoverageDashboardProps {
  stats: DatasetCoverageStats;
}

export function CoverageDashboard({ stats }: CoverageDashboardProps) {
  return (
    <section className={styles.coverageSection} data-testid="coverage-dashboard">
      <div className={styles.sectionHeader}>
        <h3 className={styles.sectionTitle}>Thống kê chất lượng &amp; độ phủ dataset (đếm theo event_id)</h3>
        <span className={styles.coverageMeta}>
          Đã xác nhận: <strong>{Math.round(stats.verifiedRatio * 100)}%</strong> · Thiếu landmark:{' '}
          <strong>{Math.round(stats.missingLandmarkRatio * 100)}%</strong>
        </span>
      </div>

      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Video</span>
          <strong className={styles.kpiValue}>{stats.videoCount}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Subject</span>
          <strong className={styles.kpiValue}>{stats.subjectCount}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Mẫu (Seq)</span>
          <strong className={styles.kpiValue}>{stats.sampleCount}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Frame</span>
          <strong className={styles.kpiValue}>{stats.frameCount}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Technique Event</span>
          <strong className={styles.kpiValue}>{stats.eventCount}</strong>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Đã duyệt / Cần duyệt</span>
          <strong className={styles.kpiValue}>
            {stats.verifiedEventCount} / {stats.needsReviewEventCount}
          </strong>
        </div>
      </div>

      <div className={styles.distRow}>
        <div className={styles.distBox}>
          <span className={styles.distTitle}>Phân bố bên (LEFT / RIGHT)</span>
          <div className={styles.distPills}>
            <span className={styles.pillInfo}>LEFT: {stats.sideDistribution.LEFT}</span>
            <span className={styles.pillInfo}>RIGHT: {stats.sideDistribution.RIGHT}</span>
            <span className={styles.pillMuted}>BOTH: {stats.sideDistribution.BOTH}</span>
            <span className={styles.pillMuted}>NONE: {stats.sideDistribution.NONE}</span>
          </div>
        </div>
        <div className={styles.distBox}>
          <span className={styles.distTitle}>Phân bố Phase (frame)</span>
          <div className={styles.distPills}>
            <span className={styles.pillMuted}>START: {stats.phaseDistribution.START}</span>
            <span className={styles.pillMuted}>EXECUTING: {stats.phaseDistribution.EXECUTING}</span>
            <span className={styles.pillMuted}>END: {stats.phaseDistribution.END}</span>
          </div>
        </div>
      </div>

      {stats.unsupportedLabels.length > 0 ? (
        <div className={styles.warnBanner}>
          Nhãn chưa được hỗ trợ (cần kiểm duyệt, sẽ mask thành <code>null</code> khi export):{' '}
          {stats.unsupportedLabels.join(', ')}
        </div>
      ) : null}

      {stats.insufficientLabels.length > 0 ? (
        <div className={styles.infoBanner}>
          Kỹ thuật chưa đủ dữ liệu (&lt;5 event): {stats.insufficientLabels.slice(0, 8).join(', ')}
          {stats.insufficientLabels.length > 8 ? ` (+${stats.insufficientLabels.length - 8})` : ''}
        </div>
      ) : null}

      {stats.labels.length > 0 ? (
        <div className={styles.coverageTableWrap}>
          <table className={styles.coverageTable}>
            <thead>
              <tr>
                <th>Nhóm</th>
                <th>Nhãn</th>
                <th>Events</th>
                <th>Verified</th>
                <th>L</th>
                <th>R</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {stats.labels.map((item) => (
                <tr key={`${item.agentType}:${item.label}`}>
                  <td>{item.agentType}</td>
                  <td className={styles.monoCell}>{item.label}</td>
                  <td>{item.eventCount}</td>
                  <td>{item.verifiedCount}</td>
                  <td>{item.leftCount}</td>
                  <td>{item.rightCount}</td>
                  <td>
                    {!item.supported ? (
                      <span className={styles.badgeDanger}>Chưa hỗ trợ</span>
                    ) : item.insufficient ? (
                      <span className={styles.badgeWarn}>Thiếu mẫu</span>
                    ) : (
                      <span className={styles.badgeOk}>Đủ cơ bản</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

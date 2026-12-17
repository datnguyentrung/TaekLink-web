import type { Status } from './types'
import './motion-feedback.css'

export interface MotionFeedbackResult {
  id: number
  status: Status
  reason?: string
}

interface MotionFeedbackProps {
  preparing?: boolean
  countdown?: number | null
  prompt?: string
  result?: MotionFeedbackResult
  starting?: boolean
  swing?: boolean
  reducedMotion?: boolean
  countdownTestId?: string
}

export function MotionFeedback({
  preparing, countdown, prompt, result, starting, swing, reducedMotion, countdownTestId,
}: MotionFeedbackProps) {
  if (!preparing && !result && !starting) return null
  return (
    <div className="ml-flash" data-swing={swing} data-reduced-motion={reducedMotion} role="status">
      {preparing ? (
        <div className="ml-ready" data-testid={countdown ? countdownTestId : undefined}>
          {countdown ? <strong key={countdown}>{countdown}</strong> : null}
          <span>{countdown ? 'Giữ yên để bắt đầu' : prompt}</span>
        </div>
      ) : result ? (
        <div key={result.id} className={'ml-result ' + result.status}>
          <strong>
            {result.status === 'valid' ? '★ Đạt +1' : result.status === 'invalid' ? 'Chưa đạt' : 'Chưa đo được'}
          </strong>
          {result.status !== 'valid' && result.reason && <span>{result.reason}</span>}
        </div>
      ) : (
        <div className="ml-result valid"><strong>Bắt đầu!</strong></div>
      )}
    </div>
  )
}

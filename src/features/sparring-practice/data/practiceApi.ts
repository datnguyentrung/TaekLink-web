import { javaHttpClient } from '@/services/http/http.client';
import type { PracticeEnvelope, PracticeTicket } from '../domain/practice.types';

/**
 * Tập hợp các REST API phục vụ tính năng phòng luyện tập đối kháng (sparring practice).
 */
export const practiceApi = {
  /** Tạo phòng luyện tập mới với số lượng trọng tài tối đa và ngưỡng đồng thuận. */
  create: async (maximumJudges: number, consensusJudges: number): Promise<PracticeEnvelope> =>
    (
      await javaHttpClient.post<PracticeEnvelope>('/sparring/practice-rooms', {
        maximumJudges,
        consensusJudges,
      })
    ).data,
  /** Lấy thông tin hiện tại của phòng luyện tập theo `roomCode`. */
  get: async (roomCode: string): Promise<PracticeEnvelope> =>
    (await javaHttpClient.get<PracticeEnvelope>(`/sparring/practice-rooms/${roomCode}`)).data,
  /** Xin ticket một lần để xác thực khi mở kết nối WebSocket vào phòng. */
  ticket: async (
    roomCode: string,
    role: 'judge' | 'operator' = 'judge',
  ): Promise<PracticeTicket> =>
    (
      await javaHttpClient.post<PracticeTicket>(
        `/sparring/practice-rooms/${roomCode}/socket-ticket`,
        undefined,
        { params: { role } },
      )
    ).data,
  /** Xin pre-signed URL để tải video luyện tập lên storage. */
  uploadUrl: async (
    roomCode: string,
  ): Promise<{ uploadUrl: string; objectPath: string; maxBytes: number }> =>
    (
      await javaHttpClient.post<{ uploadUrl: string; objectPath: string; maxBytes: number }>(
        `/sparring/practice-rooms/${roomCode}/video-upload`,
      )
    ).data,
  /** Xác nhận với backend sau khi đã upload xong video lên `objectPath`. */
  uploadComplete: async (roomCode: string, objectPath: string): Promise<PracticeEnvelope> =>
    (
      await javaHttpClient.post<PracticeEnvelope>(
        `/sparring/practice-rooms/${roomCode}/video-upload-complete`,
        { objectPath },
      )
    ).data,
};

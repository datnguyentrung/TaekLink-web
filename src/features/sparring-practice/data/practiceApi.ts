import { javaHttpClient } from '@/services/http/http.client';
import type { PracticeEnvelope, PracticeTicket } from '../domain/practice.types';

export const practiceApi = {
  create: async (maximumJudges: number, consensusJudges: number): Promise<PracticeEnvelope> =>
    (
      await javaHttpClient.post<PracticeEnvelope>('/sparring/practice-rooms', {
        maximumJudges,
        consensusJudges,
      })
    ).data,
  get: async (roomCode: string): Promise<PracticeEnvelope> =>
    (await javaHttpClient.get<PracticeEnvelope>(`/sparring/practice-rooms/${roomCode}`)).data,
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
  uploadUrl: async (
    roomCode: string,
  ): Promise<{ uploadUrl: string; objectPath: string; maxBytes: number }> =>
    (
      await javaHttpClient.post<{ uploadUrl: string; objectPath: string; maxBytes: number }>(
        `/sparring/practice-rooms/${roomCode}/video-upload`,
      )
    ).data,
  uploadComplete: async (roomCode: string, objectPath: string): Promise<PracticeEnvelope> =>
    (
      await javaHttpClient.post<PracticeEnvelope>(
        `/sparring/practice-rooms/${roomCode}/video-upload-complete`,
        { objectPath },
      )
    ).data,
};

import { javaHttpClient } from '@/services/http/http.client';
import type { SparringRoomEnvelope } from '../domain/sparring.types';

export type SparringSocketTicket = {
  roomCode: string;
  ticket: string;
  operator: boolean;
  expiresAtEpochMs: number;
};

export const sparringApi = {
  createRoom: async (): Promise<SparringRoomEnvelope> =>
    (await javaHttpClient.post<SparringRoomEnvelope>('/sparring/rooms')).data,
  getRoom: async (roomCode: string): Promise<SparringRoomEnvelope> =>
    (await javaHttpClient.get<SparringRoomEnvelope>(`/sparring/rooms/${roomCode}`)).data,
  createSocketTicket: async (roomCode: string): Promise<SparringSocketTicket> =>
    (await javaHttpClient.post<SparringSocketTicket>(`/sparring/rooms/${roomCode}/socket-ticket`))
      .data,
};

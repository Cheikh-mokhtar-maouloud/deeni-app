// Offline support: entries and voice recordings wait here until the internet comes back.
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { randomUUID } from 'expo-crypto';
import { api, ApiError } from './api';
import type { Item, VoiceResult } from './types';

export type QueuedEntry = {
  clientId: string; partyId: string; partyType?: 'customer' | 'supplier'; type: 'debt' | 'payment';
  description?: string; items?: Item[]; amount?: number | null; source?: string; audioUrl?: string; transcript?: string; occurredAt: string;
};
type QueuedAudio = { id: string; uri: string; recordedAt: string };
export type ReadyRecording = { id: string; recordedAt: string; result: VoiceResult };

const K_ENTRIES = 'outbox:entries';
const K_AUDIO = 'outbox:audio';
const K_READY = 'outbox:ready';

const read = async <T>(k: string): Promise<T[]> => JSON.parse((await AsyncStorage.getItem(k)) || '[]');
const write = (k: string, v: unknown[]) => AsyncStorage.setItem(k, JSON.stringify(v));

const listeners = new Set<() => void>();
export const onOutboxChange = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const changed = () => listeners.forEach((f) => f());

export const newClientId = () => randomUUID();

/** Saves entries: sent now if online, otherwise queued. Returns what the server answered, if it did. */
export async function saveEntries(entries: Omit<QueuedEntry, 'clientId' | 'occurredAt'>[]) {
  const withIds: QueuedEntry[] = entries.map((e) => ({ ...e, clientId: newClientId(), occurredAt: new Date().toISOString() }));
  const queue = await read<QueuedEntry>(K_ENTRIES);
  await write(K_ENTRIES, [...queue, ...withIds]);
  changed();
  await flush();
  const left = await read<QueuedEntry>(K_ENTRIES);
  return { queued: withIds.filter((e) => left.some((l) => l.clientId === e.clientId)).length };
}

export async function queueAudio(uri: string) {
  const q = await read<QueuedAudio>(K_AUDIO);
  await write(K_AUDIO, [...q, { id: newClientId(), uri, recordedAt: new Date().toISOString() }]);
  changed();
}

export async function counts() {
  return {
    entries: (await read(K_ENTRIES)).length,
    audio: (await read(K_AUDIO)).length,
    ready: (await read(K_READY)).length,
  };
}
export const readyRecordings = () => read<ReadyRecording>(K_READY);
export async function removeReady(id: string) {
  await write(K_READY, (await read<ReadyRecording>(K_READY)).filter((r) => r.id !== id));
  changed();
}

export async function uploadAudio(uri: string): Promise<VoiceResult> {
  const form = new FormData();
  form.append('audio', { uri, name: 'audio.m4a', type: 'audio/m4a' } as unknown as Blob);
  return api.upload<VoiceResult>('/api/voice', form);
}

let flushing = false;
export async function flush() {
  if (flushing) return;
  const net = await NetInfo.fetch();
  if (!net.isConnected) return;
  flushing = true;
  try {
    const entries = await read<QueuedEntry>(K_ENTRIES);
    if (entries.length) {
      const { results } = await api.post<{ results: { clientId: string; ok: boolean; error?: string }[] }>('/api/sync/push', { entries });
      // Entries the server refused stay visible in the queue, they are never silently dropped.
      const done = new Set(results.filter((r) => r.ok).map((r) => r.clientId));
      await write(K_ENTRIES, entries.filter((e) => !done.has(e.clientId)));
    }
    const audio = await read<QueuedAudio>(K_AUDIO);
    for (const a of audio) {
      try {
        const result = await uploadAudio(a.uri);
        const ready = await read<ReadyRecording>(K_READY);
        await write(K_READY, [...ready, { id: a.id, recordedAt: a.recordedAt, result }]);
        await write(K_AUDIO, (await read<QueuedAudio>(K_AUDIO)).filter((x) => x.id !== a.id));
      } catch (e) {
        if (!(e instanceof ApiError)) break; // still offline
      }
    }
  } catch {
    // offline: try again later
  } finally {
    flushing = false;
    changed();
  }
}

export function startAutoSync() {
  return NetInfo.addEventListener((s) => {
    if (s.isConnected) void flush();
  });
}

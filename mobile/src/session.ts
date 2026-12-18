// Small in-memory handoff between screens (e.g. the voice result going to the confirmation screen).
import type { VoiceResult } from './types';

let pendingVoice: VoiceResult | null = null;
export const setPendingVoice = (v: VoiceResult | null) => { pendingVoice = v; };
export const takePendingVoice = () => { const v = pendingVoice; pendingVoice = null; return v; };

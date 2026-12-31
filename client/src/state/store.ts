import { create } from 'zustand';
import type { Avatar, ChatMessage, PlayerStats, Reaction, RoomView } from '@poker/shared';
import { type Profile, type Settings, loadProfile, loadSettings, saveSettings } from './settings';

export interface Toast { id: number; text: string; tone: 'info' | 'error' }
export interface Banner { id: number; kind: 'allin' | 'win'; title: string; subtitle: string }
/** Players who just lost their last chip and have to eat it. `at` is in now() seconds. */
export interface Penalty { at: number; players: { seat: number; nickname: string; avatar: Avatar }[] }
export type LiveReaction = Reaction & { key: number };

interface State {
  link: 'idle' | 'connecting' | 'online' | 'offline' | 'replaced';
  profile: Profile;
  stats: PlayerStats | null;
  settings: Settings;
  view: RoomView | null;
  /** performance.now() at which the running turn ends. */
  turnEndsAt: number;
  /** The result has arrived but winners stay hidden until the reveal animation has played. */
  resultShown: boolean;
  chat: ChatMessage[];
  chatOpen: boolean;
  unread: number;
  reactions: LiveReaction[];
  toasts: Toast[];
  banner: Banner | null;
  penalty: Penalty | null;
  setSettings(s: Partial<Settings>): void;
  toast(text: string, tone?: Toast['tone']): void;
}

let toastId = 0;
export const useGame = create<State>((set, get) => ({
  link: 'idle',
  profile: loadProfile(),
  stats: null,
  settings: loadSettings(),
  view: null,
  turnEndsAt: 0,
  resultShown: false,
  chat: [],
  chatOpen: typeof innerWidth === 'number' && innerWidth >= 1200,
  unread: 0,
  reactions: [],
  toasts: [],
  banner: null,
  penalty: null,
  setSettings: (s) => {
    const settings = { ...get().settings, ...s };
    saveSettings(settings);
    set({ settings });
  },
  toast: (text, tone = 'info') => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3500);
  },
}));

export const wonAmount = (view: RoomView, seat: number) => view.winners?.find((w) => w.seat === seat)?.amount ?? 0;

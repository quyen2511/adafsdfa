import type { Avatar } from '@poker/shared';
import { AVATARS } from '@poker/shared';

export type Quality = 'low' | 'medium' | 'high';
export interface Settings { music: number; sfx: number; quality: Quality }
export interface Profile { nickname: string; avatar: Avatar }

const read = <T,>(key: string): Partial<T> => {
  try { return JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<T>; } catch { return {}; }
};
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };

export const loadSettings = (): Settings => ({ music: 0.35, sfx: 0.8, quality: 'high', ...read<Settings>('poker.settings') });
export const saveSettings = (s: Settings) => write('poker.settings', s);
export const loadProfile = (): Profile => {
  // This tab's own name first: two tabs can be two different guests.
  let own: Partial<Profile> = {};
  try { own = JSON.parse(sessionStorage.getItem('poker.profile') ?? '{}') as Partial<Profile>; } catch { /* storage blocked */ }
  const p = { ...read<Profile>('poker.profile'), ...own };
  return {
    nickname: p.nickname ?? '',
    avatar: p.avatar && AVATARS.includes(p.avatar) ? p.avatar : AVATARS[Math.floor(Math.random() * AVATARS.length)]!,
  };
};
export const saveProfile = (p: Profile) => {
  write('poker.profile', p);
  try { sessionStorage.setItem('poker.profile', JSON.stringify(p)); } catch { /* storage blocked */ }
};

/**
 * The guest token lives in sessionStorage for this tab (survives reload) and in localStorage for
 * the browser (survives closing it). Only the tab's own token may take a session over.
 */
export const loadToken = (): { token?: string; takeover: boolean } => {
  try {
    const own = sessionStorage.getItem('poker.token');
    return own ? { token: own, takeover: true } : { token: localStorage.getItem('poker.token') ?? undefined, takeover: false };
  } catch { return { takeover: false }; }
};
export const saveToken = (token: string) => {
  try { sessionStorage.setItem('poker.token', token); localStorage.setItem('poker.token', token); } catch { /* storage blocked */ }
};

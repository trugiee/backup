import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { fetchNativeAppInfo } from '../api';

const DISMISSED_KEY = 'apkUpdateDismissed';

/** True when `a` is a higher dotted version than `b` (1.0.10 > 1.0.9). */
export function isNewerVersion(a: string, b: string): boolean {
  const parse = (v: string) => v.replace(/^v/i, '').split(/[.+-]/).map((p) => Number.parseInt(p, 10) || 0);
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export interface NativeUpdate {
  versionName: string;
  apkUrl: string;
}

export function dismissNativeUpdate(versionName: string): void {
  try {
    localStorage.setItem(DISMISSED_KEY, versionName);
  } catch {
    // Storage can be unavailable (private mode); the notice then simply returns next launch.
  }
}

/**
 * A newer APK than the one installed, or null. Only the installed app can be out of date
 * (over-the-air bundles cannot change the icon, name or permissions), so the website, an up-to-date
 * app, a server without a download link, and a version the user already dismissed all give null.
 */
export async function findNativeUpdate(): Promise<NativeUpdate | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const [{ version: installed }, latest] = await Promise.all([
      CapacitorUpdater.getBuiltinVersion(),
      fetchNativeAppInfo(),
    ]);
    if (!latest.versionName || !latest.apkUrl) return null;
    if (!isNewerVersion(latest.versionName, installed)) return null;
    try {
      if (localStorage.getItem(DISMISSED_KEY) === latest.versionName) return null;
    } catch {
      // Treat unreadable storage as "not dismissed".
    }
    return { versionName: latest.versionName, apkUrl: latest.apkUrl };
  } catch {
    return null; // offline or an older server: no notice
  }
}

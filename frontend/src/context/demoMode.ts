import { useEffect, useState } from 'react';

/**
 * Demo mode enables developer/judge tooling such as the tester sign-in.
 * The "Demo Sim" pill is shown unless someone opted out with `?demo=0`; simulated positions are only
 * used after a scenario is picked (see DemoContext `isSimulating`). Ways to turn demo mode on:
 *   - open the app once with `?demo=1` (use `?demo=0` to turn it off again)
 *   - tap the app logo 5 times quickly (works inside the Android app, where there is no URL bar)
 *   - build with `VITE_DEMO_MODE=true` (always on, e.g. for a demo APK)
 */
const STORAGE_KEY = 'matsya_demo_mode';
const CHANGE_EVENT = 'matsya-demo-mode-change';

const BUILD_FORCED = import.meta.env.VITE_DEMO_MODE?.toString().toLowerCase() === 'true';

export function isDemoMode(): boolean {
  if (BUILD_FORCED) return true;
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setDemoMode(on: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (on) {
      window.localStorage.setItem(STORAGE_KEY, '1');
    } else {
      window.localStorage.setItem(STORAGE_KEY, '0');
    }
  } catch {
    // Ignore storage errors
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Call once at startup: honours `?demo=1` / `?demo=0` in the URL. */
export function applyDemoQueryParam(): void {
  if (typeof window === 'undefined') return;
  const value = new URLSearchParams(window.location.search).get('demo');
  if (value === '1') setDemoMode(true);
  if (value === '0') setDemoMode(false);
}

export function useDemoMode(): boolean {
  const [on, setOn] = useState<boolean>(isDemoMode);
  useEffect(() => {
    const sync = () => setOn(isDemoMode());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return on;
}

function isDemoPanelVisible(): boolean {
  if (BUILD_FORCED) return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function useDemoPanelVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(isDemoPanelVisible);
  useEffect(() => {
    const sync = () => setVisible(isDemoPanelVisible());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return visible;
}

import { isDemoMode } from './demoMode';

/**
 * Tester sign-in: one-tap login for a fixed test account so developers don't have to
 * register every time. It is OFF unless the credentials are provided at build time, e.g. in
 * `frontend/.env.local` (git-ignored):
 *
 *   VITE_TESTER_PHONE=+91XXXXXXXXXX            # a number you control
 *   VITE_TESTER_PASSWORD=choose-a-password     # min 6 chars
 *   # Optional: lets the tester account skip onboarding. These become ACTIVE emergency
 *   # contacts, so an SOS test WILL notify them. Use numbers you control.
 *   VITE_TESTER_CONTACT_1_PHONE=+91XXXXXXXXXX
 *   VITE_TESTER_CONTACT_2_PHONE=+91XXXXXXXXXX
 *
 * The button only appears in `npm run dev` or in demo mode, never in a normal production build.
 */
export interface TesterConfig {
  phone: string;
  password: string;
  fullName: string;
  contacts: { name: string; phone: string }[] | null;
}

function readEnv(key: string): string {
  const value = (import.meta.env as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function getTesterConfig(): TesterConfig | null {
  const phone = readEnv('VITE_TESTER_PHONE');
  const password = readEnv('VITE_TESTER_PASSWORD');
  if (!phone || !password) return null;

  const contact1 = readEnv('VITE_TESTER_CONTACT_1_PHONE');
  const contact2 = readEnv('VITE_TESTER_CONTACT_2_PHONE');
  return {
    phone,
    password,
    fullName: readEnv('VITE_TESTER_NAME') || 'Test Fisher',
    contacts:
      contact1 && contact2
        ? [
            { name: 'Test Contact 1', phone: contact1 },
            { name: 'Test Contact 2', phone: contact2 },
          ]
        : null,
  };
}

export function isTesterSignInAvailable(): boolean {
  return getTesterConfig() !== null && (import.meta.env.DEV || isDemoMode());
}

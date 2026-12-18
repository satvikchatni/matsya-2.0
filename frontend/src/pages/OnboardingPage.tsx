import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Globe, LogOut, PhoneCall, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import type { AppLanguage } from '../context/translations';
import { extractApiError } from '../services/api';

const ONBOARDING_LANGUAGES = [
  { code: 'kn', label: 'ಕನ್ನಡ / Kannada' },
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी / Hindi' },
  { code: 'tcy', label: 'ತುಳು / Tulu' },
  { code: 'kok', label: 'कोंकणी / Konkani' },
] as const;

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, completeSetup, logout } = useAuth();
  const { setLang } = useLanguage();

  const [step, setStep] = useState<1 | 2>(1);
  const [preferredLanguage, setPreferredLanguage] = useState<string>(
    user?.preferred_language || 'kn',
  );
  const [contact1Name, setContact1Name] = useState(user?.emergency_contact_1_name || '');
  const [contact1Phone, setContact1Phone] = useState(user?.emergency_contact_1_phone || '');
  const [contact2Name, setContact2Name] = useState(user?.emergency_contact_2_name || '');
  const [contact2Phone, setContact2Phone] = useState(user?.emergency_contact_2_phone || '');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!contact1Name.trim() || !contact1Phone.trim() || !contact2Name.trim() || !contact2Phone.trim()) {
      setErrorMsg('Both emergency contacts (name and phone number) are required before entering.');
      return;
    }
    setSaving(true);
    try {
      await completeSetup({
        preferred_language: preferredLanguage,
        emergency_contact_1: {
          name: contact1Name.trim(),
          phone: contact1Phone.trim(),
        },
        emergency_contact_2: {
          name: contact2Name.trim(),
          phone: contact2Phone.trim(),
        },
      });
      if (preferredLanguage === 'kn' || preferredLanguage === 'en' || preferredLanguage === 'hi' || preferredLanguage === 'kok') {
        setLang(preferredLanguage as AppLanguage);
      } else if (preferredLanguage === 'tcy' || preferredLanguage === 'tulu') {
        setLang('tulu');
      }
      navigate(user?.role === 'coast_guard' ? '/shore-monitor' : '/', { replace: true });
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-sky-950 to-slate-900 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between border-b-4 border-amber-500">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Safety Setup Required
            </p>
            <h1 className="font-display text-xl font-extrabold mt-0.5">
              Welcome{user?.display_name ? `, ${user.display_name}` : ''} — Complete Profile
            </h1>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true });
            }}
            className="text-xs font-bold text-slate-300 hover:text-white inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white/10"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50 text-xs font-bold">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`py-3 flex items-center justify-center gap-2 border-b-2 ${
              step === 1 ? 'border-sky-700 text-sky-800 bg-white' : 'border-transparent text-slate-500'
            }`}
          >
            <Globe className="w-4 h-4" />
            Step 1: Preferred Language
          </button>
          <button
            type="button"
            onClick={() => setStep(2)}
            className={`py-3 flex items-center justify-center gap-2 border-b-2 ${
              step === 2 ? 'border-sky-700 text-sky-800 bg-white' : 'border-transparent text-slate-500'
            }`}
          >
            <PhoneCall className="w-4 h-4" />
            Step 2: Emergency Contacts
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-sm font-semibold"
            >
              {errorMsg}
            </div>
          )}

          {step === 1 ? (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="preferred-lang"
                  className="block text-sm font-extrabold text-slate-900 mb-2"
                >
                  Choose Preferred Language
                </label>
                <p className="text-xs text-slate-600 mb-3">
                  Voice warnings, INCOIS daily advisories, and SOS alerts will be tailored to your
                  selected coastal language.
                </p>
                <select
                  id="preferred-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border-2 border-slate-300 bg-slate-50 font-bold text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                >
                  {ONBOARDING_LANGUAGES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setStep(2)}
                className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow transition"
              >
                Next: Add Emergency Contacts →
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-900 font-semibold">
                <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  Emergency Contacts (Required): Both contacts receive instant SMS &amp; WhatsApp
                  GPS tracking alerts when you press SOS.
                </span>
              </div>

              {/* Contact 1 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Emergency Contact 1 (Family / Boat Owner)
                </p>
                <input
                  type="text"
                  required
                  value={contact1Name}
                  onChange={(e) => setContact1Name(e.target.value)}
                  placeholder="Contact 1 Full Name"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                />
                <input
                  type="tel"
                  required
                  value={contact1Phone}
                  onChange={(e) => setContact1Phone(e.target.value)}
                  placeholder="Contact 1 Phone (+91...)"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                />
              </div>

              {/* Contact 2 */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                  Emergency Contact 2 (Harbour Leader / Relative)
                </p>
                <input
                  type="text"
                  required
                  value={contact2Name}
                  onChange={(e) => setContact2Name(e.target.value)}
                  placeholder="Contact 2 Full Name"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                />
                <input
                  type="tel"
                  required
                  value={contact2Phone}
                  onChange={(e) => setContact2Phone(e.target.value)}
                  placeholder="Contact 2 Phone (+91...)"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                />
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 min-h-[48px] rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-100"
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[48px] bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xl shadow flex items-center justify-center gap-2 transition disabled:opacity-60"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{saving ? 'Saving Setup...' : 'Save & Enter Matsya Dashboard'}</span>
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Anchor, ArrowRight, Lock, Phone, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractApiError, type UserRole } from '../services/api';

export const SignupPage: React.FC = () => {
  const navigate = useNavigate();
  const { signup } = useAuth();

  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState<UserRole>('fisherman');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const session = await signup({
        phone_number: phoneNumber.trim(),
        password,
        full_name: fullName.trim(),
        role,
      });
      if (!session.setup_completed) {
        navigate('/setup', { replace: true });
      } else {
        navigate(session.user.role === 'coast_guard' ? '/shore-monitor' : '/', { replace: true });
      }
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-sky-950 to-slate-900 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-6 text-center space-y-1.5 border-b-4 border-emerald-500">
          <div className="mx-auto w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
            <Anchor className="w-7 h-7 text-emerald-300" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-extrabold">Create Matsya Account</h1>
          <p className="text-xs text-sky-200">
            Matsya: Coastal Safety &amp; Marine Co-Pilot
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-sm font-semibold"
            >
              {errorMsg}
            </div>
          )}

          {/* Role Selector Cards */}
          <div>
            <p className="text-sm font-bold text-slate-800 mb-2">Are you a...</p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRole('fisherman')}
                aria-pressed={role === 'fisherman'}
                className={`p-4 rounded-xl border-2 text-left transition flex flex-col gap-1 ${
                  role === 'fisherman'
                    ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="text-2xl" aria-hidden="true">
                  🛥️
                </span>
                <span className="font-extrabold text-slate-900 text-sm">Fisherman</span>
                <span className="text-[11px] text-slate-600">
                  Sea safety alerts, catch hotspots &amp; SOS
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRole('coast_guard')}
                aria-pressed={role === 'coast_guard'}
                className={`p-4 rounded-xl border-2 text-left transition flex flex-col gap-1 ${
                  role === 'coast_guard'
                    ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="text-2xl" aria-hidden="true">
                  🛡️
                </span>
                <span className="font-extrabold text-slate-900 text-sm">Coast Guard</span>
                <span className="text-[11px] text-slate-600">
                  Shore monitor, fleet alerts &amp; rescue ops
                </span>
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="signup-name" className="block text-sm font-bold text-slate-800 mb-1">
              Full Name
            </label>
            <div className="relative">
              <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="signup-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ramesh Mogaveera"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-phone" className="block text-sm font-bold text-slate-800 mb-1">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="signup-phone"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="signup-password"
                className="block text-sm font-bold text-slate-800 mb-1"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 chars"
                  className="w-full pl-10 pr-3 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="signup-confirm"
                className="block text-sm font-bold text-slate-800 mb-1"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-confirm"
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  className="w-full pl-10 pr-3 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow flex items-center justify-center gap-2 transition disabled:opacity-60"
          >
            <span>{submitting ? 'Creating Account...' : 'Continue to Safety Setup'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <p className="text-center text-sm text-slate-600 font-medium pt-2 border-t border-slate-200">
            Already registered?{' '}
            <Link to="/login" className="font-bold text-sky-700 hover:underline">
              Sign In
            </Link>
          </p>
        </form>
      </div>
    </div>
  );
};

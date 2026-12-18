import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Anchor, ArrowRight, FlaskConical, KeyRound, Lock, Phone, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractApiError, forgotPasswordRequest } from '../services/api';
import { isTesterSignInAvailable } from '../context/testerAuth';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, testerLogin } = useAuth();
  const testerAvailable = isTesterSignInAvailable();
  const [testerSubmitting, setTesterSubmitting] = useState(false);

  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Forgot Password inline dialog state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetPhone, setResetPhone] = useState('');
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const [resetDevOtp, setResetDevOtp] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStatusMsg, setResetStatusMsg] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const session = await login(phoneNumber.trim(), password);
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

  const handleTesterLogin = async () => {
    setTesterSubmitting(true);
    setErrorMsg(null);
    try {
      const session = await testerLogin();
      navigate(
        !session.setup_completed
          ? '/setup'
          : session.user.role === 'coast_guard'
            ? '/shore-monitor'
            : '/',
        { replace: true },
      );
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setTesterSubmitting(false);
    }
  };

  const handleSendResetOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetting(true);
    setResetStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await forgotPasswordRequest({ phone_number: resetPhone.trim() });
      setResetOtpSent(true);
      setResetDevOtp(res.dev_otp ?? null);
      setResetStatusMsg(res.message);
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetting(true);
    setErrorMsg(null);
    try {
      const res = await forgotPasswordRequest({
        phone_number: resetPhone.trim(),
        otp_code: otpInput.trim(),
        new_password: newPassword,
      });
      setResetStatusMsg(res.message);
      setForgotOpen(false);
      setResetOtpSent(false);
      setPhoneNumber(resetPhone.trim());
    } catch (err) {
      setErrorMsg(extractApiError(err));
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-900 via-sky-950 to-slate-900 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Nautical Header */}
        <div className="bg-slate-900 text-white px-6 py-7 text-center space-y-2 border-b-4 border-sky-500">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center">
            <Anchor className="w-8 h-8 text-sky-300" aria-hidden="true" />
          </div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">
            Matsya: Coastal Safety &amp; Marine Co-Pilot
          </h1>
          <p className="text-xs text-sky-200 font-medium">
            Voice-first sea safety, INCOIS advisories, and instant family SOS
          </p>
        </div>

        <div className="p-6 space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-red-50 border border-red-300 text-red-800 text-sm font-semibold"
            >
              {errorMsg}
            </div>
          )}

          {resetStatusMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-sm font-semibold">
              {resetStatusMsg}
            </div>
          )}

          {!forgotOpen ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="login-phone"
                  className="block text-sm font-bold text-slate-800 mb-1.5"
                >
                  Phone Number
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-phone"
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-bold text-slate-800 mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 bg-slate-50 text-slate-900 font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(true);
                    setResetPhone(phoneNumber);
                    setErrorMsg(null);
                  }}
                  className="text-xs font-bold text-sky-700 hover:text-sky-900 hover:underline"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl shadow flex items-center justify-center gap-2 transition disabled:opacity-60"
              >
                <span>{submitting ? 'Signing in...' : 'Sign In to Matsya'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="space-y-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                  <KeyRound className="w-4 h-4 text-sky-700" />
                  Reset Password via SMS OTP
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setForgotOpen(false);
                    setResetOtpSent(false);
                  }}
                  className="text-xs font-bold text-slate-600 hover:text-slate-900"
                >
                  Back to Login
                </button>
              </div>

              {!resetOtpSent ? (
                <form onSubmit={handleSendResetOtp} className="space-y-3">
                  <input
                    type="tel"
                    required
                    value={resetPhone}
                    onChange={(e) => setResetPhone(e.target.value)}
                    placeholder="Registered phone (+91...)"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                  />
                  <button
                    type="submit"
                    disabled={resetting}
                    className="w-full py-2.5 bg-sky-700 hover:bg-sky-800 text-white font-bold rounded-lg text-sm"
                  >
                    {resetting ? 'Sending OTP...' : 'Send Reset OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3">
                  {resetDevOtp && (
                    <p className="text-xs bg-amber-50 border border-amber-300 text-amber-900 p-2 rounded font-mono">
                      Demo SMS OTP: <strong>{resetDevOtp}</strong>
                    </p>
                  )}
                  <input
                    type="text"
                    required
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New password (min 6 chars)"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-medium"
                  />
                  <button
                    type="submit"
                    disabled={resetting}
                    className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-lg text-sm"
                  >
                    {resetting ? 'Updating...' : 'Update Password'}
                  </button>
                </form>
              )}
            </div>
          )}

          {testerAvailable && !forgotOpen && (
            <button
              type="button"
              onClick={handleTesterLogin}
              disabled={testerSubmitting}
              className="w-full min-h-[48px] bg-amber-100 hover:bg-amber-200 text-amber-950 border-2 border-dashed border-amber-500 font-bold rounded-xl flex items-center justify-center gap-2 transition disabled:opacity-60"
            >
              <FlaskConical className="w-4 h-4" aria-hidden="true" />
              <span>{testerSubmitting ? 'Signing in as tester...' : 'Tester sign-in (dev only)'}</span>
            </button>
          )}

          <div className="pt-3 border-t border-slate-200 text-center space-y-2">
            <p className="text-sm text-slate-600 font-medium">
              New to Matsya?{' '}
              <Link to="/signup" className="font-bold text-sky-700 hover:underline">
                Sign Up
              </Link>
            </p>
            <p className="text-[11px] text-slate-500 flex items-center justify-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Powered by INCOIS, IMD &amp; PostGIS Coastal Safety Rules
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

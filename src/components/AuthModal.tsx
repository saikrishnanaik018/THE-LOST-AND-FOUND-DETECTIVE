import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, User, X } from 'lucide-react';
import { authenticateUserApi } from '../services/apiClient';
import { getErrorMessage, validateAuthCredentials } from '../services/validation';
import type { UserProfile } from '../types';
import { BrandLogo } from './BrandLogo';

interface AuthModalProps {
  initialMode?: 'login' | 'signup';
  onSuccess: (token: string, user: UserProfile) => void;
  onClose: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  initialMode = 'login',
  onSuccess,
  onClose,
}) => {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanUser = username.trim().replace(/^@+/, '');
    const validation = validateAuthCredentials({
      mode,
      username: cleanUser,
      password,
      displayName,
      email,
    });
    if (!validation.valid) {
      setError(validation.firstError);
      return;
    }

    setSubmitting(true);
    try {
      const body =
        mode === 'login'
          ? { username: cleanUser, password }
          : {
              username: cleanUser,
              password,
              displayName: displayName.trim() || undefined,
              email: email.trim() || undefined,
            };

      const data = await authenticateUserApi(mode, body);
      onSuccess(data.token, data.user);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Could not authenticate.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] space-y-3">
        {/* Primary Instagram-Style Login / Sign-up Card */}
        <div className="relative bg-[#111116] border border-amber-500/30 rounded-xl px-7 pt-8 pb-6 shadow-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in dialog"
            className="absolute top-3.5 right-3.5 p-1.5 rounded-lg text-[#A89F91] hover:text-[#F5F2EB] hover:bg-[#1B1B24] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Brand Crest & Wordmark */}
          <div className="text-center mb-6">
            <BrandLogo size={38} className="mx-auto mb-2.5 drop-shadow-[0_0_12px_rgba(245,158,11,0.35)]" />
            <h2
              id="auth-modal-title"
              className="font-display text-2xl font-bold tracking-tight gold-shimmer-text"
            >
              Lost &amp; Found Detective
            </h2>
            <p className="text-xs text-[#A89F91] mt-1.5">
              {mode === 'login'
                ? 'Log in with your username and password'
                : 'Create your account to save reports and recoveries'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label htmlFor="auth-username" className="sr-only">
                Username
              </label>
              <div className="relative">
                <User
                  className="w-4 h-4 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={mode === 'login' ? 'Username or email' : 'Username (letters, numbers, _ .)'}
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <>
                <div>
                  <label htmlFor="auth-fullname" className="sr-only">
                    Full Name
                  </label>
                  <input
                    id="auth-fullname"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Full Name (e.g. Maya Lin)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                  />
                </div>
                <div>
                  <label htmlFor="auth-email" className="sr-only">
                    Email (optional)
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address (optional)"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="auth-password" className="sr-only">
                Password
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[#A89F91] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#16161D] text-[#F5F2EB] placeholder:text-[#7D7466] border border-amber-500/25 rounded-lg focus:outline-2 focus:outline-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#A89F91] hover:text-amber-300"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <p className="text-xs text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-lg px-3 py-2 text-center">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 text-sm font-semibold bg-gradient-to-r from-amber-400 to-yellow-500 text-[#09090B] rounded-lg hover:from-amber-300 hover:to-yellow-400 disabled:opacity-50 transition-all shadow-sm"
            >
              {submitting
                ? mode === 'login'
                  ? 'Logging in...'
                  : 'Creating account...'
                : mode === 'login'
                ? 'Log in'
                : 'Sign up'}
            </button>
          </form>

          {/* Instagram-style OR divider */}
          <div className="flex items-center gap-3 my-5">
            <div className="h-px flex-1 bg-amber-500/15" />
            <span className="text-[11px] font-semibold tracking-wider text-[#A89F91]">OR</span>
            <div className="h-px flex-1 bg-amber-500/15" />
          </div>

          <p className="text-xs text-center text-[#A89F91] leading-relaxed">
            {mode === 'login'
              ? 'New to The Lost & Found Detective? Create a personal account below with any username.'
              : 'Your password is encrypted before saving and your profile syncs across devices.'}
          </p>
        </div>

        {/* Secondary Instagram-style Account Switch Card */}
        <div className="bg-[#111116] border border-amber-500/25 rounded-xl px-6 py-4 text-center text-xs text-[#D4CCB8] shadow-xl">
          {mode === 'login' ? (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className="font-semibold text-amber-400 hover:text-amber-300 hover:underline"
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Have an account?{' '}
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className="font-semibold text-amber-400 hover:text-amber-300 hover:underline"
              >
                Log in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Mail,
  Moon,
  RefreshCw,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  classifyFirebaseError,
  logFirebaseDiagnostic,
} from '../lib/firebaseDiagnostics';
import { auth, googleProvider } from '../services/firebase';

export const AuthScreen: React.FC = () => {
  const {
    user,
    resolvedTheme,
    toggleDarkLight,
    enterDemoMode,
    isOnline,
    isCheckingConnection,
    syncDiagnostic,
    recheckConnectivity,
  } = useWorkspace();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Email verification gate for newly signed-up Email/Password users
  if (user && !user.emailVerified) {
    return (
      <div
        className="min-h-screen flex items-center justify-center p-5"
        style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
      >
        <div
          className="w-full max-w-md rounded-2xl border p-7"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-elevated)',
          }}
        >
          <div className="flex items-center gap-3 mb-4">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-primary)' }}
            >
              <Mail className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-editorial text-xl font-semibold">Verify your email</h1>
              <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                {user.email}
              </p>
            </div>
          </div>

          <p className="text-sm leading-relaxed mb-5" style={{ color: 'var(--text-secondary)' }}>
            Cloud Firestore rules require a verified email address before saving or reading private academic records. Check your inbox for the verification link, then click below.
          </p>

          {errorMsg ? (
            <p className="text-xs mb-3" style={{ color: 'var(--status-danger)' }}>
              {errorMsg}
            </p>
          ) : null}
          {infoMsg ? (
            <p className="text-xs mb-3" style={{ color: 'var(--status-success)' }}>
              {infoMsg}
            </p>
          ) : null}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg('');
                try {
                  await reload(user);
                  if (auth.currentUser?.emailVerified) {
                    window.location.reload();
                  } else {
                    setInfoMsg('Email is not verified yet. Please open the link in your inbox.');
                  }
                } catch (e) {
                  const diagnostic = classifyFirebaseError(e, {
                    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
                  });
                  logFirebaseDiagnostic('Email Verification Reload', diagnostic);
                  setErrorMsg(diagnostic.userMessage);
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>I&apos;ve Verified — Continue</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setErrorMsg('');
                try {
                  await sendEmailVerification(user);
                  setInfoMsg('Verification email sent.');
                } catch (e) {
                  const diagnostic = classifyFirebaseError(e, {
                    hostname: typeof window !== 'undefined' ? window.location.hostname : '',
                  });
                  logFirebaseDiagnostic('Resend Verification Email', diagnostic);
                  setErrorMsg(diagnostic.userMessage);
                } finally {
                  setBusy(false);
                }
              }}
              className="w-full min-h-[44px] rounded-xl text-sm font-medium border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              Resend Verification Email
            </button>

            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="w-full min-h-[44px] rounded-xl text-xs font-medium cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              Sign out and use another account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleAuthError = (scope: string, err: unknown) => {
    const diagnostic = classifyFirebaseError(err, {
      hostname: typeof window !== 'undefined' ? window.location.hostname : '',
    });
    logFirebaseDiagnostic(scope, diagnostic);
    setErrorMsg(diagnostic.userMessage);
    if (diagnostic.category === 'network') {
      void recheckConnectivity();
    }
  };

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setErrorMsg('');
    setInfoMsg('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      handleAuthError('Google Sign-In', err);
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setErrorMsg('Please enter your email address.');
      return;
    }

    if (mode === 'reset') {
      setBusy(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setInfoMsg('Password reset instructions sent if an account exists for that email.');
      } catch (err) {
        handleAuthError('Password Reset', err);
      } finally {
        setBusy(false);
      }
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await sendEmailVerification(cred.user);
        setInfoMsg('Account created. Verification email sent.');
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password);
      }
    } catch (err) {
      handleAuthError(mode === 'signup' ? 'Email Sign-Up' : 'Email Sign-In', err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="min-h-screen flex flex-col justify-between p-5 sm:p-8"
      style={{ backgroundColor: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-xl flex items-center justify-center border"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--accent-primary)',
            }}
          >
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="font-editorial text-lg font-semibold tracking-tight">Study HQ</span>
        </div>

        <button
          type="button"
          onClick={toggleDarkLight}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="min-w-[44px] min-h-[44px] px-3 rounded-xl border inline-flex items-center gap-2 text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          <span>{resolvedTheme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>
      </header>

      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <section className="lg:col-span-6 space-y-5">
          <p className="text-xs font-medium tracking-wide" style={{ color: 'var(--accent-primary)' }}>
            Personal Academic Command Center
          </p>
          <h1 className="font-editorial text-3xl sm:text-5xl font-semibold leading-[1.12]">
            Calm structure for courses, exams, and deep focus.
          </h1>
          <p className="text-sm sm:text-base leading-relaxed max-w-xl" style={{ color: 'var(--text-secondary)' }}>
            Track university coursework, syllabus confidence, spaced-repetition reviews, study timers, and weekly resets across your laptop and iPhone in real time.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 max-w-md text-xs" style={{ color: 'var(--text-secondary)' }}>
            <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                Cloud Synchronized
              </div>
              Private per-user Firestore records synced across desktop and iOS Safari.
            </div>
            <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="font-semibold mb-1" style={{ color: 'var(--text-primary)' }}>
                Portable &amp; Yours
              </div>
              Versioned JSON backups and transparent calculations with zero clutter.
            </div>
          </div>
        </section>

        <section className="lg:col-span-6">
          <div
            className="w-full max-w-md lg:ml-auto rounded-2xl border p-6 sm:p-7"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <h2 className="font-editorial text-2xl font-semibold mb-1">
              {mode === 'signin'
                ? 'Sign in to your workspace'
                : mode === 'signup'
                  ? 'Create your Study HQ account'
                  : 'Reset your password'}
            </h2>
            <p className="text-xs mb-5" style={{ color: 'var(--text-secondary)' }}>
              Use the same account on your laptop and iPhone 8 Plus to keep everything in sync.
            </p>

            {syncDiagnostic?.category === 'config' ? (
              <div
                role="alert"
                className="text-xs rounded-xl p-3 border mb-4 flex items-start gap-2.5"
                style={{
                  backgroundColor: 'var(--status-danger-soft)',
                  borderColor: 'var(--status-danger)',
                  color: 'var(--status-danger)',
                }}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Firebase configuration issue</div>
                  <p className="leading-relaxed">{syncDiagnostic.userMessage}</p>
                </div>
              </div>
            ) : !isOnline ? (
              <div
                role="status"
                className="text-xs rounded-xl p-3 border mb-4 flex items-start justify-between gap-2.5"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--status-warning)',
                  color: 'var(--status-warning)',
                }}
              >
                <div className="flex items-start gap-2">
                  <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">Firebase unreachable</div>
                    <p className="leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                      Sign-in requires an internet connection. Local demo preview works offline.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isCheckingConnection}
                  onClick={() => void recheckConnectivity()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer shrink-0"
                  style={{
                    borderColor: 'var(--status-warning)',
                    backgroundColor: 'var(--bg-card)',
                  }}
                >
                  <RefreshCw className={`w-3 h-3 ${isCheckingConnection ? 'animate-spin' : ''}`} />
                  <span>{isCheckingConnection ? 'Checking' : 'Recheck'}</span>
                </button>
              </div>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGoogleSignIn()}
              className="w-full min-h-[44px] rounded-xl text-sm font-semibold mb-4 transition-opacity hover:opacity-90 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              Continue with Google
            </button>

            <div className="flex items-center gap-3 my-4">
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                or with email
              </span>
              <div className="h-px flex-1" style={{ backgroundColor: 'var(--border-subtle)' }} />
            </div>

            <form onSubmit={handleEmailSubmit} className="space-y-3.5" noValidate>
              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@university.edu"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              {mode !== 'reset' ? (
                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              ) : null}

              {errorMsg ? (
                <div
                  role="alert"
                  className="text-xs rounded-xl p-3 border"
                  style={{
                    backgroundColor: 'var(--status-danger-soft)',
                    borderColor: 'var(--status-danger)',
                    color: 'var(--status-danger)',
                  }}
                >
                  {errorMsg}
                </div>
              ) : null}

              {infoMsg ? (
                <div
                  className="text-xs rounded-xl p-3 border"
                  style={{
                    backgroundColor: 'var(--status-success-soft)',
                    borderColor: 'var(--status-success)',
                    color: 'var(--status-success)',
                  }}
                >
                  {infoMsg}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[44px] rounded-xl text-sm font-semibold border cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'signin'
                    ? 'Sign In with Email'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Send Password Reset Email'}
              </button>
            </form>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
              {mode === 'signin' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="underline cursor-pointer py-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Create account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg('');
                      setInfoMsg('');
                    }}
                    className="underline cursor-pointer py-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Forgot password?
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg('');
                    setInfoMsg('');
                  }}
                  className="underline cursor-pointer py-1"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Back to sign in
                </button>
              )}
            </div>

            <div className="mt-5 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={enterDemoMode}
                className="w-full min-h-[44px] rounded-xl text-xs font-medium border transition-colors cursor-pointer"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Preview Demo Workspace (Local Sandbox)
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs" style={{ color: 'var(--text-muted)' }}>
        Study HQ · Private Academic Workspace
      </footer>
    </div>
  );
};

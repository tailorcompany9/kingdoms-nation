import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, Identity } from '../api';
import { useAuth } from '../auth';
import { useErrorMessage, useI18n } from '../i18n';

type Stage =
  | { kind: 'form' }
  | { kind: 'enroll'; challenge: string; qr: string; secret: string }
  | { kind: 'verify'; challenge: string }
  | { kind: 'recovery'; codes: string[] };

export default function Login() {
  const { t } = useI18n();
  const { login, completeLogin, identity } = useAuth();
  const navigate = useNavigate();
  const message = useErrorMessage();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<Stage>({ kind: 'form' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (identity) navigate('/dashboard', { replace: true });
  }, [identity, navigate]);

  async function submitCredentials(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await login(identifier, password);
      if ('mfa' in result) {
        if (result.mfa === 'enroll_required') {
          const enrollment = await api.mfaEnroll(result.challenge);
          setStage({ kind: 'enroll', challenge: result.challenge, qr: enrollment.qrDataUrl, secret: enrollment.secret });
        } else {
          setStage({ kind: 'verify', challenge: result.challenge });
        }
      } else {
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setError(message((err as { code?: string }).code));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: React.FormEvent) {
    e.preventDefault();
    if (stage.kind !== 'enroll' && stage.kind !== 'verify') return;
    setBusy(true);
    setError(null);
    try {
      if (stage.kind === 'enroll') {
        const result = await api.mfaConfirm(stage.challenge, code);
        completeLogin(result as Identity);
        setStage({ kind: 'recovery', codes: result.recoveryCodes });
      } else {
        const result = await api.mfaVerify(stage.challenge, code);
        completeLogin(result);
        navigate('/dashboard', { replace: true });
      }
    } catch (err) {
      setError(message((err as { code?: string }).code));
    } finally {
      setBusy(false);
    }
  }

  if (stage.kind === 'recovery') {
    return (
      <div className="auth-wrap">
        <div className="auth-card">
          <h1>{t('mfaRecoveryTitle')}</h1>
          <p className="muted">{t('mfaRecoveryText')}</p>
          <ul className="recovery-list" dir="ltr">
            {stage.codes.map((c) => (
              <li key={c} className="mono">
                {c}
              </li>
            ))}
          </ul>
          <button className="btn gold lg" type="button" onClick={() => navigate('/dashboard', { replace: true })}>
            {t('mfaRecoverySaved')}
          </button>
        </div>
      </div>
    );
  }

  if (stage.kind === 'enroll' || stage.kind === 'verify') {
    return (
      <div className="auth-wrap">
        <form className="auth-card" onSubmit={submitCode}>
          <h1>{stage.kind === 'enroll' ? t('mfaEnrollTitle') : t('mfaVerifyTitle')}</h1>
          <p className="muted">{stage.kind === 'enroll' ? t('mfaEnrollText') : t('mfaVerifyText')}</p>

          {error && <div className="alert">{error}</div>}

          {stage.kind === 'enroll' && (
            <>
              <img className="qr" src={stage.qr} alt="TOTP QR" width={220} height={220} />
              <p className="muted small">
                {t('mfaSecret')}: <span className="mono" dir="ltr">{stage.secret}</span>
              </p>
            </>
          )}

          <label>
            {t('mfaCode')}
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              inputMode="text"
              autoComplete="one-time-code"
              dir="ltr"
              required
              autoFocus
            />
          </label>

          <button className="btn gold lg" type="submit" disabled={busy}>
            {busy ? t('loading') : stage.kind === 'enroll' ? t('mfaConfirm') : t('mfaContinue')}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submitCredentials}>
        <h1>{t('loginTitle')}</h1>
        <p className="muted">{t('loginSubtitle')}</p>

        {error && <div className="alert">{error}</div>}

        <label>
          {t('identifier')}
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required dir="ltr" />
        </label>
        <label>
          {t('password')}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            dir="ltr"
          />
        </label>

        <button className="btn gold lg" type="submit" disabled={busy}>
          {busy ? t('loading') : t('submitLogin')}
        </button>

        <p className="auth-switch">
          {t('noAccount')} <Link to="/register">{t('register')}</Link>
        </p>
      </form>
    </div>
  );
}

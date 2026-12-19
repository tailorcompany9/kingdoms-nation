import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { useErrorMessage, useI18n } from '../i18n';

export default function Login() {
  const { t } = useI18n();
  const { login, identity } = useAuth();
  const navigate = useNavigate();
  const message = useErrorMessage();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (identity) navigate('/dashboard', { replace: true });
  }, [identity, navigate]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(identifier, password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(message((err as { code?: string }).code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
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

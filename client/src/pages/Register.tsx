import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, City } from '../api';
import { useAuth } from '../auth';
import { useErrorMessage, useI18n } from '../i18n';

export default function Register() {
  const { t, pick } = useI18n();
  const { register, identity } = useAuth();
  const navigate = useNavigate();
  const message = useErrorMessage();

  const [cities, setCities] = useState<City[]>([]);
  const [form, setForm] = useState({
    displayName: '',
    username: '',
    email: '',
    password: '',
    cityCode: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .meta()
      .then((meta) => {
        setCities(meta.cities);
        setForm((f) => (f.cityCode ? f : { ...f, cityCode: meta.nation.capitalCityCode || meta.cities[0]?.code || '' }));
      })
      .catch(() => setError(t('error_generic')));
  }, [t]);

  useEffect(() => {
    if (identity) navigate('/dashboard', { replace: true });
  }, [identity, navigate]);

  const update = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await register({ ...form, locale: document.documentElement.lang === 'en' ? 'en' : 'ar' });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const code = (err as { code?: string }).code;
      setError(message(code));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <h1>{t('registerTitle')}</h1>
        <p className="muted">{t('registerSubtitle')}</p>

        {error && <div className="alert">{error}</div>}

        <label>
          {t('displayName')}
          <input value={form.displayName} onChange={update('displayName')} autoComplete="name" required minLength={2} maxLength={48} />
        </label>
        <label>
          {t('username')}
          <input value={form.username} onChange={update('username')} autoComplete="username" required minLength={3} maxLength={24} dir="ltr" />
        </label>
        <label>
          {t('email')}
          <input type="email" value={form.email} onChange={update('email')} autoComplete="email" required dir="ltr" />
        </label>
        <label>
          {t('password')}
          <input type="password" value={form.password} onChange={update('password')} autoComplete="new-password" required minLength={10} dir="ltr" />
        </label>
        <label>
          {t('city')}
          <select value={form.cityCode} onChange={update('cityCode')} required>
            {cities.map((city) => (
              <option key={city.code} value={city.code}>
                {pick(city.nameAr, city.nameEn)}
              </option>
            ))}
          </select>
        </label>

        <button className="btn gold lg" type="submit" disabled={busy}>
          {busy ? t('loading') : t('submitRegister')}
        </button>

        <p className="auth-switch">
          {t('haveAccount')} <Link to="/login">{t('login')}</Link>
        </p>
      </form>
    </div>
  );
}

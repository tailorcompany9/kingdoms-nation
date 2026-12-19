import React, { useEffect, useState } from 'react';
import { api, City, Profile } from '../api';
import { useAuth } from '../auth';
import { useErrorMessage, useI18n } from '../i18n';

export default function ProfilePage() {
  const { t, pick, lang, setLang } = useI18n();
  const { identity, setIdentity, refresh } = useAuth();
  const message = useErrorMessage();

  const [cities, setCities] = useState<City[]>([]);
  const [form, setForm] = useState({ displayName: '', bio: '', cityCode: '', locale: 'ar' as 'ar' | 'en' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.meta().then((meta) => setCities(meta.cities)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!identity) return;
    setForm({
      displayName: identity.profile.displayName,
      bio: identity.profile.bio ?? '',
      cityCode: identity.profile.city?.code ?? '',
      locale: identity.profile.locale,
    });
  }, [identity]);

  if (!identity) return null;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      const updated: Profile = await api.updateProfile(form);
      setIdentity({ ...identity!, profile: updated });
      setLang(updated.locale);
      setStatus(t('saved'));
      await refresh();
    } catch (err) {
      setError(message((err as { code?: string }).code));
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      await api.changePassword(pw);
      setPw({ currentPassword: '', newPassword: '' });
      setStatus(t('saved'));
    } catch (err) {
      setError(message((err as { code?: string }).code));
    }
  }

  return (
    <div className="dashboard">
      <header className="page-head">
        <h1>{t('profileTitle')}</h1>
        <p className="muted mono" dir="ltr">
          @{identity.profile.username} · {identity.profile.email}
        </p>
      </header>

      {error && <div className="alert">{error}</div>}
      {status && <div className="notice">{status}</div>}

      <section className="grid-2">
        <form className="card form" onSubmit={save}>
          <h3>{t('profileTitle')}</h3>
          <label>
            {t('displayName')}
            <input
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              minLength={2}
              maxLength={48}
              required
            />
          </label>
          <label>
            {t('bio')}
            <textarea
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              maxLength={280}
              rows={3}
            />
          </label>
          <label>
            {t('city')}
            <select value={form.cityCode} onChange={(e) => setForm({ ...form, cityCode: e.target.value })}>
              {cities.map((city) => (
                <option key={city.code} value={city.code}>
                  {pick(city.nameAr, city.nameEn)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('language')}
            <select value={form.locale} onChange={(e) => setForm({ ...form, locale: e.target.value as 'ar' | 'en' })}>
              <option value="ar">العربية</option>
              <option value="en">English</option>
            </select>
          </label>
          <button className="btn gold" type="submit">
            {t('save')}
          </button>
        </form>

        <form className="card form" onSubmit={changePassword}>
          <h3>{t('changePassword')}</h3>
          <label>
            {t('currentPassword')}
            <input
              type="password"
              value={pw.currentPassword}
              onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
              autoComplete="current-password"
              required
              dir="ltr"
            />
          </label>
          <label>
            {t('newPassword')}
            <input
              type="password"
              value={pw.newPassword}
              onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
              autoComplete="new-password"
              minLength={10}
              required
              dir="ltr"
            />
          </label>
          <button className="btn ghost" type="submit">
            {t('save')}
          </button>
          <p className="muted small">
            {lang === 'ar'
              ? 'تغيير كلمة المرور ينهي الجلسات الأخرى المفتوحة على حسابك.'
              : 'Changing your password ends every other open session on this account.'}
          </p>
        </form>
      </section>
    </div>
  );
}

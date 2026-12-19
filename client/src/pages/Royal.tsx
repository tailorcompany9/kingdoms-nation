import React, { useEffect, useState } from 'react';
import { api, RoyalSummary } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';

export default function Royal() {
  const { t, pick, lang } = useI18n();
  const { identity } = useAuth();
  const allowed = identity?.permissions.includes('royal.view') ?? false;

  const [summary, setSummary] = useState<RoyalSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [claimCode, setClaimCode] = useState('');
  const [claimState, setClaimState] = useState<'idle' | 'done'>('idle');
  const [claimError, setClaimError] = useState<string | null>(null);

  useEffect(() => {
    if (!allowed) return;
    api
      .royalSummary()
      .then(setSummary)
      .catch(() => setError(t('error_generic')));
  }, [allowed, t]);

  const money = (value: number) =>
    value.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!allowed) {
    return (
      <div className="auth-wrap">
        <form
          className="auth-card locked"
          onSubmit={async (e) => {
            e.preventDefault();
            setClaimError(null);
            try {
              await api.claimThrone(claimCode);
              setClaimState('done');
            } catch (err) {
              const code = (err as { code?: string }).code;
              setClaimError(code ? t(`error_${code}` as never) : t('error_generic'));
            }
          }}
        >
          <span className="lock-mark" aria-hidden="true">
            ⚜
          </span>
          <h1>{t('royalTitle')}</h1>
          <p>{t('royalLocked')}</p>
          <p className="muted small">{t('royalLockedNote')}</p>

          <h3>{t('royalClaimTitle')}</h3>
          <p className="muted small">{t('royalClaimText')}</p>
          {claimError && <div className="alert">{claimError}</div>}
          {claimState === 'done' ? (
            <div className="notice">{t('royalClaimDone')}</div>
          ) : (
            <>
              <label>
                {t('royalClaimCode')}
                <input value={claimCode} onChange={(e) => setClaimCode(e.target.value)} dir="ltr" required />
              </label>
              <button className="btn ghost" type="submit">
                {t('royalClaimSubmit')}
              </button>
            </>
          )}
        </form>
      </div>
    );
  }

  return (
    <div className="dashboard">
      <header className="page-head">
        <h1>{t('royalTitle')}</h1>
        <p className="muted">{t('royalLocked').split('.')[0]}.</p>
      </header>

      {error && <div className="alert">{error}</div>}

      {summary && (
        <>
          <section className="grid-2">
            <article className="card">
              <h3>{t('treasury')}</h3>
              <p className="balance">
                {money(summary.treasury?.balance ?? 0)} <small>{summary.treasury?.currency ?? 'KGD'}</small>
              </p>
              <p className="muted mono" dir="ltr">
                {summary.treasury?.accountNo ?? '—'}
              </p>
            </article>
            <article className="card">
              <h3>{t('counters')}</h3>
              <div className="counters">
                <div>
                  <strong>{summary.counts.citizens}</strong>
                  <span>{t('statCitizens')}</span>
                </div>
                <div>
                  <strong>{summary.counts.land_parcels}</strong>
                  <span>{t('statLand')}</span>
                </div>
                <div>
                  <strong>{summary.counts.properties}</strong>
                  <span>{t('properties')}</span>
                </div>
              </div>
            </article>
          </section>

          <section className="panel">
            <h2>{t('ministries')}</h2>
            <table className="table">
              <thead>
                <tr>
                  <th>{t('ministry')}</th>
                  <th>{t('budget')}</th>
                  <th>{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.ministries.map((m) => (
                  <tr key={m.code}>
                    <td>{pick(m.nameAr, m.nameEn)}</td>
                    <td className="mono">{money(m.budget)}</td>
                    <td>
                      <span className="badge">{m.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="panel">
            <h2>{t('recentActivity')}</h2>
            <ul className="audit-list">
              {summary.recentAudit.map((entry, index) => (
                <li key={index}>
                  <span className="mono">{entry.action}</span>
                  <span className="muted">
                    {entry.username ?? '—'} · {new Date(entry.created_at).toLocaleString(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

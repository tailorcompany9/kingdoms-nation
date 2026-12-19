import React from 'react';
import { useI18n } from '../i18n';

const phases = [
  {
    n: 1,
    ar: 'التحليل والتصميم: المخطط المعماري، تصميم قاعدة البيانات، هيكل المشروع، ونسخة تعمل بتسجيل ودخول وملف شخصي محفوظ على السيرفر',
    en: 'Analysis and design: architecture, database design, project structure, and a running build with registration, sign-in and a server-side profile',
  },
  {
    n: 2,
    ar: 'قاعدة البيانات والخادم والمصادقة: الصلاحيات على السيرفر، الجلسات، سجل التدقيق، اختبارات تلقائية للمصادقة',
    en: 'Database, server and authentication: server-side permissions, sessions, audit trail, automated auth tests',
  },
  {
    n: 3,
    ar: 'الدولة والخرائط والمدن + عالم 3D أساسي: القصر في المركز، حلقات الأثرياء والوسط والفقراء، أسواق ومزارع وسور وأبواب، مباني تُدخل، وNPC يمشي في الشوارع',
    en: 'The state, maps and cities + a basic 3D world: palace at the centre, noble/middle/poor rings, markets, farms, walls and gates, enterable buildings, NPCs walking the streets',
  },
  {
    n: 4,
    ar: 'حسابات اللاعبين والهوية والممتلكات: الملف الكامل، السجل التجاري والقانوني، الانتقال بين المدن',
    en: 'Player accounts, identity and holdings: full profile, commercial and legal record, moving between cities',
  },
  {
    n: 5,
    ar: 'الأراضي والعقارات: الشراء والبيع والإيجار والبناء والتطوير والرهن وخريطة الملكية',
    en: 'Land and property: buying, selling, renting, building, development, mortgages and the ownership map',
  },
  {
    n: 6,
    ar: 'العملة والبنوك والمعاملات: الخزينة، التحويلات، القروض، كشوف الحساب، منع تكرار العمليات',
    en: 'Currency, banks and transactions: treasury, transfers, loans, statements, duplicate protection',
  },
  {
    n: 7,
    ar: 'السوق والتجارة والمخزون: السوق المركزي، الأسعار، المزادات، العقود بين اللاعبين',
    en: 'Market, trade and inventory: central market, prices, auctions, contracts between players',
  },
  {
    n: 8,
    ar: 'الشركات والاستثمار والوظائف: التأسيس، الحصص، الرواتب، التوظيف، الترقيات',
    en: 'Companies, investment and jobs: incorporation, shares, payroll, hiring, promotions',
  },
  {
    n: 9,
    ar: 'الحكومة والملك والوزارات: مجلس الوزراء، القوانين، الميزانية، قرارات ملكية',
    en: 'Government, King and ministries: cabinet, laws, budget, royal decrees',
  },
  {
    n: 10,
    ar: 'الجيش والشرطة والقضاء: الرتب، الدوريات، البلاغات، المحاكم، السجون، سجل تدقيق أمني',
    en: 'Army, police and judiciary: ranks, patrols, reports, courts, prisons, security audit trail',
  },
  {
    n: 11,
    ar: 'السكان والخدمات والحياة اليومية: NPC، الصحة، التعليم، الكهرباء والمياه والنقل',
    en: 'Population, services and daily life: NPCs, health, education, power, water and transport',
  },
  {
    n: 12,
    ar: 'محرك الاقتصاد والمحاكاة: أحداث مجدولة، استعادة الحالة بعد الانقطاع، مؤشرات اقتصادية حقيقية',
    en: 'Economy and simulation engine: scheduled events, recovery after downtime, real economic indicators',
  },
  {
    n: 13,
    ar: 'الأخبار والأحداث والتقارير: الصحيفة الرسمية، الإشعارات، تقارير الأداء',
    en: 'News, events and reports: official gazette, notifications, performance reports',
  },
  {
    n: 14,
    ar: 'التصميم والأداء: الهوية البصرية الكاملة، RTL/LTR، الموبايل، الأداء لآلاف اللاعبين',
    en: 'Design and performance: full visual identity, RTL/LTR, mobile, performance for thousands of players',
  },
  {
    n: 15,
    ar: 'اختبارات شاملة وإطلاق: اختبار كل نظام، اختبارات تكامل، ثم الإطلاق',
    en: 'Full tests and launch: every system tested, integration tests, then launch',
  },
];

export default function Roadmap() {
  const { t, lang } = useI18n();
  return (
    <div className="dashboard">
      <header className="page-head">
        <h1>{t('roadmapTitle')}</h1>
        <p className="muted">{t('roadmapSubtitle')}</p>
      </header>

      <ol className="phase-list">
        {phases.map((phase) => {
          const state = phase.n === 1 ? 'done' : phase.n === 2 ? 'now' : 'next';
          return (
            <li key={phase.n} className={`phase ${state}`}>
              <span className="phase-num">{phase.n}</span>
              <div>
                <p>{lang === 'ar' ? phase.ar : phase.en}</p>
                <span className="badge">
                  {state === 'done' ? t('phaseDone') : state === 'now' ? t('phaseNow') : t('phaseNext')}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

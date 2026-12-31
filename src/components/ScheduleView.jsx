'use client';

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  STATUS,
  addDays,
  findEvent,
  formatDate,
  formatRange,
  getDayStatus,
  isoWeekday,
  mondayOf,
  parseKey,
  todayKey,
} from '../lib/schedule';
import { Card, STATUS_ICONS, Segmented, StatusBadge, TeamDot } from './ui';
import { Button } from '@/components/arc/button/button';
import MonthCalendar from './MonthCalendar';
import DayDetailSheet from './DayDetailSheet';
import DebugPanel, { DebugToggleButton, isDebugEnabled } from './DebugPanel';
import { useI18n } from '../lib/i18n';
import { PREF_COOKIES, setPrefCookie } from '../lib/prefs';
import { getPersonalDayStatus } from '../lib/personal-plan';
import { usePersonalPlan } from '../lib/use-personal-plan';

const HERO_STYLE = {
  office: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-300',
  home: 'bg-blue-500/10 border-blue-500/20 text-blue-700 dark:text-blue-300',
  holiday: 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300',
  'half-office': 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300',
  'half-home': 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300',
  off: 'bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-300',
  weekend: 'bg-neutral-100 border-neutral-200 text-neutral-700 dark:bg-neutral-800/60 dark:border-neutral-800 dark:text-neutral-300',
  none: 'bg-neutral-100 border-neutral-200 text-neutral-700 dark:bg-neutral-800/60 dark:border-neutral-800 dark:text-neutral-300',
};

export function TeamPicker({ plan, teamId, onChange }) {
  const { teamName } = useI18n();
  return (
    <Segmented
      options={plan.teams.map((t) => ({ value: t.id, label: teamName(t), icon: <TeamDot team={t} /> }))}
      value={teamId}
      onChange={onChange}
    />
  );
}

function nextWorkday(key) {
  let k = key;
  while (isoWeekday(k) >= 6) k = addDays(k, 1);
  return k;
}

export default function ScheduleView({ plan, initialTeamId }) {
  const { t, teamName } = useI18n();
  const realToday = todayKey();
  const [teamId, setTeamId] = useState(initialTeamId);
  const [realIsAfter18, setRealIsAfter18] = useState(false);
  const personal = usePersonalPlan();
  const myStatus = (key) => getPersonalDayStatus(plan, personal.personalPlan, key, teamId);

  // Debug simulation states & env flag
  const debugEnabled = isDebugEnabled();
  const [debugDate, setDebugDate] = useState(null);
  const [debugAfter18, setDebugAfter18] = useState(null);
  const [showDebug, setShowDebug] = useState(false);

  const today = debugDate || realToday;
  const isAfter18 = debugAfter18 !== null ? debugAfter18 : realIsAfter18;
  const isDebugActive = Boolean(debugDate || debugAfter18 !== null);

  const [month, setMonth] = useState(() => {
    const d = parseKey(today);
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const [selected, setSelected] = useState(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [weekOpen, setWeekOpen] = useState(true);
  const [monthOpen, setMonthOpen] = useState(true);
  const [prefsLoaded, setPrefsLoaded] = useState(false);

  useEffect(() => {
    setRealIsAfter18(new Date().getHours() >= 18);
  }, []);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('office-plan:schedule-prefs') || 'null');
      if (saved && typeof saved === 'object') {
        if (typeof saved.weekOffset === 'number' && Number.isFinite(saved.weekOffset)) setWeekOffset(saved.weekOffset);
        if (saved.month && typeof saved.month.year === 'number' && typeof saved.month.month === 'number') {
          setMonth({ year: saved.month.year, month: saved.month.month });
        }
        if (typeof saved.weekOpen === 'boolean') setWeekOpen(saved.weekOpen);
        if (typeof saved.monthOpen === 'boolean') setMonthOpen(saved.monthOpen);
      }
    } catch {
      // ignore storage errors
    }
    setPrefsLoaded(true);
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    try {
      localStorage.setItem('office-plan:schedule-prefs', JSON.stringify({ weekOffset, month, weekOpen, monthOpen }));
    } catch {
      // ignore storage errors
    }
  }, [prefsLoaded, weekOffset, month, weekOpen, monthOpen]);

  const onTeamChange = (id) => {
    setTeamId(id);
    setPrefCookie(PREF_COOKIES.team, id);
  };

  const resetDebug = () => {
    setDebugDate(null);
    setDebugAfter18(null);
  };

  if (!teamId || !plan.teams.some((t) => t.id === teamId)) {
    return (
      <Card icon={Users} title={t('schedule.selectTeam')}>
        <p className="text-sm text-neutral-600 dark:text-neutral-400">{t('schedule.selectTeamText')}</p>
        <TeamPicker plan={plan} teamId={null} onChange={onTeamChange} />
      </Card>
    );
  }

  const other = plan.teams.find((t) => t.id !== teamId);
  const heroDateKey = isAfter18 ? addDays(today, 1) : today;
  const heroStatus = myStatus(heroDateKey);
  const heroOtherStatus = getDayStatus(plan, heroDateKey, other.id);
  const HeroIcon = STATUS_ICONS[heroStatus.status];

  const weekStart = addDays(mondayOf(nextWorkday(today)), weekOffset * 7);
  const weekDays = [0, 1, 2, 3, 4].map((i) => addDays(weekStart, i));
  const weekDiff = Math.round((parseKey(weekStart) - parseKey(mondayOf(today))) / (7 * 86400000));
  const weekRange = formatRange(weekDays[0], weekDays[4]);
  const weekLabel = { [-1]: t('schedule.lastWeek'), 0: t('schedule.thisWeek'), 1: t('schedule.nextWeek') }[weekDiff];
  const nextOffice = (() => {
    for (let i = 1; i <= 120; i++) {
      const k = addDays(heroDateKey, i);
      if (['office', 'half-office'].includes(myStatus(k).status)) return k;
    }
    return null;
  })();

  const showOtherTeam = ['office', 'home', 'half-office', 'half-home'].includes(heroOtherStatus.status);
  const showNextOffice = Boolean(nextOffice && !['office', 'half-office'].includes(heroStatus.status));

  const monthPrefix = `${month.year}-${String(month.month + 1).padStart(2, '0')}`;
  const monthCounts = { office: 0, home: 0, holiday: 0 };
  const daysInMonth = new Date(month.year, month.month + 1, 0).getDate();
  for (let d = 1; d <= daysInMonth; d++) {
    const s = myStatus(`${monthPrefix}-${String(d).padStart(2, '0')}`).status;
    if (s === 'off') monthCounts.holiday++;
    else if (s === 'half-office') monthCounts.office++;
    else if (s === 'half-home') monthCounts.home++;
    else if (s in monthCounts) monthCounts[s]++;
  }

  return (
    <div className="space-y-6">
      {/* Top Bar with Team Picker & Debug Toggle */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex-1">
          <TeamPicker plan={plan} teamId={teamId} onChange={onTeamChange} />
        </div>
        {debugEnabled && (
          <DebugToggleButton
            isDebugActive={isDebugActive}
            isOpen={showDebug}
            onToggle={() => setShowDebug((d) => !d)}
          />
        )}
      </div>

      {/* Debug & Test Control Panel */}
      {debugEnabled && showDebug && (
        <DebugPanel
          plan={plan}
          teamId={teamId}
          today={today}
          isAfter18={isAfter18}
          debugDate={debugDate}
          debugAfter18={debugAfter18}
          onSetDebugDate={setDebugDate}
          onSetDebugAfter18={setDebugAfter18}
          onResetDebug={resetDebug}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
        <div className="min-w-0 space-y-6">
          {/* Main Hero Card */}
          <section className={`p-5 sm:p-6 rounded-2xl border shadow-lg dark:shadow-2xl animate-fade-in ${HERO_STYLE[heroStatus.status]}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider opacity-80">
              {isAfter18 ? `${t('schedule.tomorrow')}` : t('schedule.today')} · {formatDate(heroDateKey, { weekday: 'long', day: 'numeric', month: 'long' })}
            </p>
            <div className="mt-3 flex items-center gap-4">
              <div className="w-14 h-14 shrink-0 rounded-2xl bg-white/70 dark:bg-neutral-950/40 flex items-center justify-center">
                <HeroIcon className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <h2 className="font-outfit font-extrabold text-2xl sm:text-3xl leading-tight">{t(`hero.${heroStatus.status}`)}</h2>
                {heroStatus.event && (
                  <p className="text-sm font-semibold flex items-center gap-1.5 text-violet-700 dark:text-violet-300">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    {heroStatus.event.name}
                  </p>
                )}
                {heroStatus.holiday && <p className="text-sm font-semibold">{heroStatus.holiday.name}</p>}
                {heroStatus.source.startsWith('personal-') && <p className="text-sm">{t('personal.changed')}</p>}
                {showNextOffice && (
                  <p className="text-xs font-semibold opacity-80 mt-1">{t('schedule.nextOffice', { date: formatDate(nextOffice) })}</p>
                )}
              </div>
            </div>
            {showOtherTeam && (
              <div className="mt-4 pt-4 border-t border-current/10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="opacity-70">{t('schedule.otherTeam')}:</span>
                  <TeamDot team={other} /> {teamName(other)} · {t(`otherTeamStatus.${heroOtherStatus.status}`)}
                </span>
              </div>
            )}
          </section>

          {/* Week View */}
          <Card
            icon={CalendarRange}
            title={t('schedule.week')}
            collapsed={!weekOpen}
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="lg:hidden"
                aria-expanded={weekOpen}
                aria-label={t('schedule.week')}
                onClick={() => setWeekOpen((o) => !o)}
              >
                <ChevronDown className={`w-4 h-4 transition-transform ${weekOpen ? 'rotate-180' : ''}`} />
              </Button>
            }
          >
            <div className={`${weekOpen ? 'block' : 'hidden lg:block'} space-y-5`}>
            <div className="flex items-center justify-between gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setWeekOffset((w) => w - 1)} aria-label={t('week.prev')}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <button
                type="button"
                onClick={() => setWeekOffset(0)}
                disabled={weekOffset === 0}
                title={t('week.current')}
                className="min-w-0 text-center disabled:cursor-default"
              >
                <span className="block font-outfit font-bold text-base text-neutral-900 dark:text-neutral-100">{weekLabel ?? weekRange}</span>
                {weekLabel && <span className="block text-xs font-semibold text-neutral-500 dark:text-neutral-400">{weekRange}</span>}
              </button>
              <Button type="button" variant="secondary" size="sm" onClick={() => setWeekOffset((w) => w + 1)} aria-label={t('week.next')}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
            <ul className="grid gap-2 sm:grid-cols-5 lg:grid-cols-1">
              {weekDays.map((k) => {
                const s = myStatus(k);
                const o = getDayStatus(plan, k, other.id);
                const overlap = s.status === 'office' && o.status === 'office';
                return (
                  <li key={k} className="min-w-0">
                    <button
                      type="button"
                      onClick={() => setSelected(k)}
                      className={`w-full h-full flex sm:flex-col lg:flex-row items-center sm:items-start lg:items-center justify-between gap-3 sm:gap-2 lg:gap-3 px-3.5 py-3 rounded-xl border text-left transition-all bg-neutral-100/80 text-neutral-800 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600 ${
                        k === today ? 'ring-2 ring-neutral-900 dark:ring-neutral-100' : ''
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-outfit font-bold text-sm">{formatDate(k, { weekday: 'long' })}</p>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate sm:whitespace-normal">
                          {formatDate(k, { day: 'numeric', month: 'short' })}
                          {s.event ? ` · ${s.event.name}` : ''}
                          {s.holiday ? ` · ${s.holiday.name}` : ''}
                          {overlap ? ` · ${s.source.startsWith('personal-') ? t('personal.overlap', { team: teamName(other) }) : t('schedule.bothInOffice')}` : ''}
                          {s.source.startsWith('personal-') ? ` · ${t('personal.changed')}` : ''}
                        </p>
                      </div>
                      <StatusBadge status={s.status} className="shrink-0" />
                    </button>
                  </li>
                );
              })}
          </ul>
            </div>
          </Card>
        </div>

        {/* Month View */}
        <Card
          icon={CalendarDays}
          title={t('schedule.month')}
          className="min-w-0"
          collapsed={!monthOpen}
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="lg:hidden"
              aria-expanded={monthOpen}
              aria-label={t('schedule.month')}
              onClick={() => setMonthOpen((o) => !o)}
            >
              <ChevronDown className={`w-4 h-4 transition-transform ${monthOpen ? 'rotate-180' : ''}`} />
            </Button>
          }
        >
          <div className={`${monthOpen ? 'block' : 'hidden lg:block'} space-y-5`}>
          <div className="grid grid-cols-3 gap-2">
            {['office', 'home', 'holiday'].map((k) => (
              <div key={k} className={`p-3 rounded-xl border text-center ${HERO_STYLE[k]}`}>
                <p className="font-outfit font-extrabold text-2xl leading-none">{monthCounts[k]}</p>
                <p className="text-[10px] font-bold uppercase tracking-wider mt-1">{t(`status.${k}`)}</p>
              </div>
            ))}
          </div>

          <MonthCalendar
            month={month}
            onMonthChange={setMonth}
            selectedKey={selected}
            onSelect={setSelected}
            getCellClass={(k) => {
              const base = STATUS[myStatus(k).status].cell;
              return findEvent(plan, k) ? `${base} ring-1 ring-inset ring-violet-500/60 dark:ring-violet-400/60` : base;
            }}
            renderExtra={(k) => {
              const st = myStatus(k).status;
              const Icon = STATUS_ICONS[st];
              const hasEvent = Boolean(findEvent(plan, k));
              const otherInOffice = getDayStatus(plan, k, other.id).status === 'office';
              return (
                <span className="flex items-center justify-center gap-1 h-3.5">
                  {hasEvent ? (
                    <Sparkles className="w-3 h-3 text-violet-600 dark:text-violet-300 shrink-0" />
                  ) : st !== 'weekend' ? (
                    <Icon className="w-3 h-3 opacity-80 shrink-0" />
                  ) : null}
                  {otherInOffice && <TeamDot team={other} className="w-1.5 h-1.5 shrink-0" />}
                </span>
              );
            }}
          />

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {['office', 'home', 'holiday', 'none'].map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
              <Sparkles className="w-3 h-3" /> {t('event.badge')}
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">
              <TeamDot team={other} className="w-1.5 h-1.5" /> {t('schedule.inOffice', { team: teamName(other) })}
            </span>
          </div>
          </div>
        </Card>
      </div>

      <DayDetailSheet
        plan={plan}
        dateKey={selected}
        onClose={() => setSelected(null)}
        personalStatus={selected ? myStatus(selected) : null}
        personalValue={personal.personalPlan.teams[teamId]?.dates[selected] || 'auto'}
        personalReady={personal.ready}
        personalMessage={personal.message}
        onSetPersonal={(value) => personal.change(teamId, 'dates', selected, value === 'auto' ? null : value)}
      />
    </div>
  );
}

import React, { useMemo, useState } from 'react';
import { Award, Calendar, Flame, Lock, RotateCcw, Sparkles, Timer, Trophy } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '@/store/AppContext';
import { Badge, Card, ProgressRing } from '@/components/ui/Primitives';
import { computeRangeConsistency, computeStreaksAndComeback, isHabitEligibleOnDate } from '@/lib/streaks';
import { ACHIEVEMENTS_CATALOG } from '@/data/achievementsCatalog';
import { shiftDateString } from '@/lib/timezone';

const RANGE_OPTIONS = [
  { id: 7, label: '7D' },
  { id: 30, label: '30D' },
  { id: 90, label: '90D' },
  { id: 365, label: 'Year' },
] as const;

export function ProgressPage() {
  const { workspace, todayDate } = useApp();
  if (!workspace) return null;
  return <ProgressPageInner workspace={workspace} todayDate={todayDate} />;
}

function ProgressPageInner({
  workspace,
  todayDate,
}: {
  workspace: NonNullable<ReturnType<typeof useApp>['workspace']>;
  todayDate: string;
}) {
  const [rangeDays, setRangeDays] = useState<number>(30);
  const [selectedCalDate, setSelectedCalDate] = useState<string>(todayDate);

  const { habits, habitLogs, comebackLogs, focusSessions, xpTransactions, unlockedAchievements } = workspace;

  const monthCalendar = useMemo(() => {
    const [yearStr, monthStr] = todayDate.split('-');
    const year = Number(yearStr);
    const monthIdx = Number(monthStr) - 1;
    const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();
    const firstDow = new Date(Date.UTC(year, monthIdx, 1)).getUTCDay();
    const cells: Array<{ date: string; day: number; pct: number; full: number; min: number; eligible: number } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const date = `${yearStr}-${monthStr}-${String(d).padStart(2, '0')}`;
      let eligible = 0;
      let full = 0;
      let min = 0;
      for (const h of habits) {
        if (!isHabitEligibleOnDate(h, date)) continue;
        eligible++;
        const log = habitLogs.find((l) => l.habitId === h.id && l.logDate === date);
        if (log?.status === 'completed') full++;
        else if (log?.status === 'minimum_completed') min++;
      }
      const pct = eligible === 0 ? 0 : Math.round(((full + min) / eligible) * 100);
      cells.push({ date, day: d, pct, full, min, eligible });
    }
    return cells;
  }, [habits, habitLogs, todayDate]);

  const selectedDayCell = monthCalendar.find((c) => c && c.date === selectedCalDate);

  const streaks = useMemo(
    () => computeStreaksAndComeback(habits, habitLogs, todayDate, comebackLogs),
    [habits, habitLogs, todayDate, comebackLogs]
  );

  const rangeStats = useMemo(
    () => computeRangeConsistency(habits, habitLogs, todayDate, rangeDays),
    [habits, habitLogs, todayDate, rangeDays]
  );

  const heatmapDays = useMemo(() => {
    return computeRangeConsistency(habits, habitLogs, todayDate, 84).dailySeries;
  }, [habits, habitLogs, todayDate]);

  // Cumulative XP Growth chart data
  const xpChartData = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of xpTransactions) {
      const d = tx.createdAt.slice(0, 10);
      map.set(d, (map.get(d) || 0) + tx.amount);
    }
    const series = [];
    let running = 0;
    const days = Math.min(rangeDays, 60);
    for (let i = days - 1; i >= 0; i--) {
      const d = shiftDateString(todayDate, -i);
      running += map.get(d) || 0;
      series.push({ date: d.slice(5), xp: running });
    }
    return series;
  }, [xpTransactions, rangeDays, todayDate]);

  // Per-habit consistency breakdown
  const habitPerformance = useMemo(() => {
    return habits
      .filter((h) => !h.archivedAt)
      .map((h) => {
        let eligible = 0;
        let full = 0;
        let min = 0;
        for (let i = 0; i < rangeDays; i++) {
          const d = shiftDateString(todayDate, -i);
          if (!isHabitEligibleOnDate(h, d)) continue;
          eligible++;
          const log = habitLogs.find((l) => l.habitId === h.id && l.logDate === d);
          if (log?.status === 'completed') full++;
          else if (log?.status === 'minimum_completed') min++;
        }
        const pct = eligible === 0 ? 0 : Math.round(((full + min) / eligible) * 100);
        return { id: h.id, name: h.name, eligible, full, min, pct };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [habits, habitLogs, rangeDays, todayDate]);

  const totalFocusHours = (
    focusSessions.filter((f) => f.completed).reduce((s, f) => s + f.actualMinutes, 0) / 60
  ).toFixed(1);

  const unlockedSet = new Set(unlockedAchievements.map((u) => u.achievementId));

  // Transformation timeline entries
  const timeline = useMemo(() => {
    const events: Array<{ date: string; title: string; detail: string; tone: 'emerald' | 'purple' | 'amber' }> = [];
    for (const u of unlockedAchievements) {
      const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === u.achievementId);
      if (def) {
        events.push({
          date: u.unlockedAt.slice(0, 10),
          title: `Achievement: ${def.name}`,
          detail: def.description,
          tone: 'amber',
        });
      }
    }
    for (const cb of comebackLogs) {
      events.push({
        date: cb.comebackDate,
        title: 'Never Miss Twice Comeback',
        detail: `Recovered after ${cb.recoveryDays} missed day(s) (+${cb.xpAwarded} XP)`,
        tone: 'purple',
      });
    }
    for (const r of workspace.dailyReflections.slice(0, 6)) {
      events.push({
        date: r.reflectionDate,
        title: 'Evening Reflection',
        detail: r.proudOf || r.accomplished || 'Saved private reflection.',
        tone: 'emerald',
      });
    }
    return events.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12);
  }, [unlockedAchievements, comebackLogs, workspace.dailyReflections]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-display">Personal Analytics & Progress</h1>
          <p className="text-xs text-zinc-400">
            Strictly private statistics calculated from eligible scheduled habits (planned rest days excluded).
          </p>
        </div>

        <div className="flex gap-1.5 rounded-xl bg-zinc-900 p-1 border border-white/10">
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRangeDays(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                rangeDays === opt.id ? 'bg-emerald-500 text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Top KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="flex items-center gap-3">
          <ProgressRing percent={rangeStats.consistencyPercent} size={64} strokeWidth={6} />
          <div>
            <div className="text-xs text-zinc-400">{rangeDays}d Consistency</div>
            <div className="text-sm font-semibold text-white">
              {rangeStats.fullTotal} full • {rangeStats.minimumTotal} min
            </div>
          </div>
        </Card>

        <Card className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Flame className="h-3.5 w-3.5 text-amber-400" /> Streak Record
          </div>
          <div className="text-2xl font-bold font-display text-white">{streaks.currentStreak} days</div>
          <div className="text-[11px] text-emerald-400">Longest: {streaks.longestStreak} days</div>
        </Card>

        <Card className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <RotateCcw className="h-3.5 w-3.5 text-purple-400" /> Comebacks
          </div>
          <div className="text-2xl font-bold font-display text-white">{streaks.totalComebacks}</div>
          <div className="text-[11px] text-purple-300">Total habits: {streaks.totalCompletedHabits}</div>
        </Card>

        <Card className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Timer className="h-3.5 w-3.5 text-emerald-400" /> Deep Focus
          </div>
          <div className="text-2xl font-bold font-display text-white">{totalFocusHours} hrs</div>
          <div className="text-[11px] text-zinc-400">
            {focusSessions.filter((f) => f.completed).length} completed blocks
          </div>
        </Card>
      </div>

      {/* Monthly Interactive Calendar View */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-display font-bold text-sm flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-purple-400" /> Monthly Discipline Calendar ({todayDate.slice(0, 7)})
          </h2>
          {selectedDayCell && (
            <span className="text-xs text-zinc-300">
              <strong>{selectedDayCell.date}</strong>: {selectedDayCell.full} full, {selectedDayCell.min} min / {selectedDayCell.eligible} eligible ({selectedDayCell.pct}%)
            </span>
          )}
        </div>
        <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] text-zinc-500">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {monthCalendar.map((cell, idx) =>
            cell ? (
              <button
                key={cell.date}
                type="button"
                onClick={() => setSelectedCalDate(cell.date)}
                className={`h-9 rounded-lg text-xs font-medium border transition-all cursor-pointer ${
                  cell.date === selectedCalDate ? 'ring-2 ring-emerald-400' : ''
                } ${
                  cell.pct >= 90
                    ? 'bg-emerald-500/35 border-emerald-400/50 text-emerald-100'
                    : cell.pct > 0
                      ? 'bg-purple-500/25 border-purple-400/40 text-purple-100'
                      : 'bg-zinc-900/70 border-white/5 text-zinc-400'
                }`}
              >
                {cell.day}
              </button>
            ) : (
              <div key={`empty-${idx}`} />
            )
          )}
        </div>
      </Card>

      {/* GitHub-Style 12-Week Contribution Heatmap */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-bold text-sm flex items-center gap-1.5">
            <Calendar className="h-4 w-4 text-emerald-400" /> 12-Week Discipline Heatmap
          </h2>
          <span className="text-[11px] text-zinc-400">Darker emerald = higher daily completion</span>
        </div>
        <div className="grid grid-cols-12 sm:grid-cols-21 gap-1.5">
          {heatmapDays.map((day) => {
            const levelClass =
              day.completionPercent >= 90
                ? 'bg-emerald-400'
                : day.completionPercent >= 60
                  ? 'bg-emerald-500/75'
                  : day.completionPercent >= 25
                    ? 'bg-emerald-700/70'
                    : day.totalCompletedCount > 0
                      ? 'bg-purple-500/60'
                      : 'bg-zinc-800/80';
            return (
              <div
                key={day.date}
                title={`${day.date}: ${day.completionPercent}% (${day.fullCompletedCount} full, ${day.minimumCompletedCount} min)`}
                className={`aspect-square rounded-sm ${levelClass} transition-colors`}
              />
            );
          })}
        </div>
      </Card>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="space-y-3">
          <h3 className="font-display font-bold text-sm">Daily Completion %</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rangeStats.dailySeries.slice(-14)}>
                <XAxis dataKey="date" tickFormatter={(v) => String(v).slice(5)} stroke="#71717a" fontSize={10} />
                <YAxis stroke="#71717a" fontSize={10} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="completionPercent" name="Completion %" fill="#10b981" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="space-y-3">
          <h3 className="font-display font-bold text-sm">XP Growth Curve</h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={xpChartData}>
                <XAxis dataKey="date" stroke="#71717a" fontSize={10} />
                <YAxis stroke="#71717a" fontSize={10} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#18181b', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12 }}
                />
                <Area type="monotone" dataKey="xp" name="Cumulative XP" stroke="#a855f7" fill="#a855f7" fillOpacity={0.22} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Per-Habit Performance */}
      {habitPerformance.length > 0 && (
        <Card className="space-y-3">
          <h3 className="font-display font-bold text-sm">Habit-Specific Consistency ({rangeDays}d)</h3>
          <div className="space-y-2.5">
            {habitPerformance.map((hp) => (
              <div key={hp.id} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-zinc-200">{hp.name}</span>
                  <span className="text-zinc-400">
                    <strong className="text-emerald-400">{hp.pct}%</strong> ({hp.full} full, {hp.min} min / {hp.eligible} eligible)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-purple-500"
                    style={{ width: `${hp.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Achievements Grid */}
      <Card className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base flex items-center gap-2">
            <Trophy className="h-4.5 w-4.5 text-amber-400" /> Achievements ({unlockedAchievements.length}/{ACHIEVEMENTS_CATALOG.length})
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {ACHIEVEMENTS_CATALOG.map((ach) => {
            const isUnlocked = unlockedSet.has(ach.id);
            const record = unlockedAchievements.find((u) => u.achievementId === ach.id);
            return (
              <div
                key={ach.id}
                className={`rounded-xl border p-3.5 space-y-1.5 transition-all ${
                  isUnlocked
                    ? 'border-amber-400/40 bg-amber-500/10'
                    : 'border-white/10 bg-zinc-900/50 opacity-65'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-xs flex items-center gap-1.5">
                    {isUnlocked ? (
                      <Award className="h-4 w-4 text-amber-400 shrink-0" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                    )}
                    {ach.name}
                  </span>
                  <Badge tone={isUnlocked ? 'amber' : 'default'}>+{ach.xpReward} XP</Badge>
                </div>
                <p className="text-[11px] text-zinc-400">{ach.description}</p>
                {record && (
                  <div className="text-[10px] text-amber-300">Unlocked {record.unlockedAt.slice(0, 10)}</div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Personal Transformation Timeline */}
      <Card className="space-y-3">
        <h3 className="font-display font-bold text-sm flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-purple-400" /> Personal Transformation Timeline
        </h3>
        {timeline.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Complete habits, log comebacks, and save evening reflections to watch your transformation timeline unfold.
          </p>
        ) : (
          <div className="space-y-2.5 border-l-2 border-white/10 pl-4">
            {timeline.map((ev, i) => (
              <div key={i} className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Badge tone={ev.tone}>{ev.date}</Badge>
                  <span className="text-xs font-semibold text-zinc-100">{ev.title}</span>
                </div>
                <p className="text-xs text-zinc-400">{ev.detail}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

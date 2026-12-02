import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import { useCreateBattle, type ChallengeInput, type StakeTexts } from '../lib/api'
import { useInviteLink } from '../lib/invite'
import DateRangeField, { type DateRangeValue } from '../components/DateRangeField'
import { addDaysISO, daysBetween, todayISO } from '../lib/dates'
import StakeInputs from '../components/StakeInputs'
import HabitPicker from '../components/HabitPicker'
import {
  habitKey,
  habitName,
  isPeriodValid,
  MAX_HABITS,
} from '../components/CreateHabitUtils'
import CreateHabitCard from '../components/CreateHabitCard'
import CreateStickyCta, { CreateStickySpacer } from '../components/CreateStickyCta'
import CreateShareSuccess from '../components/CreateShareSuccess'
import { stakesFilled } from '../lib/stakes'
import { haptic } from '../lib/telegram'

/** Standart jazo chegarasi — backend `penalty_threshold` bilan bir xil (SPEC §17). */
const PENALTY_THRESHOLD = 50

const sectionLabel = 'mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase'

/**
 * Davr bo'yicha rejadagi odatlar soni — backend hisobining aksi:
 * har kun × har odat, "muayyan kunlar" bo'lsa faqat o'sha hafta kunlari.
 */
function plannedCount(items: ChallengeInput[], start: string, end: string): number {
  const days = daysBetween(start, end)
  let total = 0
  for (let i = 0; i < days; i++) {
    // 0 = Dushanba (backend bilan bir xil)
    const weekday = (new Date(`${addDaysISO(start, i)}T00:00:00`).getDay() + 6) % 7
    for (const c of items) {
      if (c.cadence === 'daily' || c.weekdays.includes(weekday)) total++
    }
  }
  return total
}

export default function NewBattlePage() {
  const { t } = useTranslation()
  const create = useCreateBattle()

  const [title, setTitle] = useState('')
  // Davr aynan sanalar bilan (SPEC §3 "erkin sana"); default — bugundan 1 hafta
  const [period, setPeriod] = useState<DateRangeValue>(() => {
    const start = todayISO()
    return { start, end: addDaysISO(start, 6) }
  })
  const [items, setItems] = useState<ChallengeInput[]>([])
  /** Yozilgan-u hali "+" bosilmagan odat nomi */
  const [pending, setPending] = useState<ChallengeInput | null>(null)
  const [stakesOn, setStakesOn] = useState(false)
  const [stakes, setStakes] = useState<StakeTexts>({ prize: '', penalty: '' })
  const [created, setCreated] = useState<{
    id: number
    token: string
    title: string
    withStakes: boolean
  } | null>(null)

  const invite = useInviteLink('battle', created?.token)

  /**
   * Yozilgan-u hali qo'shilmagan nom ham hisobga olinadi — aks holda
   * foydalanuvchi nom yozib "Duel yaratish"ni bosadi va yozgani yo'qoladi.
   */
  const allItems =
    pending && items.length < MAX_HABITS && !items.some((c) => habitKey(c) === habitKey(pending))
      ? [...items, pending]
      : items

  const first = allItems[0]
  const defaultTitle = (
    first ? t('create2.defaultTitle', { habit: habitName(first, t) }) : t('create2.fallbackTitle')
  ).slice(0, 120)

  const days = daysBetween(period.start, period.end)
  const planned = plannedCount(allItems, period.start, period.end)
  const allDaily = allItems.every((c) => c.cadence === 'daily')
  const noDays = allItems.find((c) => c.cadence === 'weekly_days' && c.weekdays.length === 0)

  const reason: string | null = !allItems.length
    ? t('create2.needHabit')
    : noDays
      ? t('habits.needDays', { name: habitName(noDays, t) })
      : !isPeriodValid(period)
        ? t('create2.badPeriod')
        : stakesOn && !stakesFilled(stakes)
          ? t('create2.needStakes')
          : null

  function updateItem(idx: number, next: ChallengeInput) {
    setItems((cur) => cur.map((c, i) => (i === idx ? next : c)))
  }

  function submit() {
    if (reason || create.isPending) {
      haptic.warning()
      return
    }
    const finalTitle = title.trim() || defaultTitle
    create.mutate(
      {
        title: finalTitle,
        start_date: period.start,
        end_date: period.end,
        challenges: allItems.map((c) => ({
          ...c,
          description: c.description?.trim() || null,
          weekdays: c.cadence === 'weekly_days' ? c.weekdays : [],
        })),
        // Garov o'chiq — garovsiz duel, do'st qabul qilishi bilan boshlanadi
        stakes: stakesOn
          ? { prize: stakes.prize.trim(), penalty: stakes.penalty.trim() }
          : null,
      },
      {
        onSuccess: (r) => {
          haptic.success()
          setCreated({
            id: r.battle.id,
            token: r.invite_token,
            title: r.battle.title || finalTitle,
            withStakes: stakesOn,
          })
        },
      },
    )
  }

  // --- Taklif ekrani ---
  if (created) {
    return (
      <PageTransition>
        <CreateShareSuccess
          emoji="⚔️"
          title={t('create2.createdTitle')}
          body={created.withStakes ? t('create2.createdBodyStakes') : t('create2.createdBody')}
          link={invite.link}
          ready={invite.ready}
          shareText={t('create2.shareText', { title: created.title })}
          shareLabel={t('create2.share')}
          goLabel={t('create2.goDuel')}
          goTo={`/battle/${created.id}`}
        />
      </PageTransition>
    )
  }

  // --- Forma ---
  return (
    <PageTransition>
      <header className="px-5 pt-6 pb-4">
        <h1 className="font-display text-2xl">{t('create2.title')}</h1>
      </header>

      <div className="space-y-7 px-5">
        {/* 1. Odatlar */}
        <section>
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              {t('create2.habits')}
            </h2>
            <span className="tabular font-mono text-xs text-muted">
              {items.length}/{MAX_HABITS}
            </span>
          </div>

          {items.length > 0 && (
            <div className="mb-4 space-y-2">
              {items.map((c, idx) => (
                <CreateHabitCard
                  key={habitKey(c)}
                  item={c}
                  onChange={(next) => updateItem(idx, next)}
                  onRemove={() => setItems((cur) => cur.filter((_, i) => i !== idx))}
                />
              ))}
            </div>
          )}

          <HabitPicker selected={items} onChange={setItems} onPendingChange={setPending} />
        </section>

        {/* 2. Muddat */}
        <section>
          <h2 className={sectionLabel}>{t('create2.period')}</h2>
          <DateRangeField value={period} onChange={setPeriod} />
        </section>

        {/* 3. Garov — ixtiyoriy (SPEC §17) */}
        <section>
          <button
            type="button"
            role="switch"
            aria-checked={stakesOn}
            onClick={() => {
              haptic.select()
              setStakesOn((v) => !v)
            }}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left"
          >
            <span className="text-xl">🤝</span>
            <span className="flex-1">
              <span className="block text-sm font-medium">
                {t('create2.stakesToggle')}{' '}
                <span className="font-normal text-muted">({t('create2.optional')})</span>
              </span>
              <span className="mt-0.5 block text-xs text-muted">
                {stakesOn ? t('stakes.sectionHint') : t('create2.stakesOffHint')}
              </span>
            </span>
            <span
              aria-hidden
              className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${
                stakesOn ? 'bg-you' : 'bg-surface-2'
              }`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-text transition-[left] ${
                  stakesOn ? 'left-[1.125rem]' : 'left-0.5'
                }`}
              />
            </span>
          </button>

          {stakesOn && (
            <div className="mt-3">
              <StakeInputs value={stakes} onChange={setStakes} threshold={PENALTY_THRESHOLD} />
              {planned > 0 && (
                <p className="mt-2 rounded-xl bg-reject/5 px-3 py-2 text-xs text-muted">
                  ⚡{' '}
                  {allDaily
                    ? t('stakes.planMath', {
                        habits: allItems.length,
                        days,
                        total: planned,
                        limit: Math.floor((planned * PENALTY_THRESHOLD) / 100),
                      })
                    : t('stakes.planTotal', {
                        total: planned,
                        limit: Math.floor((planned * PENALTY_THRESHOLD) / 100),
                      })}
                </p>
              )}
            </div>
          )}
        </section>

        {/* 4. Nomi — ixtiyoriy, bo'sh bo'lsa birinchi odatdan yasaladi */}
        <section>
          <h2 className={sectionLabel}>
            {t('create2.name')}{' '}
            <span className="font-normal tracking-normal normal-case">
              · {t('create2.optional')}
            </span>
          </h2>
          <input
            value={title}
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={defaultTitle}
            className="w-full rounded-2xl border border-line bg-surface px-4 py-3 text-text outline-none focus:border-you"
          />
        </section>
      </div>

      <CreateStickySpacer />
      <CreateStickyCta
        label={t('create2.create')}
        pendingLabel={t('create2.creating')}
        pending={create.isPending}
        disabledReason={reason}
        onClick={submit}
      />
    </PageTransition>
  )
}

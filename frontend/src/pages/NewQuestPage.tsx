import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import { type ChallengeInput } from '../lib/api'
import { useCreateQuest } from '../lib/quests'
import { useInviteLink } from '../lib/invite'
import DateRangeField, { type DateRangeValue } from '../components/DateRangeField'
import { addDaysISO, todayISO } from '../lib/dates'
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
import { haptic } from '../lib/telegram'

const GOALS = [50, 70, 80, 90, 100]

const sectionLabel = 'mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase'

export default function NewQuestPage() {
  const { t } = useTranslation()
  const create = useCreateQuest()

  const [title, setTitle] = useState('')
  // Davr aynan sanalar bilan; missiya uchun default — 30 kun
  const [period, setPeriod] = useState<DateRangeValue>(() => {
    const start = todayISO()
    return { start, end: addDaysISO(start, 29) }
  })
  const [goal, setGoal] = useState(80)
  const [items, setItems] = useState<ChallengeInput[]>([])
  /** Yozilgan-u hali "+" bosilmagan odat nomi */
  const [pending, setPending] = useState<ChallengeInput | null>(null)
  const [created, setCreated] = useState<{ id: number; token: string; title: string } | null>(
    null,
  )

  // Bot username backend .env dan keladi (build flagidan emas)
  const invite = useInviteLink('quest', created?.token)

  /**
   * Yozilgan-u hali qo'shilmagan nom ham hisobga olinadi — aks holda
   * foydalanuvchi odat nomini yozib "Boshlash"ni bosadi va yozgani yo'qoladi.
   */
  const allItems =
    pending && items.length < MAX_HABITS && !items.some((c) => habitKey(c) === habitKey(pending))
      ? [...items, pending]
      : items

  const first = allItems[0]
  const defaultTitle = (
    first
      ? t('create2.quest.defaultTitle', { habit: habitName(first, t) })
      : t('create2.quest.fallbackTitle')
  ).slice(0, 120)

  const noDays = allItems.find((c) => c.cadence === 'weekly_days' && c.weekdays.length === 0)
  const reason: string | null = !allItems.length
    ? t('create2.needHabit')
    : noDays
      ? t('habits.needDays', { name: habitName(noDays, t) })
      : !isPeriodValid(period)
        ? t('create2.badPeriod')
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
        goal_percent: goal,
        challenges: allItems.map((c) => ({
          ...c,
          description: c.description?.trim() || null,
          weekdays: c.cadence === 'weekly_days' ? c.weekdays : [],
        })),
      },
      {
        onSuccess: (r) => {
          haptic.success()
          setCreated({
            id: r.quest.id,
            token: r.invite_token,
            title: r.quest.title || finalTitle,
          })
        },
      },
    )
  }

  // --- Guvoh chaqirish ekrani ---
  if (created) {
    return (
      <PageTransition>
        <CreateShareSuccess
          emoji="🎯"
          tone="witness"
          title={t('create2.quest.createdTitle')}
          body={t('create2.quest.createdBody')}
          hint={t('quest.witnessHint')}
          link={invite.link}
          ready={invite.ready}
          shareText={t('create2.quest.shareText', { title: created.title })}
          shareLabel={t('create2.quest.share')}
          goLabel={t('create2.quest.goQuest')}
          goTo={`/quest/${created.id}`}
        />
      </PageTransition>
    )
  }

  // --- Forma ---
  return (
    <PageTransition>
      <header className="px-5 pt-6 pb-4">
        <h1 className="font-display text-2xl">{t('create2.quest.title')}</h1>
        <p className="mt-1 text-sm text-muted">🎯 {t('quest.tagline')}</p>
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

        {/* 3. Maqsad foizi */}
        <section>
          <h2 className={sectionLabel}>{t('questCreate.goal')}</h2>
          <div className="mb-2 flex gap-1.5">
            {GOALS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  haptic.select()
                  setGoal(g)
                }}
                aria-pressed={goal === g}
                className={`tabular min-h-11 flex-1 rounded-xl border font-mono text-sm transition ${
                  goal === g
                    ? 'border-you bg-you/10 text-you'
                    : 'border-line bg-surface text-muted'
                }`}
              >
                {g}%
              </button>
            ))}
          </div>
          <p className="text-xs text-muted">{t('questCreate.goalHint')}</p>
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
        label={t('create2.quest.create')}
        pendingLabel={t('create2.creating')}
        pending={create.isPending}
        disabledReason={reason}
        onClick={submit}
      />
    </PageTransition>
  )
}

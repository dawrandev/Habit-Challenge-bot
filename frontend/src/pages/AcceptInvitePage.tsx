import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useAcceptInvite, useInvite, type Challenge, type StakeTexts, type User } from '../lib/api'
import StakeInputs from '../components/StakeInputs'
import { stakesFilled } from '../lib/stakes'
import { daysBetween } from '../lib/dates'
import { haptic } from '../lib/telegram'

/** API xatosidan HTTP status ("409: {...}" → 409). */
function statusOf(err: unknown): number | null {
  const m = err instanceof Error ? /^(\d{3}):/.exec(err.message) : null
  return m ? Number(m[1]) : null
}

function dayMonth(t: TFunction, iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-')
  const months = t('flowDates.months', { returnObjects: true }) as unknown
  const name = Array.isArray(months) ? String(months[Number(m) - 1] ?? m) : m
  return t('flowDates.dayMonth', { d: Number(d), m: name })
}

function cadenceText(t: TFunction, c: Challenge): string {
  if (c.cadence !== 'weekly_days' || !c.weekdays?.length) return t('flowDates.daily')
  const names = t('weekdays', { returnObjects: true }) as unknown
  const list = Array.isArray(names) ? names : []
  return [...c.weekdays]
    .sort((a, b) => a - b)
    .map((i) => String(list[i] ?? i))
    .join(', ')
}

/** Davr: "12-dek — 18-dek · 7 kun" — taklif ekranlari uchun umumiy. */
export function InvitePeriod({ start, end }: { start: string; end: string }) {
  const { t } = useTranslation()
  const days = daysBetween(start.slice(0, 10), end.slice(0, 10))
  return (
    <p className="text-sm text-muted">
      📅 {t('flowDates.range', { start: dayMonth(t, start), end: dayMonth(t, end) })}
      <span className="mx-1.5 text-line">•</span>
      {t('flowDates.nDays', { count: days })}
    </p>
  )
}

/** Odatlar ro'yxati: ikon + nom + jadval + eslatma vaqti. */
export function InviteHabits({ title, challenges }: { title: string; challenges: Challenge[] }) {
  const { t } = useTranslation()
  return (
    <section>
      <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">{title}</p>
      <div className="space-y-2">
        {challenges.map((c) => (
          <div
            key={c.id}
            className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-xl">
              {c.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {c.template_key ? t(`tpl.${c.template_key}`) : c.name}
              </p>
              <p className="truncate text-xs text-muted">
                {cadenceText(t, c)}
                {c.remind_at && ` · ⏰ ${c.remind_at.slice(0, 5)}`}
              </p>
              {c.description && <p className="mt-0.5 text-xs text-muted">{c.description}</p>}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Chaqiruvchi: avatar + ism + "seni ... chaqiryapti". */
export function InviteHost({ user, text, tone }: { user: User | null; text: string; tone: 'rival' | 'you' }) {
  const name = user?.first_name ?? '—'
  const ring = tone === 'rival' ? 'text-rival ring-rival' : 'text-you ring-you'
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <div
        className={`grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-surface-2 font-display text-3xl ring-2 ${ring}`}
      >
        {user?.photo_url ? (
          <img src={user.photo_url} alt="" className="h-full w-full object-cover" />
        ) : (
          (name[0] ?? '?').toUpperCase()
        )}
      </div>
      <p className="text-sm text-muted">
        <span className={`font-display text-base ${tone === 'rival' ? 'text-rival' : 'text-you'}`}>{name}</span>{' '}
        {text}
      </p>
    </div>
  )
}

/** Taklif ochilmaganda: topilmadi / yopilgan / allaqachon a'zo. */
export function InviteState({
  icon,
  title,
  hint,
  action,
}: {
  icon: string
  title: string
  hint?: string
  action: { label: string; onClick: () => void }
}) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg px-8 text-center">
      <div className="w-full max-w-xs">
        <p className="mb-3 text-5xl">{icon}</p>
        <p className="mb-1.5 font-display text-xl">{title}</p>
        {hint && <p className="text-sm text-muted">{hint}</p>}
        <button
          type="button"
          onClick={action.onClick}
          className="mt-6 min-h-12 w-full rounded-2xl bg-you px-6 py-3 font-semibold text-bg transition active:scale-[0.98]"
        >
          {action.label}
        </button>
      </div>
    </div>
  )
}

export function InviteSpinner({ tone }: { tone: 'you' | 'witness' }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-bg text-muted">
      <div
        className={`h-8 w-8 animate-spin rounded-full border-2 border-line ${tone === 'you' ? 'border-t-you' : 'border-t-witness'}`}
      />
    </div>
  )
}

function StakeRow({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 px-4 py-3">
      <span className="text-xl leading-none">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted">{label}</p>
        <p className="text-sm font-medium break-words">{children}</p>
      </div>
    </div>
  )
}

export default function AcceptInvitePage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { data, isLoading, isError, error } = useInvite(token!)
  const accept = useAcceptInvite()
  const [counter, setCounter] = useState(false)
  const [stakes, setStakes] = useState<StakeTexts>({ prize: '', penalty: '' })
  // Qabul paytida 409 kelsa — taklif yopilgan ekraniga o'tamiz
  const [closed, setClosed] = useState(false)

  const goHome = () => navigate('/', { replace: true })

  if (isLoading) return <InviteSpinner tone="you" />

  if (isError || !data) {
    const closedNow = statusOf(error) === 409
    return (
      <InviteState
        icon={closedNow ? '🔒' : '🤷'}
        title={closedNow ? t('invite2.closedTitle') : t('invite2.notFoundTitle')}
        hint={closedNow ? t('invite2.closedHint') : t('invite2.notFoundHint')}
        action={{ label: t('invite2.home'), onClick: goHome }}
      />
    )
  }

  if (data.already_participant) {
    return (
      <InviteState
        icon="⚔️"
        title={t('invite2.alreadyIn')}
        action={{
          label: t('invite2.toDuel'),
          onClick: () => navigate(`/battle/${data.battle.id}`, { replace: true }),
        }}
      />
    )
  }

  // Taklif faqat 'pending' holatida ochiq (backend acceptByToken bilan bir xil)
  if (closed || data.battle.status !== 'pending') {
    return (
      <InviteState
        icon="🔒"
        title={t('invite2.closedTitle')}
        hint={t('invite2.closedHint')}
        action={{ label: t('invite2.home'), onClick: goHome }}
      />
    )
  }

  const terms = data.stakes
  const canCounter = stakesFilled(stakes)

  function run(stakesArg: Parameters<typeof accept.mutate>[0]['stakes']) {
    haptic.tap()
    accept.mutate(
      { token: token!, stakes: stakesArg },
      {
        onSuccess: (r) => {
          haptic.success()
          navigate(`/battle/${r.battle_id}`, { replace: true })
        },
        // 409 — yopilgan ekran; boshqa xatolar global toast'da
        onError: (err) => {
          if (statusOf(err) === 409) setClosed(true)
        },
      },
    )
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-bg px-5 pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-1 flex-col gap-5"
      >
        <p className="text-center text-xs font-semibold tracking-[0.14em] text-muted uppercase">
          ⚔️ {t('invite2.title')}
        </p>

        <InviteHost user={data.creator} text={t('invite2.invites')} tone="rival" />

        <div className="text-center">
          <h1 className="mb-1 font-display text-2xl break-words">{data.battle.title}</h1>
          <InvitePeriod start={data.battle.start_date} end={data.battle.end_date} />
        </div>

        <InviteHabits title={t('invite2.habits')} challenges={data.challenges} />

        {terms && (terms.prize || terms.penalty) && (
          <section>
            <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              🤝 {t('invite2.stakes')}
            </p>
            <div className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {terms.prize && (
                <StakeRow icon="🏆" label={t('invite2.prize')}>
                  {terms.prize}
                </StakeRow>
              )}
              {terms.penalty && (
                <StakeRow
                  icon="⚡"
                  label={`${t('invite2.penalty')} · ${t('invite2.penaltyRule', { n: terms.threshold })}`}
                >
                  {terms.penalty}
                </StakeRow>
              )}
            </div>
          </section>
        )}

        <p className="text-center text-xs text-muted">{t('invite2.how')}</p>

        {counter && terms && (
          <section>
            <p className="mb-3 text-sm text-muted">{t('invite2.counterHint')}</p>
            <StakeInputs value={stakes} onChange={setStakes} threshold={terms.threshold} />
          </section>
        )}

        {/* Amallar */}
        <div className="mt-auto flex flex-col gap-2 pt-2">
          {counter ? (
            <>
              <button
                type="button"
                onClick={() =>
                  canCounter && run({ prize: stakes.prize.trim(), penalty: stakes.penalty.trim() })
                }
                disabled={!canCounter || accept.isPending}
                className="min-h-14 rounded-2xl bg-you px-4 py-3.5 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-50"
              >
                {accept.isPending ? '…' : t('invite2.counterSend')}
              </button>
              <button
                type="button"
                onClick={() => setCounter(false)}
                disabled={accept.isPending}
                className="min-h-12 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-medium text-text transition active:scale-[0.98]"
              >
                {t('invite2.counterBack')}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => run(terms ? { agree: true } : undefined)}
                disabled={accept.isPending}
                className="min-h-14 rounded-2xl bg-you px-4 py-3.5 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-60"
              >
                {accept.isPending ? '…' : terms ? t('invite2.acceptTerms') : t('invite2.accept')}
              </button>
              {terms && (
                <button
                  type="button"
                  onClick={() => {
                    haptic.select()
                    setCounter(true)
                  }}
                  disabled={accept.isPending}
                  className="min-h-12 rounded-2xl border border-line bg-surface px-4 py-3 text-sm font-medium text-text transition active:scale-[0.98]"
                >
                  {t('invite2.counter')}
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={goHome}
            disabled={accept.isPending}
            className="min-h-11 px-4 py-2 text-sm text-muted"
          >
            {t('invite2.decline')}
          </button>
        </div>
      </motion.div>
    </div>
  )
}

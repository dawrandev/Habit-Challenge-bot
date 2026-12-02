import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { useLateTasks, type LateTask } from '../lib/api'
import { useServerDay } from '../lib/day'
import { haptic } from '../lib/telegram'

function dayMonth(t: TFunction, iso: string): string {
  const [, m, d] = iso.slice(0, 10).split('-')
  const months = t('flowDates.months', { returnObjects: true }) as unknown
  const name = Array.isArray(months) ? String(months[Number(m) - 1] ?? m) : m
  return t('flowDates.dayMonth', { d: Number(d), m: name })
}

/**
 * Qachongacha yuborsa bo'ladi — joriy ilova kuni tugaguncha (server `ends_at`).
 * Yarim tunda tugasa "kun oxirigacha", aks holda soat bilan.
 */
function deadline(t: TFunction, endsAt?: string): string | null {
  if (!endsAt) return null
  const end = new Date(endsAt)
  if (Number.isNaN(end.getTime())) return null
  const hh = String(end.getHours()).padStart(2, '0')
  const mm = String(end.getMinutes()).padStart(2, '0')
  if (hh === '00' && mm === '00') return t('late2.untilEnd')
  const time = `${hh}:${mm}`
  return end.toDateString() === new Date().toDateString()
    ? t('late2.untilToday', { time })
    : t('late2.untilTomorrow', { time })
}

/**
 * Kechagi hisobotlar (SPEC §18) — bajarib, yuborishni unutganlar uchun.
 *
 * `context` berilsa — faqat o'sha duel/missiya; berilmasa (Asosiy sahifa) —
 * hammasi, qaysi duel/missiyadan ekani bilan.
 */
export default function LateTasks({
  context,
  className = '',
}: {
  context?: { key: 'battle' | 'quest'; id: number }
  className?: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data } = useLateTasks()
  const { data: day } = useServerDay()

  const items = (data ?? []).filter(
    (x) => !context || (x.context.key === context.key && x.context.id === context.id),
  )
  if (!items.length) return null

  const label = (x: LateTask) =>
    x.challenge.template_key ? t(`tpl.${x.challenge.template_key}`) : x.challenge.name
  const until = deadline(t, day?.ends_at)

  return (
    <section className={`rise-in px-5 ${className}`}>
      <div className="rounded-2xl border border-witness/40 bg-surface p-4">
        <p className="font-display text-base">🕊 {t('late2.title')}</p>
        <p className="mt-0.5 mb-3 text-xs text-muted">
          {t('late2.hint')}
          {until && <span className="font-semibold text-witness"> {until}.</span>}
        </p>
        <div className="space-y-2">
          {items.map((x) => (
            <button
              key={`${x.context.key}-${x.challenge.id}-${x.day}`}
              type="button"
              onClick={() => {
                haptic.tap()
                navigate(
                  `/${x.context.key}/${x.context.id}/proof/${x.challenge.id}?type=${
                    x.challenge.proof_type ?? 'camera'
                  }&day=${x.day}`,
                )
              }}
              className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface-2 px-3.5 py-3 text-left transition active:scale-[0.98]"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface text-xl">
                {x.challenge.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{label(x)}</span>
                <span className="block truncate text-xs text-muted">
                  {t('flowDates.yesterday')} · {dayMonth(t, x.day)}
                  {!context && ` · ${x.context.title}`}
                </span>
                {x.status === 'rejected' && (
                  <span className="block truncate text-xs text-reject">✕ {t('late2.rejected')}</span>
                )}
              </span>
              <span className="shrink-0 rounded-full bg-witness px-3 py-2 text-xs font-semibold text-bg">
                📸 {t('late2.send')}
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

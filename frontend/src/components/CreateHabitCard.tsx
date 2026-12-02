import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ChallengeInput } from '../lib/api'
import { haptic } from '../lib/telegram'
import RemindTimeField from './RemindTimeField'
import { cadenceSummary, habitName } from './CreateHabitUtils'

/**
 * Tanlangan odat — bir qatorga yig'ilgan: belgi, nom, chastota, eslatma.
 * "Sozlash" izoh / chastota / kunlar / eslatmani ochadi.
 */
export default function CreateHabitCard({
  item,
  onChange,
  onRemove,
}: {
  item: ChallengeInput
  onChange: (next: ChallengeInput) => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const weekdays = t('weekdays', { returnObjects: true }) as string[]
  const noDays = item.cadence === 'weekly_days' && item.weekdays.length === 0

  function toggleDay(day: number) {
    haptic.select()
    const has = item.weekdays.includes(day)
    onChange({
      ...item,
      weekdays: has
        ? item.weekdays.filter((d) => d !== day)
        : [...item.weekdays, day].sort((a, b) => a - b),
    })
  }

  const seg = (on: boolean) =>
    `min-h-10 flex-1 rounded-xl border text-sm transition ${
      on ? 'border-you bg-you/10 text-you' : 'border-line text-muted'
    }`

  return (
    <div
      className={`rounded-2xl border bg-surface ${noDays ? 'border-reject/60' : 'border-line'}`}
    >
      <div className="flex items-center gap-1 py-1 pl-3">
        <span className="text-xl leading-none">{item.icon}</span>
        <button
          type="button"
          onClick={() => {
            haptic.tap()
            setOpen((o) => !o)
          }}
          aria-expanded={open}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center px-2 text-left"
        >
          <span className="truncate text-sm font-medium">{habitName(item, t)}</span>
          <span className={`truncate text-xs ${noDays ? 'text-reject' : 'text-muted'}`}>
            {cadenceSummary(item, t)}
            {item.remind_at ? ` · ⏰ ${item.remind_at}` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            haptic.tap()
            setOpen((o) => !o)
          }}
          className={`min-h-10 shrink-0 rounded-xl px-2.5 text-xs font-medium ${
            open ? 'text-you' : 'text-muted'
          }`}
        >
          {open ? t('habits.hide') : t('habits.settings')}
        </button>
        <button
          type="button"
          onClick={() => {
            haptic.tap()
            onRemove()
          }}
          aria-label={t('habits.remove')}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-muted"
        >
          ✕
        </button>
      </div>

      {open && (
        <div className="space-y-3 border-t border-line px-3 pt-3 pb-3">
          <input
            value={item.description ?? ''}
            onChange={(e) => onChange({ ...item, description: e.target.value })}
            placeholder={t('crud.descPlaceholder')}
            maxLength={200}
            className="w-full rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm outline-none focus:border-you"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...item, cadence: 'daily' })}
              className={seg(item.cadence === 'daily')}
            >
              {t('create.everyDay')}
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...item, cadence: 'weekly_days' })}
              className={seg(item.cadence === 'weekly_days')}
            >
              {t('create.certainDays')}
            </button>
          </div>
          {item.cadence === 'weekly_days' && (
            <div className="flex justify-between gap-1">
              {weekdays.map((wd, day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  aria-pressed={item.weekdays.includes(day)}
                  className={`min-h-10 flex-1 rounded-lg text-xs transition ${
                    item.weekdays.includes(day) ? 'bg-you text-bg' : 'bg-surface-2 text-muted'
                  }`}
                >
                  {wd}
                </button>
              ))}
            </div>
          )}
          <RemindTimeField
            value={item.remind_at}
            onChange={(v) => onChange({ ...item, remind_at: v })}
            templateKey={item.template_key}
          />
        </div>
      )}
    </div>
  )
}

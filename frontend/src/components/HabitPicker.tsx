import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDeleteHabit, useHabits, type ChallengeInput, type SavedHabit } from '../lib/api'
import { ICON_SET, TEMPLATES } from '../lib/challenges'
import { confirmAction, haptic } from '../lib/telegram'
import { toast } from '../lib/toast'
import {
  DEFAULT_ICON,
  MAX_HABITS,
  habitKey,
  habitName,
  cadenceSummary,
  savedToInput,
  type PickSource,
} from './CreateHabitUtils'

/** Birinchi ko'rinadigan saqlangan odatlar soni — qolgani "Hammasi" ortida. */
const SAVED_PREVIEW = 8

function templateInput(key: string, icon: string): ChallengeInput {
  return { template_key: key, name: '', icon, cadence: 'daily', weekdays: [] }
}

function customInput(name: string, icon: string): ChallengeInput {
  return { template_key: null, name, icon, cadence: 'daily', weekdays: [] }
}

const labelText = 'text-xs font-semibold tracking-[0.14em] text-muted uppercase'
const sectionLabel = `mb-2 ${labelText}`

const chipBase =
  'flex min-h-11 items-center gap-2 rounded-2xl border px-3 py-2 text-left text-sm transition active:scale-[0.97]'

/**
 * Odat tanlash — avval saqlangan odatlar ("Mening odatlarim"), keyin tayyor
 * shablonlar, oxirida o'zingnikini yozish.
 *
 * `single` — bitta odat tanlanadi (yugurayotgan duelga odat qo'shish oynasi):
 * chip bosilsa tanlov almashadi, yozilgan nom esa darhol tanlov bo'ladi.
 *
 * `onPendingChange` — ko'p tanlovli rejimda yozilgan-u hali "+" bosilmagan
 * nom. Sahifa uni ham hisobga oladi: aks holda foydalanuvchi nom yozib
 * yaratish tugmasini bosadi va yozgani yo'qoladi.
 */
export default function HabitPicker({
  selected,
  onChange,
  single = false,
  max = MAX_HABITS,
  onPendingChange,
}: {
  selected: ChallengeInput[]
  /** `source` — tanlov qayerdan: saqlangan, shablon yoki yozilgan nom */
  onChange: (next: ChallengeInput[], source: PickSource) => void
  single?: boolean
  max?: number
  onPendingChange?: (pending: ChallengeInput | null) => void
}) {
  const { t } = useTranslation()
  const habits = useHabits()
  const deleteHabit = useDeleteHabit()

  const [showAll, setShowAll] = useState(false)
  const [manage, setManage] = useState(false)
  const [custom, setCustom] = useState('')
  const [customIcon, setCustomIcon] = useState<string>(DEFAULT_ICON)
  const [iconsOpen, setIconsOpen] = useState(false)

  const saved = habits.data ?? []
  const savedKeys = new Set(saved.map(habitKey))
  const selectedKeys = new Set(selected.map(habitKey))
  const templates = TEMPLATES.filter((tpl) => !savedKeys.has(`tpl:${tpl.key}`))
  const visibleSaved = showAll ? saved : saved.slice(0, SAVED_PREVIEW)
  const full = !single && selected.length >= max

  function reportPending(name: string, icon: string) {
    if (single || !onPendingChange) return
    const n = name.trim()
    // Takror yoki limitdan oshgan qoralama hisobga olinmaydi
    if (!n || selectedKeys.has(habitKey({ template_key: null, name: n })) || full) {
      onPendingChange(null)
    } else {
      onPendingChange(customInput(n, icon))
    }
  }

  /** Chip bosildi: tanlash yoki olib tashlash. */
  function toggle(item: ChallengeInput, source: PickSource) {
    const key = habitKey(item)
    if (single) {
      haptic.select()
      setCustom('')
      onChange(selectedKeys.has(key) ? [] : [item], source)
      return
    }
    if (selectedKeys.has(key)) {
      haptic.select()
      onChange(selected.filter((c) => habitKey(c) !== key), source)
      return
    }
    if (full) {
      haptic.warning()
      toast.info(t('habits.max', { n: max }))
      return
    }
    haptic.select()
    onChange([...selected, item], source)
  }

  function setCustomName(name: string) {
    setCustom(name)
    reportPending(name, customIcon)
    if (!single) return
    const n = name.trim()
    if (n) {
      onChange([customInput(n, customIcon)], 'custom')
    } else if (
      selected[0] &&
      habitKey(selected[0]) === habitKey({ template_key: null, name: custom.trim() })
    ) {
      // Yozilgan nom tanlangan edi va u o'chirildi
      onChange([], 'custom')
    }
  }

  function pickIcon(icon: string) {
    haptic.select()
    setCustomIcon(icon)
    setIconsOpen(false)
    reportPending(custom, icon)
    if (single && custom.trim()) onChange([customInput(custom.trim(), icon)], 'custom')
  }

  function addCustom() {
    const name = custom.trim()
    if (!name || single) return
    const key = habitKey({ template_key: null, name })
    if (selectedKeys.has(key)) {
      haptic.warning()
      toast.info(t('habits.duplicate'))
      return
    }
    if (full) {
      haptic.warning()
      toast.info(t('habits.max', { n: max }))
      return
    }
    // Shu nomli saqlangan odat bo'lsa — uning sozlamalari bilan olinadi
    const fromSaved = saved.find((h) => habitKey(h) === key)
    haptic.select()
    onChange(
      [...selected, fromSaved ? savedToInput(fromSaved) : customInput(name, customIcon)],
      fromSaved ? 'saved' : 'custom',
    )
    setCustom('')
    setCustomIcon(DEFAULT_ICON)
    setIconsOpen(false)
    onPendingChange?.(null)
  }

  async function removeSaved(h: SavedHabit) {
    haptic.warning()
    const ok = await confirmAction({
      title: t('habits.deleteTitle'),
      message: t('habits.deleteConfirm', { name: habitName(h, t) }),
      confirm: t('habits.delete'),
      cancel: t('habits.cancel'),
      destructive: true,
    })
    if (!ok) return
    deleteHabit.mutate(h.id, {
      onSuccess: () => {
        haptic.success()
        toast.success(t('habits.deleted'))
      },
    })
  }

  return (
    <div className="space-y-5">
      {/* Mening odatlarim — saqlangan, oxirgi ishlatilgani birinchi */}
      {habits.isLoading ? (
        <div>
          <p className={sectionLabel}>{t('habits.mine')}</p>
          <div className="flex flex-wrap gap-2" aria-hidden>
            {[96, 120, 84].map((w) => (
              <div
                key={w}
                className="h-11 animate-pulse rounded-2xl bg-surface"
                style={{ width: w }}
              />
            ))}
          </div>
        </div>
      ) : saved.length > 0 ? (
        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className={labelText}>{t('habits.mine')}</p>
            <button
              type="button"
              onClick={() => {
                haptic.tap()
                setManage((m) => !m)
              }}
              className="-my-2 min-h-10 px-2 text-xs font-medium text-muted"
            >
              {manage ? t('habits.done') : t('habits.manage')}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleSaved.map((h) => {
              const item = savedToInput(h)
              const on = selectedKeys.has(habitKey(item))
              const busy = deleteHabit.isPending && deleteHabit.variables === h.id
              return (
                <div key={h.id} className="relative">
                  <button
                    type="button"
                    disabled={manage || busy}
                    onClick={() => toggle(item, 'saved')}
                    aria-pressed={on}
                    className={`${chipBase} ${
                      on
                        ? 'border-you bg-you/10 text-you'
                        : 'border-line bg-surface text-text'
                    } ${manage ? 'pr-11' : ''} ${busy ? 'opacity-50' : manage ? 'disabled:opacity-100' : ''}`}
                  >
                    <span className="text-lg leading-none">{item.icon}</span>
                    <span className="flex flex-col leading-tight">
                      <span className="font-medium">{habitName(item, t)}</span>
                      <span className={`text-[11px] ${on ? 'text-you/80' : 'text-muted'}`}>
                        {cadenceSummary(item, t)}
                        {item.remind_at ? ` · ⏰ ${item.remind_at}` : ''}
                      </span>
                    </span>
                    {on && !manage && <span className="ml-0.5 text-xs">✓</span>}
                  </button>
                  {manage && (
                    <button
                      type="button"
                      onClick={() => removeSaved(h)}
                      disabled={busy}
                      aria-label={t('habits.delete')}
                      className="absolute top-1/2 right-0.5 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full text-reject"
                    >
                      ✕
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {saved.length > SAVED_PREVIEW && (
            <button
              type="button"
              onClick={() => {
                haptic.tap()
                setShowAll((s) => !s)
              }}
              className="mt-1 min-h-10 text-xs font-medium text-muted underline-offset-2 active:underline"
            >
              {showAll ? t('habits.showLess') : t('habits.showAll', { n: saved.length })}
            </button>
          )}
        </div>
      ) : null}

      {/* Tayyor shablonlar — saqlanganlarda bo'lganlari ko'rsatilmaydi */}
      {templates.length > 0 && (
        <div>
          <p className={sectionLabel}>{t('habits.templates')}</p>
          <div className="flex flex-wrap gap-2">
            {templates.map((tpl) => {
              const item = templateInput(tpl.key, tpl.icon)
              const on = selectedKeys.has(habitKey(item))
              return (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => toggle(item, 'template')}
                  aria-pressed={on}
                  className={`${chipBase} ${
                    on ? 'border-you bg-you/10 text-you' : 'border-line bg-surface text-text'
                  }`}
                >
                  <span className="text-lg leading-none">{tpl.icon}</span>
                  <span className="font-medium">{t(`tpl.${tpl.key}`)}</span>
                  {on && <span className="ml-0.5 text-xs">✓</span>}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* O'z odatingni yoz — belgi bitta tugma, setka faqat bosilganda */}
      <div>
        <p className={sectionLabel}>{t('habits.custom')}</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              haptic.tap()
              setIconsOpen((o) => !o)
            }}
            aria-label={t('habits.chooseIcon')}
            aria-expanded={iconsOpen}
            className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border text-xl transition active:scale-95 ${
              iconsOpen ? 'border-you bg-you/10' : 'border-line bg-surface'
            }`}
          >
            {customIcon}
          </button>
          <input
            value={custom}
            maxLength={120}
            onChange={(e) => setCustomName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                addCustom()
              }
            }}
            enterKeyHint={single ? 'done' : 'enter'}
            placeholder={t('habits.customPlaceholder')}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-sm text-text outline-none focus:border-you"
          />
          {!single && (
            <button
              type="button"
              onClick={addCustom}
              disabled={!custom.trim()}
              aria-label={t('habits.add')}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-you/40 bg-you/10 text-xl text-you transition active:scale-95 disabled:border-line disabled:bg-surface disabled:text-muted disabled:opacity-60"
            >
              ＋
            </button>
          )}
        </div>
        {iconsOpen && (
          <div className="mt-2 grid grid-cols-8 gap-1.5 rounded-2xl border border-line bg-surface p-2">
            {ICON_SET.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => pickIcon(em)}
                aria-pressed={customIcon === em}
                className={`grid aspect-square min-h-10 place-items-center rounded-xl text-lg transition ${
                  customIcon === em ? 'bg-you/20 ring-2 ring-you' : 'bg-surface-2'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

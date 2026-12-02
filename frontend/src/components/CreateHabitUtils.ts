import type { TFunction } from 'i18next'
import type { ChallengeInput, SavedHabit } from '../lib/api'
import { daysBetween } from '../lib/dates'

/* Odat tanlash / yaratish sahifalari uchun umumiy yordamchilar. */

/** Backend chegarasi — duel/missiyada eng ko'pi 8 ta odat. */
export const MAX_HABITS = 8

export const DEFAULT_ICON = '📖'

export type PickSource = 'saved' | 'template' | 'custom'

/** Ko'rinadigan nom: shablon bo'lsa i18n'dan, aks holda yozilgan nom. */
export function habitName(
  c: { template_key: string | null; name: string },
  t: TFunction,
): string {
  if (c.template_key) {
    return t(`tpl.${c.template_key}`, { defaultValue: c.name || c.template_key })
  }
  return c.name
}

/** Takrorni aniqlash kaliti: shablon — kaliti, custom — nom (katta-kichik harfsiz). */
export function habitKey(c: { template_key: string | null; name: string }): string {
  return c.template_key
    ? `tpl:${c.template_key}`
    : `name:${c.name.trim().toLocaleLowerCase()}`
}

/** Chastota qisqacha: "Har kuni" yoki "Du, Cho, Ju". */
export function cadenceSummary(
  c: { cadence: 'daily' | 'weekly_days'; weekdays: number[] | null },
  t: TFunction,
): string {
  if (c.cadence === 'daily') return t('create.everyDay')
  const names = t('weekdays', { returnObjects: true }) as string[]
  const days = c.weekdays ?? []
  if (!days.length) return t('habits.noDays')
  return [...days]
    .sort((a, b) => a - b)
    .map((d) => names[d] ?? '')
    .join(', ')
}

/** 'HH:MM:SS' bo'lib kelsa ham backend 'H:i' formatini kutadi. */
function hhmm(v: string | null | undefined): string | null {
  return v ? v.slice(0, 5) : null
}

export function savedToInput(h: SavedHabit): ChallengeInput {
  return {
    template_key: h.template_key,
    name: h.name ?? '',
    description: h.description,
    icon: h.icon || DEFAULT_ICON,
    cadence: h.cadence === 'weekly_days' ? 'weekly_days' : 'daily',
    weekdays: h.cadence === 'weekly_days' ? [...(h.weekdays ?? [])] : [],
    proof_type: h.proof_type,
    remind_at: hhmm(h.remind_at),
  }
}

/** Davr chegarasi — DateRangeField bilan bir xil. */
export const MAX_DAYS = 365

/** Davr to'g'rimi: kamida 1 kun, eng ko'pi MAX_DAYS. */
export function isPeriodValid(v: { start: string; end: string }): boolean {
  const span = daysBetween(v.start, v.end)
  return span >= 1 && span <= MAX_DAYS
}

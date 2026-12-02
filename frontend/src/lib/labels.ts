import type { TFunction } from 'i18next'

/** Odat nomi: shablon bo'lsa — tarjima, aks holda foydalanuvchi yozgani. */
export function challengeLabel(
  c: { template_key: string | null; name: string } | null | undefined,
  t: TFunction,
): string {
  if (!c) return '—'
  if (c.template_key) return t(`tpl.${c.template_key}`)
  return c.name || '—'
}

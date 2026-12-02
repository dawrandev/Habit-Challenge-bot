import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import VerifyModal from '../components/VerifyModal'
import { useVerify, useVerifyQueue, type QueueItem } from '../lib/api'
import { haptic } from '../lib/telegram'
import { toast } from '../lib/toast'

type Group = { key: string; ctx: QueueItem['context']; items: QueueItem[] }

/** Navbatni duel/missiya bo'yicha guruhlash — server tartibi saqlanadi. */
function groupQueue(queue: QueueItem[]): Group[] {
  const map = new Map<string, Group>()
  for (const q of queue) {
    const key = `${q.context?.key ?? 'battle'}-${q.context?.id ?? 0}`
    let g = map.get(key)
    if (!g) {
      g = { key, ctx: q.context, items: [] }
      map.set(key, g)
    }
    g.items.push(q)
  }
  return [...map.values()]
}

export default function ActivityPage() {
  const { t } = useTranslation()
  const { data: queue, isLoading, dataUpdatedAt } = useVerifyQueue()
  const verify = useVerify()
  const [selectedId, setSelectedId] = useState<number | null>(null)
  // Ko'rib chiqilganlar — navbat qayta yuklanguncha ham ro'yxatda qolmasin
  const [doneIds, setDoneIds] = useState<Set<number>>(() => new Set())
  // Yangi navbat kelgach — server holati asosiy (e'tiroz bilan qaytgan isbot ham ko'rinsin)
  useEffect(() => {
    setDoneIds(new Set())
  }, [dataUpdatedAt])

  const groups = useMemo(
    () => groupQueue((queue ?? []).filter((q) => !doneIds.has(q.completion.id))),
    [queue, doneIds],
  )
  const ordered = useMemo(() => groups.flatMap((g) => g.items), [groups])
  const selected = ordered.find((q) => q.completion.id === selectedId) ?? null

  const labelOf = (q: QueueItem) =>
    q.challenge.template_key ? t(`tpl.${q.challenge.template_key}`) : q.challenge.name || '—'

  function act(approve: boolean) {
    if (!selected) return
    const current = selected
    verify.mutate(
      { completionId: current.completion.id, approve },
      {
        onSuccess: () => {
          if (approve) {
            toast.success(t('verify2.approved')) // haptic.success toast ichida
          } else {
            haptic.warning()
            toast.info(t('verify2.rejected'))
          }
          // Keyingisiga avtomatik o'tish; navbat bo'sh bo'lsa — yopiladi
          const idx = ordered.findIndex((q) => q.completion.id === current.completion.id)
          const rest = ordered.filter((q) => q.completion.id !== current.completion.id)
          const next = rest[idx] ?? rest[0] ?? null
          setDoneIds((s) => new Set(s).add(current.completion.id))
          setSelectedId(next ? next.completion.id : null)
        },
      },
    )
  }

  const count = ordered.length

  return (
    <PageTransition>
      <header className="px-5 pt-6 pb-4">
        <h1 className="font-display text-2xl">{t('verify2.title')}</h1>
        {count > 0 && <p className="mt-1 text-sm text-muted">{t('verify2.explain', { count })}</p>}
      </header>

      {isLoading && (
        <div className="grid place-items-center py-10 text-muted">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-you" />
        </div>
      )}

      {!isLoading && count === 0 && (
        <div className="mx-5 rounded-2xl border border-line bg-surface px-5 py-8 text-center">
          <p className="font-display text-lg">{t('verify2.emptyTitle')}</p>
          <p className="mt-1.5 text-sm text-muted">{t('verify2.emptyHint')}</p>
        </div>
      )}

      <div className="space-y-5 px-5">
        {groups.map((g, gi) => {
          const isQuest = g.ctx?.key === 'quest'
          return (
            <section key={g.key}>
              <h2 className="mb-2 truncate text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                {isQuest ? '🎯' : '⚔️'} {t(isQuest ? 'verify2.ctxQuest' : 'verify2.ctxBattle')}
                {g.ctx?.title ? ` · ${g.ctx.title}` : ''}
              </h2>
              <div className="space-y-2">
                {g.items.map((q, i) => (
                  <motion.button
                    key={q.completion.id}
                    type="button"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.04 + (gi + i) * 0.05 }}
                    onClick={() => {
                      haptic.tap()
                      setSelectedId(q.completion.id)
                    }}
                    className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left transition active:scale-[0.98]"
                  >
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-surface-2 text-xl">
                      {q.challenge.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{labelOf(q)}</p>
                      <p className="truncate text-xs text-muted">
                        <span className={isQuest ? 'text-you' : 'text-rival'}>{q.rival.first_name}</span>
                        {q.completion.note && ` · 💬 ${q.completion.note}`}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-you/15 px-3 py-1.5 text-xs font-semibold text-you">
                      {t('verify2.open')} →
                    </span>
                  </motion.button>
                ))}
              </div>
            </section>
          )
        })}
      </div>

      <div className="h-6" />

      <VerifyModal
        item={
          selected
            ? {
                rivalName: selected.rival.first_name,
                icon: selected.challenge.icon,
                label: labelOf(selected),
                fileId: selected.completion.file_id,
                submittedAt: selected.completion.created_at,
                note: selected.completion.note,
                day: selected.completion.day,
                contextTitle: selected.context?.title,
              }
            : null
        }
        remaining={Math.max(0, count - 1)}
        busy={verify.isPending}
        onClose={() => setSelectedId(null)}
        onApprove={() => act(true)}
        onReject={() => act(false)}
      />
    </PageTransition>
  )
}

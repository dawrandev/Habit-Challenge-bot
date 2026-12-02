import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import { useBattles, type BattleListItem } from '../lib/api'

function rivalOf(b: BattleListItem) {
  return b.players.find((p) => !p.is_me)?.user ?? null
}

export default function ChatPage() {
  const { t } = useTranslation()
  const { data: battles, isLoading } = useBattles()

  // Raqibsiz duel (do'st hali qo'shilmagan) — chat yo'q, alohida ko'rsatiladi
  const withRival = (battles ?? []).filter((b) => rivalOf(b))
  const waiting = (battles ?? []).filter((b) => !rivalOf(b) && b.battle.status === 'pending')

  return (
    <PageTransition>
      <header className="px-5 pt-6 pb-4">
        <h1 className="font-display text-2xl">{t('chat.title')}</h1>
      </header>

      {isLoading && (
        <div className="grid place-items-center py-10 text-muted">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-you" />
        </div>
      )}

      {!isLoading && withRival.length === 0 && waiting.length === 0 && (
        <p className="mx-5 rounded-2xl border border-line bg-surface px-4 py-4 text-sm text-muted">
          {t('chat2.listEmpty')}
        </p>
      )}

      <div className="space-y-2 px-5">
        {withRival.map((b, i) => {
          const rival = rivalOf(b)
          const name = rival?.first_name ?? '—'
          return (
            <motion.div
              key={b.battle.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.04 + i * 0.05 }}
            >
              <Link
                to={`/battle/${b.battle.id}/chat`}
                className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 transition active:scale-[0.98]"
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full bg-surface-2 font-display text-rival ring-2 ring-rival">
                  {rival?.photo_url ? (
                    <img src={rival.photo_url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    (name[0] ?? '?').toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{name}</p>
                  <p className="truncate text-sm text-muted">⚔️ {b.battle.title}</p>
                </div>
                <span className="text-muted">›</span>
              </Link>
            </motion.div>
          )
        })}
      </div>

      {waiting.length > 0 && (
        <section className="mt-6 px-5">
          <h2 className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            {t('chat2.waiting')}
          </h2>
          <div className="space-y-2">
            {waiting.map((b) => (
              <Link
                key={b.battle.id}
                to={`/battle/${b.battle.id}`}
                className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 opacity-80 transition active:scale-[0.98]"
              >
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-dashed border-line text-muted">
                  ?
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{b.battle.title}</p>
                  <p className="truncate text-xs text-muted">{t('chat2.notJoined')}</p>
                </div>
                <span className="text-muted">›</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="h-6" />
    </PageTransition>
  )
}

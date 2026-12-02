import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import PageTransition from '../components/PageTransition'
import LateTasks from '../components/LateTasks'
import OwedPromises from '../components/OwedPromises'
import TodayOverview from '../components/TodayOverview'
import { QuestCard } from './QuestsPage'
import { useBattles, type BattleListItem, type PlayerScore } from '../lib/api'
import { useQuests } from '../lib/quests'
import { haptic } from '../lib/telegram'

function fmt(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1)
}

function pick(players: PlayerScore[]) {
  const me = players.find((p) => p.is_me) ?? players[0]
  const rival = players.find((p) => !p.is_me) ?? players[1]
  return { me, rival }
}

/** Yaratish variantlari — ikki rejim, ikki xil munosabat. */
function useCreateOptions() {
  const { t } = useTranslation()
  return [
    {
      to: '/new',
      icon: '⚔️',
      title: t('home.createBattle'),
      hint: t('home.createBattleHint'),
      tone: 'border-rival/40',
    },
    {
      to: '/quest/new',
      icon: '🎯',
      title: t('home.createQuest'),
      hint: t('home.createQuestHint'),
      tone: 'border-witness/40',
    },
  ]
}

function CreateOptionButton({
  option,
  onPick,
}: {
  option: ReturnType<typeof useCreateOptions>[number]
  onPick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`flex w-full items-center gap-4 rounded-2xl border bg-surface-2 px-4 py-4 text-left transition active:scale-[0.98] ${option.tone}`}
    >
      <span className="text-3xl">{option.icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg">{option.title}</span>
        <span className="block text-xs leading-snug text-muted">{option.hint}</span>
      </span>
      <span className="text-lg text-muted">›</span>
    </button>
  )
}

function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const options = useCreateOptions()

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-w-md space-y-3 rounded-t-3xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-line" />
            <h2 className="font-display text-xl">{t('home.createWhat')}</h2>
            {options.map((o) => (
              <CreateOptionButton
                key={o.to}
                option={o}
                onPick={() => {
                  haptic.tap()
                  onClose()
                  navigate(o.to)
                }}
              />
            ))}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function BattleCard({ item, index }: { item: BattleListItem; index: number }) {
  const { t } = useTranslation()
  const { me, rival } = pick(item.players)
  const myScore = me?.score ?? 0
  const rivalScore = rival?.score ?? 0
  const started = item.battle.status === 'active'
  // 0:0 da bar teng bo'lsin — avval butunlay binafsha ("yutqazyapsan") ko'rinardi
  const total = myScore + rivalScore
  const youPct = total > 0 ? Math.round((myScore / total) * 100) : 50
  const leadingYou = myScore > rivalScore
  const tied = myScore === rivalScore

  // Garovli duel kelishuvdan oldin — ball emas, holat muhim (SPEC §17)
  const stage =
    item.battle.status === 'negotiating'
      ? { cls: 'bg-you/15 text-you', label: `🤝 ${t('home.negotiating')}` }
      : item.battle.status === 'pending'
        ? { cls: 'bg-surface-2 text-muted', label: `⏳ ${t('home.waiting')}` }
        : null

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 4) * 0.04, duration: 0.2 }}
    >
      <Link
        to={`/battle/${item.battle.id}`}
        onClick={() => haptic.tap()}
        className="block rounded-2xl border border-line bg-surface p-4 transition active:scale-[0.98]"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate font-display text-lg">{item.battle.title}</span>
          {stage ? (
            <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${stage.cls}`}>
              {stage.label}
            </span>
          ) : (
            <span className="tabular shrink-0 font-mono text-xs text-muted">
              ⏱ {t('battle.timeLeft', { d: item.days_left, h: item.hours_left })}
            </span>
          )}
        </div>

        <div className="mb-2 flex items-center justify-between">
          <span className="min-w-0 truncate text-sm text-muted">
            {t('common.you')} vs <span className="text-text">{rival?.user.first_name ?? t('home.noRivalYet')}</span>
          </span>
          {started && (
            <span className="font-display text-xl">
              <span className={leadingYou || tied ? 'text-you' : 'text-muted'}>{fmt(myScore)}</span>
              <span className="mx-1 text-muted">:</span>
              <span className={!leadingYou && !tied ? 'text-rival' : 'text-muted'}>{fmt(rivalScore)}</span>
            </span>
          )}
        </div>

        {started && (
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
            <div className="h-full bg-you transition-[width] duration-500" style={{ width: `${youPct}%` }} />
            <div className="h-full flex-1 bg-rival" />
          </div>
        )}

        {started && (
          <p className="mt-2 text-xs text-muted">
            {tied
              ? t('home.tied')
              : leadingYou
                ? t('home.leading', { n: fmt(myScore - rivalScore) })
                : t('home.behind', { n: fmt(rivalScore - myScore) })}
          </p>
        )}

        {item.prize && (
          <p className="mt-1.5 truncate text-xs text-muted">
            🏆 {t('stakes.youWinShort')}: <span className="text-text">{item.prize}</span>
          </p>
        )}
      </Link>
    </motion.div>
  )
}

export default function HomePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: battles, isLoading } = useBattles()
  const { data: quests, isLoading: questsLoading } = useQuests()
  const [createOpen, setCreateOpen] = useState(false)
  const options = useCreateOptions()

  // Home faqat DAVOM ETAYOTGANLARNI ko'rsatadi; tugaganlar profil tarixida
  const activeBattles = (battles ?? []).filter((b) =>
    ['active', 'pending', 'negotiating'].includes(b.battle.status),
  )
  const activeQuests = (quests ?? []).filter((q) => q.quest.status === 'active')

  const loading = isLoading || questsLoading
  const hasBattles = activeBattles.length > 0
  const hasQuests = activeQuests.length > 0
  const empty = !loading && !hasBattles && !hasQuests

  return (
    <PageTransition>
      <header className="flex items-center justify-between px-5 pt-6 pb-4">
        <h1 className="font-display text-2xl">{t('home.title')}</h1>
        {!empty && (
          <button
            type="button"
            onClick={() => {
              haptic.tap()
              setCreateOpen(true)
            }}
            className="min-h-10 rounded-full bg-you px-4 text-sm font-semibold text-bg transition active:scale-95"
          >
            ＋ {t('home.new')}
          </button>
        )}
      </header>

      {/* Bugun nima qilish kerak — eng tepada, bitta joyda */}
      <TodayOverview className="pb-5" />
      {/* Kecha unutilgan isbotlar */}
      <LateTasks className="pb-5" />
      {/* Tugagan duellardan bajarilmagan va'dalarim */}
      <OwedPromises className="pb-5" />

      {loading && (
        <div className="space-y-3 px-5">
          {[0, 1].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-line bg-surface" />
          ))}
        </div>
      )}

      {/* Bo'sh holat: nima qilish mumkinligini darhol ko'rsatamiz */}
      {empty && (
        <section className="space-y-3 px-5 pt-2">
          <div className="pb-2 text-center">
            <div className="mb-2 text-5xl">🔥</div>
            <h2 className="font-display text-xl">{t('home.emptyTitle')}</h2>
            <p className="mx-auto mt-1 max-w-xs text-sm text-muted">{t('home.empty')}</p>
          </div>
          {options.map((o) => (
            <CreateOptionButton
              key={o.to}
              option={o}
              onPick={() => {
                haptic.tap()
                navigate(o.to)
              }}
            />
          ))}
          <Link to="/about" className="block pt-2 text-center text-sm text-muted underline">
            {t('about.title')}
          </Link>
        </section>
      )}

      {hasBattles && (
        <section className="px-5">
          <h2 className="mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase">
            ⚔️ {t('home.battles')}
          </h2>
          <div className="space-y-3">
            {activeBattles.map((item, i) => (
              <BattleCard key={item.battle.id} item={item} index={i} />
            ))}
          </div>
        </section>
      )}

      {hasQuests && (
        <section className={`px-5 ${hasBattles ? 'pt-6' : ''}`}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-[0.14em] text-muted uppercase">
              🎯 {t('home.quests')}
            </h2>
            <button
              type="button"
              onClick={() => navigate('/quests')}
              className="min-h-10 px-1 text-xs text-muted"
            >
              {t('quest.title')} ›
            </button>
          </div>
          <div className="space-y-3">
            {activeQuests.slice(0, 3).map((item, i) => (
              <QuestCard key={item.quest.id} item={item} index={i} />
            ))}
          </div>
        </section>
      )}

      <div className="h-6" />

      <CreateSheet open={createOpen} onClose={() => setCreateOpen(false)} />
    </PageTransition>
  )
}

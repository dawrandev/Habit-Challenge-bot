import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useAcceptQuestInvite, useQuestInvite } from '../lib/quests'
import { haptic } from '../lib/telegram'
import { errorText } from '../lib/toast'
import {
  InviteHabits,
  InviteHost,
  InvitePeriod,
  InviteSpinner,
  InviteState,
} from './AcceptInvitePage'

/**
 * Guvohlik taklifi.
 *
 * Duel taklifidan farqi: bu yerda odam ODAT QABUL QILMAYDI —
 * u faqat guvohlik qilishga rozi bo'ladi. Ekran shuni ochiq aytishi shart,
 * aks holda odam o'ziga odat olganday tushunadi.
 */
export default function AcceptQuestPage() {
  const { token } = useParams()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const { data, isLoading, isError } = useQuestInvite(token!)
  const accept = useAcceptQuestInvite()
  // Qabul paytida 409 — sababini (guvoh bor / yakunlangan) ko'rsatamiz
  const [conflict, setConflict] = useState<string | null>(null)

  const goHome = () => navigate('/', { replace: true })

  if (isLoading) return <InviteSpinner tone="witness" />

  if (isError || !data) {
    return (
      <InviteState
        icon="🤷"
        title={t('questInvite2.notFoundTitle')}
        hint={t('questInvite2.notFoundHint')}
        action={{ label: t('invite2.home'), onClick: goHome }}
      />
    )
  }

  const toQuest = { label: t('questInvite2.toQuest'), onClick: () => navigate(`/quest/${data.quest.id}`, { replace: true }) }

  if (data.is_owner) {
    return <InviteState icon="🎯" title={t('questInvite2.ownTitle')} hint={t('questInvite2.ownHint')} action={toQuest} />
  }
  if (data.role) {
    return <InviteState icon="👁" title={t('questInvite2.alreadyIn')} action={toQuest} />
  }
  if (data.taken) {
    return (
      <InviteState icon="🔒" title={t('questInvite2.takenTitle')} action={{ label: t('invite2.home'), onClick: goHome }} />
    )
  }
  if (conflict || data.quest.status !== 'active') {
    return (
      <InviteState
        icon="🔒"
        title={conflict ?? t('questInvite2.closedTitle')}
        action={{ label: t('invite2.home'), onClick: goHome }}
      />
    )
  }

  function onAccept() {
    haptic.tap()
    accept.mutate(token!, {
      onSuccess: (r) => {
        haptic.success()
        navigate(`/quest/${r.quest_id}`, { replace: true })
      },
      onError: (err) => {
        if (err instanceof Error && err.message.startsWith('409')) {
          setConflict(errorText(err, t('questInvite2.closedTitle')))
        }
      },
    })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-bg px-5 pt-8 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-1 flex-col gap-5"
      >
        <p className="text-center text-xs font-semibold tracking-[0.14em] text-muted uppercase">
          👁 {t('questInvite2.title')}
        </p>

        <InviteHost user={data.owner} text={t('questInvite2.invites')} tone="you" />

        <div className="text-center">
          <h1 className="mb-1 font-display text-2xl break-words">{data.quest.title}</h1>
          <InvitePeriod start={data.quest.start_date} end={data.quest.end_date} />
          <p className="mt-0.5 text-sm text-muted">🎯 {t('questInvite2.goal', { goal: data.quest.goal_percent })}</p>
        </div>

        {/* Rolni ochiq tushuntirish — eng muhim jumla */}
        <div className="rounded-2xl border border-witness/30 bg-witness/10 px-4 py-3 text-sm text-witness">
          {t('questInvite.explain')}
        </div>

        <InviteHabits title={t('questInvite2.habits')} challenges={data.challenges} />

        <div className="mt-auto flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={onAccept}
            disabled={accept.isPending}
            className="min-h-14 rounded-2xl bg-witness px-4 py-3.5 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-60"
          >
            {accept.isPending ? '…' : t('questInvite2.accept')}
          </button>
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

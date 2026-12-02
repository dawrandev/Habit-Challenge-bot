import { useTranslation } from 'react-i18next'
import { useForfeit, type Battle } from '../lib/api'
import { confirmAction, haptic } from '../lib/telegram'
import { toast } from '../lib/toast'

/**
 * Taslim bo'lish (faol duel) yoki bekor qilish (hali boshlanmagan).
 *
 * Asosiy oqimdan chetda — sahifa pastida, to'ldirilmagan qizil matn tugma.
 * Tasdiqlash oynasi oqibatini ANIQ aytadi: kim yutadi, sen nima qilasan.
 */
export default function ForfeitButton({
  battle,
  rivalName,
  hasRival,
  owePrize,
  penalty,
}: {
  battle: Battle
  rivalName: string
  hasRival: boolean
  /** Taslim bo'lsam raqibga nima qilib beraman (garov bo'lsa) */
  owePrize?: string | null
  penalty?: string | null
}) {
  const { t } = useTranslation()
  const forfeit = useForfeit(battle.id)
  const active = battle.status === 'active' && hasRival

  async function run() {
    haptic.warning()

    const consequences = [
      t('forfeit.rivalWins', { name: rivalName }),
      owePrize ? t('forfeit.youOwe', { what: owePrize }) : null,
      penalty ? t('forfeit.youPenalty', { what: penalty }) : null,
      t('forfeit.irreversible'),
    ]
      .filter(Boolean)
      .join('\n')

    const ok = await confirmAction(
      active
        ? {
            title: t('forfeit.confirmTitle'),
            message: consequences,
            confirm: t('forfeit.confirm'),
            cancel: t('forfeit.keepFighting'),
            destructive: true,
          }
        : {
            title: t('forfeit.cancelTitle'),
            message: hasRival ? t('forfeit.cancelMessageRival', { name: rivalName }) : t('forfeit.cancelMessage'),
            confirm: t('forfeit.cancelConfirm'),
            cancel: t('crud.cancel'),
            destructive: true,
          },
    )
    if (!ok) return

    forfeit.mutate(undefined, {
      onSuccess: () => toast.info(active ? t('forfeit.done') : t('forfeit.cancelled')),
    })
  }

  return (
    <div className="px-5 pt-8 text-center">
      <button
        type="button"
        onClick={run}
        disabled={forfeit.isPending}
        className="min-h-11 rounded-full px-5 text-sm font-medium text-reject/90 transition active:scale-95 disabled:opacity-50"
      >
        {active ? `🏳️ ${t('forfeit.button')}` : `✕ ${t('forfeit.cancelButton')}`}
      </button>
    </div>
  )
}

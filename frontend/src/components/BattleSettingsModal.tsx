import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useDeleteBattle, useUpdateBattle, type Battle } from '../lib/api'
import { confirmAction, haptic } from '../lib/telegram'
import { toast } from '../lib/toast'
import InviteShareCard from './InviteShareCard'

/**
 * Duel sozlamalari: taklif, nom, o'chirish. Taslim bo'lish bu yerda EMAS —
 * u sahifa pastida, oqibatlari bilan (ForfeitButton).
 */
export default function BattleSettingsModal({
  battle,
  isCreator,
  hasRival,
  open,
  onClose,
  onDeleted,
}: {
  battle: Battle
  isCreator: boolean
  hasRival: boolean
  open: boolean
  onClose: () => void
  onDeleted: () => void
}) {
  const { t } = useTranslation()
  const updateBattle = useUpdateBattle(battle.id)
  const deleteBattle = useDeleteBattle()
  const [title, setTitle] = useState(battle.title)

  function saveTitle() {
    if (!title.trim() || title.trim() === battle.title) return
    updateBattle.mutate(title.trim(), {
      onSuccess: () => toast.success(t('crud.saved')),
    })
  }

  async function del() {
    haptic.warning()
    const ok = await confirmAction({
      title: t('crud.deleteBattle'),
      message: t('crud.confirmDeleteBattle'),
      confirm: t('crud.delete'),
      cancel: t('crud.cancel'),
      destructive: true,
    })
    if (!ok) return
    deleteBattle.mutate(battle.id, { onSuccess: onDeleted })
  }

  const running = ['pending', 'negotiating', 'active'].includes(battle.status)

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
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[88dvh] max-w-md space-y-5 overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-line" />
            <h2 className="font-display text-xl">{t('crud.settings')}</h2>

            {/* Taklif — faqat raqib hali qo'shilmagan bo'lsa ma'noli */}
            {running && !hasRival && (
              <div>
                <label className="mb-2 block text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                  {t('crud.shareInvite')}
                </label>
                <InviteShareCard token={battle.invite_token} title={battle.title} compact />
              </div>
            )}

            {isCreator && (
              <div>
                <label className="mb-2 block text-xs font-semibold tracking-[0.14em] text-muted uppercase">
                  {t('crud.editTitle')}
                </label>
                <div className="flex gap-2">
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={120}
                    className="min-h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-4 text-text outline-none focus:border-you"
                  />
                  <button
                    type="button"
                    onClick={saveTitle}
                    disabled={updateBattle.isPending || !title.trim() || title.trim() === battle.title}
                    className="min-h-12 rounded-2xl bg-you px-5 font-semibold text-bg disabled:opacity-40"
                  >
                    {t('crud.save')}
                  </button>
                </div>
              </div>
            )}

            {/* O'chirish — butunlay, izsiz */}
            {isCreator && (
              <div className="border-t border-line pt-4">
                <button
                  type="button"
                  onClick={del}
                  disabled={deleteBattle.isPending}
                  className="min-h-12 w-full rounded-2xl border border-reject/40 font-semibold text-reject transition active:scale-[0.98] disabled:opacity-50"
                >
                  🗑 {t('crud.deleteBattle')}
                </button>
                <p className="mt-2 text-center text-xs text-muted">
                  {hasRival && running ? t('forfeit.deleteHintRival') : t('forfeit.deleteHint')}
                </p>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

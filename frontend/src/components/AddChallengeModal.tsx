import { useEffect, useState } from 'react'
import RemindTimeField from './RemindTimeField'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { ICON_SET } from '../lib/challenges'
import {
  useAddChallenge,
  useDeleteChallenge,
  useUpdateChallenge,
  type Challenge,
  type ChallengeInput,
} from '../lib/api'
import {
  useAddQuestChallenge,
  useDeleteQuestChallenge,
  useUpdateQuestChallenge,
} from '../lib/quests'
import { confirmAction, haptic } from '../lib/telegram'
import HabitPicker from './HabitPicker'
import { habitName, type PickSource } from './CreateHabitUtils'

const sectionLabel = 'mb-2 text-xs font-semibold tracking-[0.14em] text-muted uppercase'

const seg = (on: boolean) =>
  `min-h-11 flex-1 rounded-xl border text-sm transition ${
    on ? 'border-you bg-you/10 text-you' : 'border-line text-muted'
  }`

/**
 * Yugurayotgan duel/missiyaga odat qo'shish yoki mavjud odatni tahrirlash.
 *
 * Yangi odat: `HabitPicker` bitta tanlov rejimida — saqlangan odat, shablon
 * yoki o'zingniki; tanlangach sozlamalari ochiladi. Duelda bu taklif —
 * raqib tasdiqlagach qo'shiladi. Missiyada darhol qo'shiladi.
 */
export default function AddChallengeModal({
  battleId,
  open,
  onClose,
  edit = null,
  mode = 'duel',
  rivalName,
}: {
  /** Duel yoki missiya id'si (`mode` ga qarab) */
  battleId: number | string
  open: boolean
  onClose: () => void
  edit?: Challenge | null
  mode?: 'duel' | 'quest'
  /** Duelda tasdiqlovchi raqib ismi — bo'lsa izohda ko'rsatiladi */
  rivalName?: string
}) {
  const { t } = useTranslation()
  // Ikkala to'plam ham chaqiriladi (hook qoidasi) — so'rov faqat mutate'da ketadi
  const battleAdd = useAddChallenge(battleId)
  const battleUpdate = useUpdateChallenge(battleId)
  const battleRemove = useDeleteChallenge(battleId)
  const questAdd = useAddQuestChallenge(battleId)
  const questUpdate = useUpdateQuestChallenge(battleId)
  const questRemove = useDeleteQuestChallenge(battleId)
  const isQuest = mode === 'quest'
  const add = isQuest ? questAdd : battleAdd
  const update = isQuest ? questUpdate : battleUpdate
  const remove = isQuest ? questRemove : battleRemove

  const weekdays = t('weekdays', { returnObjects: true }) as string[]

  const [templateKey, setTemplateKey] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [icon, setIcon] = useState<string>('📖')
  const [iconsOpen, setIconsOpen] = useState(false)
  const [cadence, setCadence] = useState<'daily' | 'weekly_days'>('daily')
  const [days, setDays] = useState<number[]>([])
  const [proof, setProof] = useState<'camera' | 'screenshot'>('camera')
  const [startTomorrow, setStartTomorrow] = useState(false)
  const [remindAt, setRemindAt] = useState<string | null>(null)
  const [pickSource, setPickSource] = useState<PickSource | null>(null)

  // Ochilganda: tahrirda mavjud qiymatlar, yangida — bo'sh
  useEffect(() => {
    if (!open) return
    setIconsOpen(false)
    setStartTomorrow(false)
    setPickSource(null)
    if (edit) {
      setTemplateKey(edit.template_key)
      setName(edit.template_key ? t(`tpl.${edit.template_key}`) : edit.name)
      setDescription(edit.description ?? '')
      setIcon(edit.icon)
      setCadence(edit.cadence === 'weekly_days' ? 'weekly_days' : 'daily')
      setDays(edit.weekdays ?? [])
      setProof(edit.proof_type === 'screenshot' ? 'screenshot' : 'camera')
      setRemindAt(edit.remind_at ?? null)
    } else {
      setTemplateKey(null)
      setName('')
      setDescription('')
      setIcon('📖')
      setCadence('daily')
      setDays([])
      setProof('camera')
      setRemindAt(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, edit?.id])

  /** Yangi rejimda tanlangan odat (picker uchun) */
  const picked: ChallengeInput | null =
    templateKey || name.trim()
      ? {
          template_key: templateKey,
          name: templateKey ? '' : name.trim(),
          icon,
          cadence,
          weekdays: days,
        }
      : null

  function applyPick(next: ChallengeInput[], source: PickSource) {
    const c = next[0]
    const prevSource = pickSource
    setPickSource(c ? source : null)
    if (!c) {
      setTemplateKey(null)
      setName('')
      return
    }
    setTemplateKey(c.template_key)
    setName(c.name)
    setIcon(c.icon)
    // Nom yozilmoqda — har harfda sozlamalar qayta tiklanmasin
    if (source === 'custom' && prevSource === 'custom') return
    setDescription(c.description ?? '')
    setCadence(c.cadence)
    setDays(c.weekdays)
    setProof(c.proof_type === 'screenshot' ? 'screenshot' : 'camera')
    setRemindAt(c.remind_at ?? null)
  }

  function toggleDay(d: number) {
    haptic.select()
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)))
  }

  const busy = add.isPending || update.isPending || remove.isPending
  const hasHabit = edit ? !!name.trim() || !!templateKey : !!picked
  const noDays = cadence === 'weekly_days' && days.length === 0
  const canSubmit = hasHabit && !noDays && !busy

  function submit() {
    if (!canSubmit) return
    const payload: ChallengeInput = {
      template_key: edit ? (edit.template_key ?? null) : templateKey,
      // Tahrirda avvalgidek nom yuboriladi; yangi shablonda nom i18n'dan keladi
      name: edit ? name.trim() : templateKey ? '' : name.trim(),
      description: description.trim() || null,
      icon,
      cadence,
      weekdays: cadence === 'weekly_days' ? days : [],
      proof_type: proof,
      start_tomorrow: startTomorrow,
      remind_at: remindAt,
    }
    const done = () => {
      haptic.success()
      onClose()
    }
    if (edit) {
      update.mutate({ id: edit.id, data: payload }, { onSuccess: done })
    } else {
      add.mutate(payload, { onSuccess: done })
    }
  }

  async function del() {
    if (!edit) return
    haptic.warning()
    const ok = await confirmAction({
      title: t('create2.modal.deleteTitle'),
      message: t('create2.modal.deleteConfirm', {
        name: habitName({ template_key: edit.template_key, name: edit.name }, t),
      }),
      confirm: t('habits.delete'),
      cancel: t('habits.cancel'),
      destructive: true,
    })
    if (!ok) return
    remove.mutate(edit.id, { onSuccess: onClose })
  }

  const title = edit
    ? t('create2.modal.editTitle')
    : isQuest
      ? t('create2.modal.titleQuest')
      : t('create2.modal.titleDuel')
  const hint =
    edit || isQuest
      ? null
      : rivalName
        ? t('create2.modal.hintRival', { name: rivalName })
        : t('create2.modal.hintGeneric')
  const submitLabel = edit
    ? t('crud.save')
    : isQuest
      ? t('create2.modal.submitQuest')
      : t('create2.modal.submitDuel')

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
            role="dialog"
            aria-modal="true"
            aria-label={title}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[90vh] max-w-md overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-line" />
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl">{title}</h2>
                {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
              </div>
              {edit && (
                <button
                  type="button"
                  onClick={del}
                  disabled={busy}
                  className="min-h-10 shrink-0 rounded-full bg-reject/15 px-3 text-xs font-semibold text-reject transition active:scale-95 disabled:opacity-50"
                >
                  🗑 {t('habits.delete')}
                </button>
              )}
            </div>

            {edit ? (
              /* Tahrir: nom (shablonda o'zgarmaydi) + belgi */
              <div className="mb-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      haptic.tap()
                      setIconsOpen((o) => !o)
                    }}
                    aria-label={t('habits.chooseIcon')}
                    aria-expanded={iconsOpen}
                    className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl border text-xl ${
                      iconsOpen ? 'border-you bg-you/10' : 'border-line bg-surface-2'
                    }`}
                  >
                    {icon}
                  </button>
                  <input
                    value={name}
                    maxLength={120}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={t('habits.customPlaceholder')}
                    disabled={!!edit.template_key}
                    className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface-2 px-4 text-text outline-none focus:border-you disabled:opacity-60"
                  />
                </div>
                {iconsOpen && (
                  <div className="mt-2 grid grid-cols-8 gap-1.5 rounded-2xl border border-line bg-surface-2 p-2">
                    {ICON_SET.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          haptic.select()
                          setIcon(em)
                          setIconsOpen(false)
                        }}
                        className={`grid aspect-square min-h-10 place-items-center rounded-xl text-lg ${
                          icon === em ? 'bg-you/20 ring-2 ring-you' : 'bg-surface'
                        }`}
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mb-5">
                <HabitPicker single selected={picked ? [picked] : []} onChange={applyPick} />
              </div>
            )}

            {hasHabit ? (
              <div className="space-y-4">
                {!edit && picked && (
                  <div className="flex items-center gap-2 rounded-2xl border border-you/40 bg-you/5 px-3 py-2.5">
                    <span className="text-xl">{icon}</span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {habitName(picked, t)}
                    </span>
                  </div>
                )}

                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('crud.descPlaceholder')}
                  rows={2}
                  maxLength={200}
                  className="w-full resize-none rounded-2xl border border-line bg-surface-2 px-4 py-3 text-sm text-text outline-none focus:border-you"
                />

                <div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setCadence('daily')} className={seg(cadence === 'daily')}>
                      {t('create.everyDay')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setCadence('weekly_days')}
                      className={seg(cadence === 'weekly_days')}
                    >
                      {t('create.certainDays')}
                    </button>
                  </div>
                  {cadence === 'weekly_days' && (
                    <div className="mt-2 flex justify-between gap-1">
                      {weekdays.map((wd, d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => toggleDay(d)}
                          aria-pressed={days.includes(d)}
                          className={`min-h-10 flex-1 rounded-lg text-xs transition ${
                            days.includes(d) ? 'bg-you text-bg' : 'bg-surface-2 text-muted'
                          }`}
                        >
                          {wd}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Odat vaqti — ixtiyoriy eslatma (SPEC §18) */}
                <RemindTimeField value={remindAt} onChange={setRemindAt} templateKey={templateKey} />

                {/* Boshlanish — bugun yoki ertaga (faqat yangi qo'shishda) */}
                {!edit && (
                  <div>
                    <p className={sectionLabel}>{t('crud.startWhen')}</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setStartTomorrow(false)} className={seg(!startTomorrow)}>
                        {t('crud.startToday')}
                      </button>
                      <button type="button" onClick={() => setStartTomorrow(true)} className={seg(startTomorrow)}>
                        {t('crud.startTomorrow')}
                      </button>
                    </div>
                  </div>
                )}

                {/* Isbot turi — kamera yoki skrinshot (SPEC §9) */}
                <div>
                  <p className={sectionLabel}>{t('crud.proofType')}</p>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setProof('camera')} className={seg(proof === 'camera')}>
                      📸 {t('crud.proofCamera')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setProof('screenshot')}
                      className={seg(proof === 'screenshot')}
                    >
                      🖼 {t('crud.proofScreenshot')}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-center text-xs text-muted">{t('create2.modal.pickFirst')}</p>
            )}

            {noDays && hasHabit && (
              <p className="mt-3 text-center text-xs text-reject">{t('create2.modal.needDays')}</p>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={!canSubmit}
              aria-busy={busy}
              className="mt-4 w-full rounded-2xl bg-you py-4 font-display text-lg text-bg transition active:scale-[0.98] disabled:opacity-50"
            >
              {busy ? t('create2.saving') : submitLabel}
            </button>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { apiFetch, useSubmitProof, type BattleDetail } from '../lib/api'
import { useSubmitQuestProof, type QuestDetail } from '../lib/quests'
import { haptic } from '../lib/telegram'
import GraceBanner from '../components/GraceBanner'

type Phase =
  | 'loading'
  | 'pick' // skrinshot: fayl tanlash
  | 'denied'
  | 'nocamera'
  | 'ready'
  | 'captured'
  | 'sending'
  | 'failed' // yuborilmadi — surat saqlanadi, qayta yuborish mumkin
  | 'sent'

export default function ProofCapturePage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { id, challengeId } = useParams()
  const [params] = useSearchParams()
  const isScreenshot = params.get('type') === 'screenshot'
  // Kechagi kun uchun isbot (SPEC §18); yo'q bo'lsa — bugun
  const lateDay = params.get('day') ?? undefined

  // Bir xil kamera oqimi ikkala rejimga xizmat qiladi; farq faqat qaysi
  // React Query keshini yangilashda (duel balli vs missiya statistikasi).
  const { pathname } = useLocation()
  const isQuest = pathname.startsWith('/quest/')
  const battleMut = useSubmitProof(id!)
  const questMut = useSubmitQuestProof(id!)
  const submitMut = isQuest ? questMut : battleMut

  // Qaysi odat isbotlanyapti — sarlavha uchun. Kalitlar useBattle/useQuest
  // bilan bir xil: odatda kesh oldingi sahifadan tayyor, qo'shimcha so'rov yo'q.
  const battleQ = useQuery({
    queryKey: ['battle', String(id)],
    queryFn: () => apiFetch<BattleDetail>(`/battles/${id}`),
    enabled: !isQuest && !!id,
  })
  const questQ = useQuery({
    queryKey: ['quest', String(id)],
    queryFn: () => apiFetch<QuestDetail>(`/quests/${id}`),
    enabled: isQuest && !!id,
  })
  const ctxTitle = isQuest ? questQ.data?.quest.title : battleQ.data?.battle.title
  const habit = (isQuest ? questQ.data?.challenges : battleQ.data?.challenges)?.find(
    (c) => String(c.id) === challengeId,
  )
  const habitName = habit ? (habit.template_key ? t(`tpl.${habit.template_key}`) : habit.name) : null
  const lateDate = lateDay ? dayMonth(lateDay) : null

  function dayMonth(iso: string) {
    const [, m, d] = iso.split('-')
    const months = t('flowDates.months', { returnObjects: true }) as unknown
    const name = Array.isArray(months) ? String(months[Number(m) - 1] ?? m) : m
    return t('flowDates.dayMonth', { d: Number(d), m: name })
  }

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const blobRef = useRef<Blob | null>(null)

  const [phase, setPhase] = useState<Phase>('loading')
  const [shot, setShot] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [facing, setFacing] = useState<'environment' | 'user'>('environment')
  const [torchOn, setTorchOn] = useState(false)
  const [torchSupported, setTorchSupported] = useState(false)

  async function startCamera(mode: 'environment' | 'user' = facing) {
    setPhase('loading')
    stopCamera()
    setTorchOn(false)
    setTorchSupported(false)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode },
        audio: false,
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play().catch(() => {})
      }
      // Fonarik faqat qo'llab-quvvatlansa (odatda orqa kamera)
      const track = stream.getVideoTracks()[0]
      const caps = (track?.getCapabilities?.() as unknown as { torch?: boolean }) ?? {}
      setTorchSupported(!!caps.torch)
      setPhase('ready')
    } catch (err) {
      const name = (err as DOMException)?.name
      setPhase(name === 'NotFoundError' || name === 'OverconstrainedError' ? 'nocamera' : 'denied')
    }
  }

  function flipCamera() {
    const next = facing === 'environment' ? 'user' : 'environment'
    setFacing(next)
    startCamera(next)
  }

  async function toggleTorch() {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const next = !torchOn
    try {
      // `torch` standart TS tiplarida yo'q — unknown orqali beramiz
      await track.applyConstraints({
        advanced: [{ torch: next }],
      } as unknown as MediaTrackConstraints)
      setTorchOn(next)
    } catch {
      // qurilma qo'llab-quvvatlamadi
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((tr) => tr.stop())
    streamRef.current = null
  }

  useEffect(() => {
    if (isScreenshot) {
      setPhase('pick')
    } else {
      startCamera()
    }
    return stopCamera
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // --- Kamera ---
  function capture() {
    const video = videoRef.current
    const canvas = canvasRef.current
    if (!video || !canvas) return
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob(
      (b) => {
        blobRef.current = b
      },
      'image/jpeg',
      0.9,
    )
    setShot(canvas.toDataURL('image/jpeg', 0.9))
    setPhase('captured')
  }

  // --- Skrinshot (galereya) ---
  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    blobRef.current = file
    setShot(URL.createObjectURL(file))
    setPhase('captured')
  }

  function retake() {
    setShot(null)
    blobRef.current = null
    setPhase(isScreenshot ? 'pick' : 'ready')
  }

  async function submit() {
    if (!blobRef.current || !challengeId) return
    setPhase('sending')
    try {
      await submitMut.mutateAsync({
        challengeId: Number(challengeId),
        blob: blobRef.current,
        note: note.trim() || undefined,
        day: lateDay,
      })
      stopCamera()
      haptic.success()
      setPhase('sent')
      setTimeout(() => navigate(-1), 900)
    } catch {
      // Surat saqlanadi — qayta yuborish bitta bosish (xato toast'i global)
      haptic.error()
      setPhase('failed')
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={onFile}
      />

      {/* Header — qaysi odat va qaysi kun uchun */}
      <div className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white/10 text-text"
          aria-label={t('proof.cancel')}
        >
          ✕
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {habit && (
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-xl">
              {habit.icon}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate font-display text-base text-text">
              {habitName ?? (lateDay ? t('late.proofTitle') : t('proof2.today'))}
            </p>
            <p className={`truncate text-xs ${lateDay ? 'text-witness' : 'text-white/60'}`}>
              {lateDate ? `🕊 ${t('proof2.forYesterday', { date: lateDate })}` : t('proof2.today')}
              {ctxTitle && ` · ${ctxTitle}`}
            </p>
          </div>
        </div>
      </div>

      {/* Kamera / skrinshot / preview */}
      <div className="relative flex-1 overflow-hidden">
        {!isScreenshot && (
          <video
            ref={videoRef}
            playsInline
            muted
            className={`h-full w-full object-cover ${facing === 'user' ? '-scale-x-100' : ''} ${phase === 'captured' || phase === 'sending' || phase === 'failed' || phase === 'sent' ? 'hidden' : ''}`}
          />
        )}
        {shot && (phase === 'captured' || phase === 'sending' || phase === 'failed' || phase === 'sent') && (
          <img src={shot} alt="" className="h-full w-full object-contain" />
        )}
        <canvas ref={canvasRef} className="hidden" />

        {/* Kamera yo'riqnomasi */}
        {phase === 'ready' && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 text-center">
            <span className="rounded-full bg-black/50 px-3 py-1.5 text-sm text-white/90 backdrop-blur">
              {t('proof2.hint')}
            </span>
          </div>
        )}

        {/* Skrinshot tanlash ekrani */}
        {phase === 'pick' && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center">
            <div>
              <p className="mb-3 text-5xl">🖼</p>
              <p className="mb-1 font-display text-lg text-text">{t('proof2.pickTitle')}</p>
              <p className="mb-5 text-sm text-muted">{t('proof2.pickHint')}</p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-12 rounded-2xl bg-you px-6 py-3 font-semibold text-bg transition active:scale-95"
              >
                🖼 {t('proof2.pick')}
              </button>
            </div>
          </div>
        )}

        {phase === 'loading' && (
          <div className="absolute inset-0 grid place-items-center text-muted">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-you" />
          </div>
        )}

        {(phase === 'denied' || phase === 'nocamera') && (
          <div className="absolute inset-0 grid place-items-center px-8 text-center">
            <div>
              <p className="mb-2 text-4xl">📷</p>
              <p className="mb-1 font-display text-lg text-text">
                {phase === 'denied' ? t('proof.permissionTitle') : t('proof.noCamera')}
              </p>
              {phase === 'denied' && (
                <>
                  <p className="text-sm text-muted">{t('proof2.permissionBody')}</p>
                  <p className="mt-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-xs text-muted">
                    💡 {t('proof2.permissionHow')}
                  </p>
                </>
              )}
              <button
                type="button"
                onClick={phase === 'denied' ? () => startCamera() : () => navigate(-1)}
                className="mt-5 min-h-12 rounded-2xl bg-you px-6 py-3 font-semibold text-bg transition active:scale-95"
              >
                {phase === 'denied' ? t('proof2.tryAgain') : t('proof.cancel')}
              </button>
            </div>
          </div>
        )}

        <AnimatePresence>
          {phase === 'sent' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="absolute inset-0 grid place-items-center bg-black/60 backdrop-blur"
            >
              <motion.div
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 300, damping: 18 }}
                className="grid h-24 w-24 place-items-center rounded-full bg-approve text-5xl text-black"
              >
                ✓
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Boshqaruv */}
      <div className="px-8 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {phase === 'ready' && (
          <div className="flex items-center justify-between px-2">
            {/* Fonarik (chap) */}
            <button
              type="button"
              onClick={toggleTorch}
              disabled={!torchSupported}
              aria-label={t('proof.torch')}
              aria-pressed={torchOn}
              className={`grid h-12 w-12 place-items-center rounded-full border text-xl backdrop-blur-md transition active:scale-90 ${
                torchOn
                  ? 'border-you/70 bg-you text-bg shadow-[0_0_20px_rgba(246,176,30,0.55)]'
                  : 'border-white/20 bg-white/10 text-white'
              } ${torchSupported ? '' : 'pointer-events-none opacity-30'}`}
            >
              🔦
            </button>

            {/* Shutter (markaz) */}
            <button
              type="button"
              onClick={capture}
              aria-label={t('proof.capture')}
              className="grid h-[74px] w-[74px] place-items-center rounded-full ring-4 ring-white/85 transition active:scale-90"
            >
              <span className="h-[58px] w-[58px] rounded-full bg-white transition group-active:scale-90" />
            </button>

            {/* Kamera almashtirish (o'ng) */}
            <button
              type="button"
              onClick={flipCamera}
              aria-label={t('proof.flip')}
              className="grid h-12 w-12 place-items-center rounded-full border border-white/20 bg-white/10 text-xl text-white backdrop-blur-md transition active:scale-90 active:rotate-180"
            >
              🔄
            </button>
          </div>
        )}

        {/* Yuborishdan oldingi lahza — isbot qaysi kunga tushishi shu yerda
            aytilishi kerak, aks holda foydalanuvchi keyin bilib qoladi */}
        {(phase === 'captured' || phase === 'sending' || phase === 'failed') && <GraceBanner />}

        {phase === 'failed' && (
          <div
            role="alert"
            className="mb-3 flex items-start gap-2.5 rounded-2xl border border-reject/40 bg-reject/10 px-4 py-2.5"
          >
            <span className="shrink-0 text-base leading-tight">⚠️</span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-reject">{t('proof2.failed')}</p>
              <p className="text-xs text-white/70">{t('proof2.failedHint')}</p>
            </div>
          </div>
        )}

        {(phase === 'captured' || phase === 'sending' || phase === 'failed') && (
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t('proof.notePlaceholder')}
            maxLength={280}
            disabled={phase === 'sending'}
            className="mb-3 w-full rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-white/50 outline-none focus:border-you disabled:opacity-50"
          />
        )}

        {(phase === 'captured' || phase === 'sending' || phase === 'failed') && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={retake}
              disabled={phase === 'sending'}
              className="min-h-12 flex-1 rounded-2xl border border-line bg-surface py-3.5 font-medium text-text transition active:scale-[0.98] disabled:opacity-50"
            >
              {t('proof2.retake')}
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={phase === 'sending'}
              className="min-h-12 flex-1 rounded-2xl bg-you py-3.5 font-display text-lg text-bg shadow-[0_8px_30px_rgba(246,176,30,0.35)] transition active:scale-[0.98] disabled:opacity-70"
            >
              {phase === 'sending'
                ? t('proof.sending')
                : phase === 'failed'
                  ? `↻ ${t('proof2.retry')}`
                  : t('proof.submit')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

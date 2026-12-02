/* Telegram Mini App SDK yordamchilari */

type PopupButton = { id?: string; type?: 'default' | 'ok' | 'close' | 'cancel' | 'destructive'; text?: string }

type TgWebApp = {
  initData: string
  initDataUnsafe?: {
    user?: { id?: number; language_code?: string }
    start_param?: string
  }
  version?: string
  ready: () => void
  expand: () => void
  colorScheme?: string
  isVersionAtLeast?: (v: string) => boolean
  setHeaderColor?: (c: string) => void
  setBackgroundColor?: (c: string) => void
  setBottomBarColor?: (c: string) => void
  openTelegramLink?: (url: string) => void
  showPopup?: (
    params: { title?: string; message: string; buttons?: PopupButton[] },
    cb?: (id: string) => void,
  ) => void
  BackButton?: {
    show: () => void
    hide: () => void
    onClick: (cb: () => void) => void
    offClick: (cb: () => void) => void
  }
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void
    selectionChanged: () => void
  }
}

function tg(): TgWebApp | undefined {
  return (window as unknown as { Telegram?: { WebApp?: TgWebApp } }).Telegram
    ?.WebApp
}

function atLeast(v: string): boolean {
  const wa = tg()
  return !!wa?.isVersionAtLeast?.(v)
}

/** Ilova foni — Telegram sarlavhasi bilan "tikuv" ko'rinmasin. */
const APP_BG = '#17131c'
const BAR_BG = '#211a28'

export function initTelegram() {
  const wa = tg()
  if (!wa) return
  wa.ready()
  wa.expand()
  try {
    if (atLeast('6.1')) {
      wa.setHeaderColor?.(APP_BG)
      wa.setBackgroundColor?.(APP_BG)
    }
    if (atLeast('7.10')) wa.setBottomBarColor?.(BAR_BG)
  } catch {
    /* eski klient — e'tiborsiz */
  }
}

/** Telegram ichida bo'lsa — initData; aks holda dev rejim (null) */
export function getInitData(): string | null {
  return tg()?.initData || null
}

export function getTelegramLang(): string | undefined {
  return tg()?.initDataUnsafe?.user?.language_code
}

/** Deep-link start param (masalan "battle_abc123") — taklif uchun */
export function getStartParam(): string | null {
  const p = tg()?.initDataUnsafe?.start_param
  if (p) return p
  const url = new URLSearchParams(window.location.search)
  return url.get('tgWebAppStartParam') || url.get('startapp') || null
}

// ---- Haptic --------------------------------------------------------------

function safe(fn: () => void) {
  try {
    if (atLeast('6.1')) fn()
  } catch {
    /* jim */
  }
}

/** Teginish sezgisi — Telegram tashqarisida jim. */
export const haptic = {
  tap: () => safe(() => tg()?.HapticFeedback?.impactOccurred('light')),
  select: () => safe(() => tg()?.HapticFeedback?.selectionChanged()),
  success: () => safe(() => tg()?.HapticFeedback?.notificationOccurred('success')),
  error: () => safe(() => tg()?.HapticFeedback?.notificationOccurred('error')),
  warning: () => safe(() => tg()?.HapticFeedback?.notificationOccurred('warning')),
}

// ---- Tasdiqlash oynasi ---------------------------------------------------

/**
 * Xavfli amal uchun tasdiq — Telegram'ning o'z oynasi (destructive tugma
 * qizil), tashqarida — brauzer confirm.
 */
export function confirmAction(opts: {
  title?: string
  message: string
  confirm: string
  cancel: string
  destructive?: boolean
}): Promise<boolean> {
  const wa = tg()
  if (wa?.showPopup && atLeast('6.2')) {
    return new Promise((resolve) => {
      try {
        wa.showPopup!(
          {
            title: opts.title?.slice(0, 64),
            message: opts.message.slice(0, 256),
            buttons: [
              { id: 'cancel', type: 'default', text: opts.cancel },
              { id: 'ok', type: opts.destructive ? 'destructive' : 'default', text: opts.confirm },
            ],
          },
          (id) => resolve(id === 'ok'),
        )
      } catch {
        resolve(window.confirm(opts.message))
      }
    })
  }
  return Promise.resolve(window.confirm([opts.title, opts.message].filter(Boolean).join('\n\n')))
}

// ---- Ulashish ------------------------------------------------------------

/**
 * Havolani Telegram'da do'stga yuborish oynasini ochadi (chat tanlanadi).
 * Telegram tashqarisida — Web Share yoki yangi oyna.
 */
export function shareLink(url: string, text: string) {
  const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`
  const wa = tg()
  if (wa?.openTelegramLink && atLeast('6.1')) {
    wa.openTelegramLink(share)
    return
  }
  if (navigator.share) {
    navigator.share({ url, text }).catch(() => {})
    return
  }
  window.open(share, '_blank')
}

/** Nusxalash — natijasini qaytaradi (aldovchi "Nusxalandi!" bo'lmasin). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

// ---- Orqaga tugmasi ------------------------------------------------------

/**
 * Telegram'ning tizim "orqaga" tugmasi. Faqat bitta handler faol bo'ladi —
 * oxirgi o'rnatilgan. `null` — yashirish.
 */
let currentBack: (() => void) | null = null

export function setBackButton(handler: (() => void) | null) {
  const bb = tg()?.BackButton
  if (!bb || !atLeast('6.1')) return
  if (currentBack) bb.offClick(currentBack)
  currentBack = handler
  if (handler) {
    bb.onClick(handler)
    bb.show()
  } else {
    bb.hide()
  }
}

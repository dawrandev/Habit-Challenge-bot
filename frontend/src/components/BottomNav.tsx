import { NavLink } from 'react-router-dom'
import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { useVerifyQueue } from '../lib/api'
import { haptic } from '../lib/telegram'

/*
 * Ilgari 2-tab qattiq `/battle/1` ga ketardi — har foydalanuvchini 1-duelga
 * olib borardi (ko'pchilikda u yo'q yoki begona). O'rniga Missiya bo'limi.
 */
const tabs = [
  { to: '/', icon: '🏠', key: 'home' },
  { to: '/quests', icon: '🎯', key: 'quests' },
  { to: '/activity', icon: '🔔', key: 'activity' },
  { to: '/chat', icon: '💬', key: 'chat' },
  { to: '/profile', icon: '👤', key: 'profile' },
] as const

export default function BottomNav() {
  const { t } = useTranslation()
  // Raqib isboti tekshiruvni kutyapti — buni faqat tabga kirib bilish mumkin edi
  const { data: queue } = useVerifyQueue()
  const badges: Partial<Record<(typeof tabs)[number]['key'], number>> = {
    activity: queue?.length ?? 0,
  }
  return (
    <nav className="sticky bottom-0 z-10 border-t border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-md items-stretch justify-between px-2 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {tabs.map((tab) => (
          <NavLink
            key={tab.key}
            to={tab.to}
            onClick={() => haptic.select()}
            className="relative flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[11px] font-medium"
          >
            {({ isActive }) => (
              <>
                <motion.span
                  className="text-lg"
                  animate={{ scale: isActive ? 1.18 : 1, y: isActive ? -1 : 0 }}
                  transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                >
                  {tab.icon}
                </motion.span>
                {!!badges[tab.key] && (
                  <span className="absolute top-0 left-1/2 ml-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-reject px-1 text-[10px] leading-none font-bold text-white ring-2 ring-surface">
                    {badges[tab.key]! > 9 ? '9+' : badges[tab.key]}
                  </span>
                )}
                <span className={isActive ? 'text-you' : 'text-muted'}>
                  {t(`nav.${tab.key}`)}
                </span>
                {isActive && (
                  <motion.span
                    layoutId="tab-dot"
                    className="absolute -top-[9px] h-1 w-6 rounded-full bg-you"
                    transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                  />
                )}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

import { motion } from 'motion/react'
import type { ReactNode } from 'react'

/** Har sahifa uchun yagona kirish/chiqish animatsiyasi */
export default function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      // Chiqish deyarli darhol — tab almashganda kontent kutib turmasin
      exit={{ opacity: 0, transition: { duration: 0.06 } }}
      transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
      className="flex min-h-full flex-col"
    >
      {children}
    </motion.div>
  )
}

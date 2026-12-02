import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'

// Shriftlar. Archivo = width o'qi (Expanded tablo). Inter/JetBrains index = Kirill (rus) ham.
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/inter'
import '@fontsource-variable/jetbrains-mono'

import i18n from './i18n'
import './index.css'
import App from './App.tsx'
import { initTelegram } from './lib/telegram'
import { errorText, toast } from './lib/toast'

initTelegram()

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15_000, retry: 1 } },
  // Xato endi jim yutilmaydi: har qanday amal muvaffaqiyatsiz bo'lsa — toast.
  // O'z xatosini o'zi ko'rsatadigan joy `meta: { silentError: true }` beradi.
  mutationCache: new MutationCache({
    onError: (error, _vars, _ctx, mutation) => {
      if (mutation.meta?.silentError) return
      toast.error(errorText(error, i18n.t('common.error')))
    },
  }),
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
)

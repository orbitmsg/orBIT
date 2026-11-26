import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './App.css'

if (typeof window !== 'undefined' && !(window as any).orbita) {
  import('./web-orb').then(({ initWebOrb }) => {
    initWebOrb();
  });
}

const LOADABLE_FONTS = new Set([
  'JetBrains Mono',
  'Inter',
  'Roboto',
  'Open Sans',
  'Lato',
  'Montserrat',
  'Poppins',
  'Nunito',
  'Rubik',
  'Fira Sans',
  'Ubuntu',
  'Manrope',
  'Fira Code',
  'Merriweather',
  'Playfair Display',
  'Caveat',
  'Pacifico',
])

async function preloadResourcesAndNotify() {
  if (typeof document !== 'undefined' && document.fonts) {
    try {
      let savedFont = ''
      try {
        savedFont = localStorage.getItem('orbita_font_family') || ''
      } catch {}

      const tasks: Promise<unknown>[] = [
        document.fonts.load('21px "Apple Color Emoji"', '😀🎉🚀❤️👍'),
      ]

      if (savedFont && LOADABLE_FONTS.has(savedFont)) {
        tasks.push(
          document.fonts.load(`14px "${savedFont}"`, 'Orbita 123 abc абв ABC АБВ'),
          document.fonts.load(`700 14px "${savedFont}"`, 'Orbita 123 abc абв ABC АБВ'),
        )
      }

      await Promise.allSettled(tasks)
    } catch {}
  }
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

void preloadResourcesAndNotify()
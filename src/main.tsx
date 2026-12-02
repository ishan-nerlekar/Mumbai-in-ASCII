import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// iPhone Safari 26+ draws the page behind its glass bars only where the page itself reaches there:
// mark it for the .ios-glass rules in styles.css and park the page one guard band down.
const safari = /iP(hone|od).*Version\/(\d+)/.exec(navigator.userAgent)
if (safari && Number(safari[2]) >= 26) {
  const root = document.documentElement
  root.classList.add('ios-glass')
  const park = () => scrollTo(0, parseFloat(getComputedStyle(root).getPropertyValue('--bleed-top')) || 0)
  addEventListener('load', park)
  addEventListener('resize', park)
}

createRoot(document.getElementById('root')!).render(<App />)

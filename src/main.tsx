import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import App from './App.tsx'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable.css'
import './styles/app.css'
import { App } from './App'
import { FloatingRoot } from './components/float/FloatingRoot'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <FloatingRoot />
  </StrictMode>
)

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { DriverApp } from './App'

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <DriverApp />
    </StrictMode>
)

import { Outlet } from 'react-router-dom'
import { Sidebar } from './Sidebar'
import { Header } from './Header'

export function AppLayout() {
    return (
        <div className="vs-shell">
            <Sidebar />
            <div className="vs-main">
                <Header />
                <main className="vs-content">
                    <Outlet />
                </main>
            </div>
        </div>
    )
}

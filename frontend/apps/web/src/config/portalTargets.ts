export interface PortalTarget {
    id: 'driver' | 'customer' | 'admin'
    title: string
    description: string
    cta: string
    image: string
    href: string
    isExternal: boolean
}

const isDev = import.meta.env.DEV

export const portalTargets: PortalTarget[] = [
    {
        id: 'driver',
        title: 'Sou Motorista',
        description:
            'Gerencie suas entregas, acompanhe rotas e compartilhe sua localização em tempo real.',
        cta: 'ACESSAR ÁREA DO MOTORISTA',
        image: '/images/portal-driver.jpg',
        href: import.meta.env.VITE_DRIVER_URL || (isDev ? 'http://localhost:5174' : ''),
        isExternal: true
    },
    {
        id: 'customer',
        title: 'Sou Solicitante',
        description:
            'Solicite serviços, acompanhe suas entregas e visualize o trajeto em tempo real.',
        cta: 'ACESSAR ÁREA DO SOLICITANTE',
        image: '/images/portal-customer.jpg',
        href: import.meta.env.VITE_CUSTOMER_URL || (isDev ? 'http://localhost:5175' : ''),
        isExternal: true
    },
    {
        id: 'admin',
        title: 'Administração',
        description: 'Gerencie solicitações, motoristas, entregas e operações da plataforma.',
        cta: 'ACESSAR CENTRAL DE GESTÃO',
        image: '/images/portal-admin.jpg',
        href: import.meta.env.VITE_ADMIN_URL || '/login',
        isExternal: false
    }
]

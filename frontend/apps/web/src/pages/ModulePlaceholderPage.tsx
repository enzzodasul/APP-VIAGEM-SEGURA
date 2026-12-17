import { Card, EmptyState } from '../components/ui'

export function ModulePlaceholderPage({
    title,
    backendDependency
}: {
    title: string
    backendDependency: string
}) {
    return (
        <Card title={title}>
            <EmptyState
                title="Módulo planejado — aguardando endpoints dedicados na API"
                description={`Dependência registrada: ${backendDependency}. Nenhum dado fictício é exibido.`}
            />
        </Card>
    )
}

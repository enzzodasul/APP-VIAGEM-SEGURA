import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { DeliveryRecord } from '@viagem-segura/api-client'
import { DeliveryStatus, MembershipRole, VehicleType } from '@viagem-segura/types'
import {
    Badge,
    Button,
    Card,
    EmptyState,
    ErrorState,
    Input,
    Loading,
    Modal,
    Select,
    Table,
    type BadgeTone,
    type TableColumn
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { apiClient } from '../services/api'

function statusTone(status: DeliveryStatus): BadgeTone {
    switch (status) {
        case DeliveryStatus.DELIVERED:
            return 'success'
        case DeliveryStatus.IN_TRANSIT:
        case DeliveryStatus.DISPATCHED:
            return 'info'
        case DeliveryStatus.CANCELLED:
        case DeliveryStatus.DELIVERY_FAILED:
            return 'danger'
        default:
            return 'warning'
    }
}

export function DeliveriesPage() {
    const { hasRole } = useAuth()
    const canCreate = hasRole([MembershipRole.OWNER, MembershipRole.ADMIN])

    const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([])
    const [total, setTotal] = useState(0)
    const [page, setPage] = useState(0)
    const pageSize = 20
    const [search, setSearch] = useState('')
    const [statusFilter, setStatusFilter] = useState<string>('')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const [modalOpen, setModalOpen] = useState(false)
    const [creating, setCreating] = useState(false)
    const [createError, setCreateError] = useState<string | null>(null)
    const [customerId, setCustomerId] = useState('')
    const [pickupAddress, setPickupAddress] = useState('')
    const [pickupLatitude, setPickupLatitude] = useState('-23.5505')
    const [pickupLongitude, setPickupLongitude] = useState('-46.6333')
    const [dropoffAddress, setDropoffAddress] = useState('')
    const [dropoffLatitude, setDropoffLatitude] = useState('-23.5600')
    const [dropoffLongitude, setDropoffLongitude] = useState('-46.6500')
    const [vehicleType, setVehicleType] = useState<VehicleType>(VehicleType.MOTORCYCLE)

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const res = await apiClient.listDeliveries({
                status: statusFilter ? (statusFilter as DeliveryStatus) : undefined,
                limit: pageSize,
                offset: page * pageSize
            })
            setDeliveries(res.deliveries)
            setTotal(res.total)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar entregas.')
        } finally {
            setLoading(false)
        }
    }, [statusFilter, page])

    useEffect(() => {
        void load()
    }, [load])

    async function handleCreate(e: FormEvent) {
        e.preventDefault()
        setCreating(true)
        setCreateError(null)
        try {
            await apiClient.createDelivery({
                customerId: customerId.trim(),
                pickupAddress: pickupAddress.trim(),
                pickupLatitude: Number(pickupLatitude),
                pickupLongitude: Number(pickupLongitude),
                dropoffAddress: dropoffAddress.trim(),
                dropoffLatitude: Number(dropoffLatitude),
                dropoffLongitude: Number(dropoffLongitude),
                vehicleType
            })
            setModalOpen(false)
            setCustomerId('')
            setPickupAddress('')
            setDropoffAddress('')
            await load()
        } catch (err) {
            setCreateError(err instanceof Error ? err.message : 'Falha ao criar entrega.')
        } finally {
            setCreating(false)
        }
    }

    const columns: TableColumn<DeliveryRecord>[] = [
        {
            key: 'code',
            header: 'Código',
            render: (row) => <Link to={`/deliveries/${row.id}`}>{row.trackingCode}</Link>
        },
        {
            key: 'status',
            header: 'Status',
            render: (row) => <Badge tone={statusTone(row.status)}>{row.status}</Badge>
        },
        { key: 'pickup', header: 'Coleta', render: (row) => row.pickupAddress },
        { key: 'dropoff', header: 'Entrega', render: (row) => row.dropoffAddress },
        { key: 'vehicle', header: 'Veículo', render: (row) => row.vehicleType },
        {
            key: 'actions',
            header: 'Rastreamento',
            render: (row) => (
                <Link
                    to={`/tracking/${row.id}`}
                    style={{ fontSize: 13 }}
                >
                    Abrir Mapa
                </Link>
            )
        }
    ]

    return (
        <div style={{ display: 'grid', gap: 16 }}>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12
                }}
            >
                <h1 style={{ margin: 0, fontSize: 22 }}>Entregas</h1>
                {canCreate && (
                    <Button
                        type="button"
                        onClick={() => setModalOpen(true)}
                    >
                        Nova Entrega
                    </Button>
                )}
            </div>

            <Card>
                <div style={{ maxWidth: 260, marginBottom: 12 }}>
                    <Select
                        label="Filtrar por status"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        options={[
                            { value: '', label: 'Todos' },
                            ...Object.values(DeliveryStatus).map((s) => ({ value: s, label: s }))
                        ]}
                    />
                </div>

                {loading ? (
                    <Loading />
                ) : error ? (
                    <ErrorState
                        message={error}
                        onRetry={load}
                    />
                ) : deliveries.length === 0 ? (
                    <EmptyState
                        title="Nenhuma entrega encontrada"
                        description="Ajuste o filtro ou cadastre uma nova entrega."
                    />
                ) : (
                    <Table
                        columns={columns}
                        rows={deliveries}
                        getRowKey={(r) => r.id}
                    />
                )}
            </Card>

            <Modal
                open={modalOpen}
                title="Nova Entrega"
                onClose={() => setModalOpen(false)}
            >
                <form onSubmit={handleCreate}>
                    <Input
                        label="CustomerProfile ID (UUID)"
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                        required
                    />
                    <Input
                        label="Endereço de Coleta"
                        value={pickupAddress}
                        onChange={(e) => setPickupAddress(e.target.value)}
                        required
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <Input
                            label="Latitude Coleta"
                            type="number"
                            step="any"
                            value={pickupLatitude}
                            onChange={(e) => setPickupLatitude(e.target.value)}
                            required
                        />
                        <Input
                            label="Longitude Coleta"
                            type="number"
                            step="any"
                            value={pickupLongitude}
                            onChange={(e) => setPickupLongitude(e.target.value)}
                            required
                        />
                    </div>
                    <Input
                        label="Endereço de Destino"
                        value={dropoffAddress}
                        onChange={(e) => setDropoffAddress(e.target.value)}
                        required
                    />
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <Input
                            label="Latitude Destino"
                            type="number"
                            step="any"
                            value={dropoffLatitude}
                            onChange={(e) => setDropoffLatitude(e.target.value)}
                            required
                        />
                        <Input
                            label="Longitude Destino"
                            type="number"
                            step="any"
                            value={dropoffLongitude}
                            onChange={(e) => setDropoffLongitude(e.target.value)}
                            required
                        />
                    </div>
                    <Select
                        label="Tipo de Veículo"
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                        options={Object.values(VehicleType).map((v) => ({ value: v, label: v }))}
                    />
                    {createError && (
                        <div style={{ marginBottom: 12 }}>
                            <ErrorState message={createError} />
                        </div>
                    )}
                    <Button
                        type="submit"
                        disabled={creating}
                        style={{ width: '100%' }}
                    >
                        {creating ? 'Criando...' : 'Criar Entrega'}
                    </Button>
                </form>
            </Modal>
        </div>
    )
}

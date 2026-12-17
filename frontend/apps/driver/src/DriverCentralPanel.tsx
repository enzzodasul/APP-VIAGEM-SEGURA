import { useCallback, useEffect, useState, type FormEvent } from 'react'

interface VehicleItem {
    id: string
    vehicleType: string
    brand: string
    model: string
    year: number | null
    color: string | null
    plateNumber: string | null
    isPrimary: boolean
}

export function DriverCentralPanel({ getToken }: { getToken: () => string | null }) {
    const [subTab, setSubTab] = useState<'profile' | 'vehicles' | 'schedule' | 'pricing'>('profile')
    const [displayName, setDisplayName] = useState('')
    const [username, setUsername] = useState('')
    const [serviceRegion, setServiceRegion] = useState('')
    const [connectionCode, setConnectionCode] = useState('')
    const [pricingMode, setPricingMode] = useState<'PER_KM' | 'NEGOTIABLE'>('PER_KM')
    const [pricePerKmReais, setPricePerKmReais] = useState('2.50')
    const [minimumFeeReais, setMinimumFeeReais] = useState('0.00')
    const [vehicles, setVehicles] = useState<VehicleItem[]>([])
    const [vType, setVType] = useState('MOTO')
    const [vBrand, setVBrand] = useState('')
    const [vModel, setVModel] = useState('')
    const [scheduleText, setScheduleText] = useState('Seg a Sex · 08:00 às 18:00')
    const [loading, setLoading] = useState(false)
    const [feedback, setFeedback] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const authHeaders = useCallback(() => {
        const token = getToken()
        return {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
    }, [getToken])

    const loadAll = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const [pRes, vRes] = await Promise.all([
                fetch('/driver-profile/me', { headers: authHeaders() }),
                fetch('/driver-profile/me/vehicles', { headers: authHeaders() })
            ])
            if (pRes.ok) {
                const pData = await pRes.json()
                const p = pData.profile
                if (p) {
                    setDisplayName(p.displayName ?? '')
                    setUsername(p.username ?? '')
                    setServiceRegion(p.serviceRegion ?? '')
                    setConnectionCode(p.connectionCode ?? '')
                    setPricingMode(p.pricingMode === 'NEGOTIABLE' ? 'NEGOTIABLE' : 'PER_KM')
                    setPricePerKmReais(((p.pricePerKmCents ?? 250) / 100).toFixed(2))
                    setMinimumFeeReais(((p.minimumFeeCents ?? 0) / 100).toFixed(2))
                    if (p.scheduleJson?.summary) setScheduleText(String(p.scheduleJson.summary))
                }
            }
            if (vRes.ok) {
                const vData = await vRes.json()
                setVehicles(vData.vehicles ?? [])
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar Central do Motorista.')
        } finally {
            setLoading(false)
        }
    }, [authHeaders])

    useEffect(() => {
        void loadAll()
    }, [loadAll])

    async function saveProfile(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch('/driver-profile/me', {
                method: 'PUT',
                headers: authHeaders(),
                body: JSON.stringify({
                    displayName: displayName.trim(),
                    username: username.trim() || undefined,
                    serviceRegion: serviceRegion.trim() || undefined
                })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao salvar perfil.')
            setFeedback('Perfil atualizado com sucesso.')
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao salvar perfil.')
        } finally {
            setLoading(false)
        }
    }

    async function addVehicle(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch('/driver-profile/me/vehicles', {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify({
                    vehicleType: vType,
                    brand: vBrand.trim(),
                    model: vModel.trim(),
                    isPrimary: vehicles.length === 0
                })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao cadastrar veículo.')
            setVBrand('')
            setVModel('')
            setFeedback('Veículo cadastrado.')
            await loadAll()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao cadastrar veículo.')
        } finally {
            setLoading(false)
        }
    }

    async function removeVehicle(id: string) {
        setLoading(true)
        try {
            await fetch(`/driver-profile/me/vehicles/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: authHeaders()
            })
            await loadAll()
        } finally {
            setLoading(false)
        }
    }

    async function savePricing(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const pricePerKmCents = Math.max(
                0,
                Math.round(Number(pricePerKmReais.replace(',', '.')) * 100)
            )
            const minimumFeeCents = Math.max(
                0,
                Math.round(Number(minimumFeeReais.replace(',', '.')) * 100)
            )
            const res = await fetch('/driver-profile/me/pricing', {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ pricingMode, pricePerKmCents, minimumFeeCents })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao salvar preços.')
            setFeedback('Tarifas atualizadas.')
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao salvar preços.')
        } finally {
            setLoading(false)
        }
    }

    async function saveSchedule(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch('/driver-profile/me/schedule', {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ schedule: { summary: scheduleText.trim() } })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao salvar horários.')
            setFeedback('Horários atualizados.')
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao salvar horários.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', gap: 6 }}>
                {[
                    { id: 'profile', label: 'Perfil' },
                    { id: 'vehicles', label: 'Veículos' },
                    { id: 'schedule', label: 'Horários' },
                    { id: 'pricing', label: 'Preços' }
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                            setSubTab(t.id as 'profile' | 'vehicles' | 'schedule' | 'pricing')
                        }
                        style={{
                            flex: 1,
                            minHeight: 40,
                            borderRadius: 8,
                            border: 'none',
                            background: subTab === t.id ? '#059669' : '#e2e8f0',
                            color: subTab === t.id ? '#fff' : '#334155',
                            fontWeight: 600,
                            fontSize: 12,
                            cursor: 'pointer'
                        }}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {error && <div style={{ color: '#b91c1c', fontSize: 13 }}>{error}</div>}
            {feedback && (
                <div style={{ color: '#059669', fontSize: 13, fontWeight: 600 }}>{feedback}</div>
            )}

            {subTab === 'profile' && (
                <form
                    onSubmit={saveProfile}
                    style={{
                        background: '#fff',
                        padding: 16,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        display: 'grid',
                        gap: 10
                    }}
                >
                    <strong style={{ fontSize: 15 }}>Meu Perfil Profissional</strong>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                        Código de conexão: <strong>{connectionCode || '—'}</strong>
                    </div>
                    <input
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Nome público"
                        required
                        style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                    <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username (ex: dev-driver)"
                        style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                    <input
                        value={serviceRegion}
                        onChange={(e) => setServiceRegion(e.target.value)}
                        placeholder="Região de atendimento"
                        style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            minHeight: 42,
                            borderRadius: 8,
                            background: '#059669',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600
                        }}
                    >
                        {loading ? 'Salvando...' : 'Salvar Perfil'}
                    </button>
                </form>
            )}

            {subTab === 'vehicles' && (
                <div
                    style={{
                        background: '#fff',
                        padding: 16,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        display: 'grid',
                        gap: 12
                    }}
                >
                    <strong style={{ fontSize: 15 }}>Meus Veículos ({vehicles.length})</strong>
                    <form
                        onSubmit={addVehicle}
                        style={{ display: 'grid', gap: 8 }}
                    >
                        <select
                            value={vType}
                            onChange={(e) => setVType(e.target.value)}
                            style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                        >
                            <option value="MOTO">Moto</option>
                            <option value="CARRO">Carro</option>
                            <option value="UTILITARIO">Utilitário</option>
                            <option value="BICICLETA">Bicicleta</option>
                        </select>
                        <input
                            value={vBrand}
                            onChange={(e) => setVBrand(e.target.value)}
                            placeholder="Marca (ex: Honda)"
                            required
                            style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                        />
                        <input
                            value={vModel}
                            onChange={(e) => setVModel(e.target.value)}
                            placeholder="Modelo (ex: CG 160)"
                            required
                            style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                        />
                        <button
                            type="submit"
                            disabled={loading}
                            style={{
                                minHeight: 42,
                                borderRadius: 8,
                                background: '#059669',
                                color: '#fff',
                                border: 'none',
                                fontWeight: 600
                            }}
                        >
                            Adicionar Veículo
                        </button>
                    </form>
                    {vehicles.map((v) => (
                        <div
                            key={v.id}
                            style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                paddingTop: 8,
                                borderTop: '1px solid #e2e8f0',
                                fontSize: 13
                            }}
                        >
                            <span>
                                <strong>{v.vehicleType}</strong> · {v.brand} {v.model}{' '}
                                {v.isPrimary ? '(Principal)' : ''}
                            </span>
                            <button
                                type="button"
                                onClick={() => void removeVehicle(v.id)}
                                style={{
                                    color: '#b91c1c',
                                    background: 'transparent',
                                    border: 'none',
                                    cursor: 'pointer',
                                    fontSize: 12
                                }}
                            >
                                Remover
                            </button>
                        </div>
                    ))}
                </div>
            )}

            {subTab === 'schedule' && (
                <form
                    onSubmit={saveSchedule}
                    style={{
                        background: '#fff',
                        padding: 16,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        display: 'grid',
                        gap: 10
                    }}
                >
                    <strong style={{ fontSize: 15 }}>Horários de Atendimento</strong>
                    <input
                        value={scheduleText}
                        onChange={(e) => setScheduleText(e.target.value)}
                        placeholder="Ex: Seg a Sex · 08:00 às 18:00"
                        style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    />
                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            minHeight: 42,
                            borderRadius: 8,
                            background: '#059669',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600
                        }}
                    >
                        Salvar Horários
                    </button>
                </form>
            )}

            {subTab === 'pricing' && (
                <form
                    onSubmit={savePricing}
                    style={{
                        background: '#fff',
                        padding: 16,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        display: 'grid',
                        gap: 10
                    }}
                >
                    <strong style={{ fontSize: 15 }}>Preços e Condições</strong>
                    <select
                        value={pricingMode}
                        onChange={(e) => setPricingMode(e.target.value as 'PER_KM' | 'NEGOTIABLE')}
                        style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    >
                        <option value="PER_KM">Preço por Quilômetro (R$/km)</option>
                        <option value="NEGOTIABLE">A combinar com o cliente</option>
                    </select>
                    {pricingMode === 'PER_KM' && (
                        <>
                            <input
                                value={pricePerKmReais}
                                onChange={(e) => setPricePerKmReais(e.target.value)}
                                placeholder="Valor por km (ex: 2.50)"
                                style={{
                                    padding: 10,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1'
                                }}
                            />
                            <input
                                value={minimumFeeReais}
                                onChange={(e) => setMinimumFeeReais(e.target.value)}
                                placeholder="Valor mínimo (ex: 10.00)"
                                style={{
                                    padding: 10,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1'
                                }}
                            />
                        </>
                    )}
                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            minHeight: 42,
                            borderRadius: 8,
                            background: '#059669',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600
                        }}
                    >
                        Salvar Tarifas
                    </button>
                </form>
            )}
        </div>
    )
}

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../contexts/AuthContext";

interface OrgUser {
  id: string;
  email: string;
  name: string;
  isActive: boolean;
  role: string;
  membershipStatus: string;
  createdAt?: string;
}

const ROLE_OPTIONS = ["ADMIN", "DISPATCHER", "DRIVER", "CUSTOMER"] as const;

export function UsersPage() {
  const { session } = useAuth();
  const token =
    typeof window !== "undefined" && session
      ? sessionStorage.getItem("vg_token") ?? localStorage.getItem("vg_token")
      : null;
  const [users, setUsers] = useState<OrgUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<string>("DRIVER");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editRole, setEditRole] = useState("DRIVER");

  const apiBase = import.meta.env.VITE_API_URL ?? "";

  const loadUsers = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiBase}/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao carregar usuários.");
      setUsers(data.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar usuários.");
    } finally {
      setLoading(false);
    }
  }, [apiBase, token]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`${apiBase}/users`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name, email, password: password.trim() || undefined, role }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao criar usuário.");
      setName("");
      setEmail("");
      setPassword("");
      if (data.inviteError) {
        setError(`Usuário criado, mas falhou o envio do convite: ${data.inviteError}`);
      } else if (data.inviteSent) {
        setFeedback("Usuário cadastrado e convite de definição de senha enviado por e-mail.");
      } else {
        setFeedback("Usuário cadastrado com sucesso no Keycloak e PostgreSQL.");
      }
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar usuário.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendInvite(u: OrgUser) {
    if (!token) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`${apiBase}/users/${encodeURIComponent(u.id)}/resend-invite`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao reenviar convite.");
      setFeedback(`Convite de definição de senha reenviado para ${u.email}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao reenviar convite.");
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleActive(u: OrgUser) {
    if (!token) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`${apiBase}/users/${encodeURIComponent(u.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao atualizar status.");
      setFeedback(u.isActive ? "Usuário desativado." : "Usuário ativado.");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar status.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveEdit(e: FormEvent) {
    e.preventDefault();
    if (!token || !editingId) return;
    setLoading(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(`${apiBase}/users/${encodeURIComponent(editingId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ name: editName, role: editRole }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao editar usuário.");
      setEditingId(null);
      setFeedback("Usuário atualizado.");
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao editar usuário.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 1000, margin: "0 auto" }}>
      <h1 style={{ margin: "0 0 16px", fontSize: 22 }}>Gerenciamento de Usuários</h1>
      {error && <div style={{ padding: 12, marginBottom: 12, borderRadius: 8, background: "#fee2e2", color: "#991b1b" }}>{error}</div>}
      {feedback && <div style={{ padding: 12, marginBottom: 12, borderRadius: 8, background: "#dcfce7", color: "#166534" }}>{feedback}</div>}

      <form onSubmit={handleCreate} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, background: "#fff", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0", marginBottom: 20 }}>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome completo" required style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }} />
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" required style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }} />
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Senha inicial (opcional — vazio envia convite)" minLength={8} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }} />
        <select value={role} onChange={(e) => setRole(e.target.value)} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}>
          {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button type="submit" disabled={loading} style={{ padding: "8px 14px", borderRadius: 6, background: "#059669", color: "#fff", border: "none", fontWeight: 600, cursor: "pointer" }}>
          Cadastrar Usuário
        </button>
      </form>

      {editingId && (
        <form onSubmit={handleSaveEdit} style={{ display: "flex", gap: 10, flexWrap: "wrap", background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #cbd5e1", marginBottom: 16 }}>
          <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} required style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }} />
          <select value={editRole} onChange={(e) => setEditRole(e.target.value)} style={{ padding: 8, borderRadius: 6, border: "1px solid #cbd5e1" }}>
            {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <button type="submit" disabled={loading} style={{ padding: "8px 14px", borderRadius: 6, background: "#0284c7", color: "#fff", border: "none", fontWeight: 600 }}>Salvar</button>
          <button type="button" onClick={() => setEditingId(null)} style={{ padding: "8px 14px", borderRadius: 6, background: "#e2e8f0", border: "none" }}>Cancelar</button>
        </form>
      )}

      <div style={{ background: "#fff", borderRadius: 10, border: "1px solid #e2e8f0", overflow: "hidden" }}>
        {users.map((u) => (
          <div key={u.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 14, borderBottom: "1px solid #f1f5f9", gap: 12, flexWrap: "wrap" }}>
            <div>
              <strong>{u.name}</strong> <span style={{ fontSize: 12, color: "#64748b" }}>({u.email})</span>
              <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
                Papel: <strong>{u.role}</strong> · Status: <strong>{u.isActive ? "Ativo" : "Inativo"}</strong>
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => void handleResendInvite(u)} disabled={loading} style={{ padding: "6px 10px", borderRadius: 6, background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", cursor: "pointer" }}>
                Reenviar convite
              </button>
              <button type="button" onClick={() => { setEditingId(u.id); setEditName(u.name); setEditRole(u.role); }} style={{ padding: "6px 10px", borderRadius: 6, background: "#f1f5f9", border: "1px solid #cbd5e1", cursor: "pointer" }}>
                Editar
              </button>
              <button type="button" onClick={() => void handleToggleActive(u)} style={{ padding: "6px 10px", borderRadius: 6, background: u.isActive ? "#fee2e2" : "#dcfce7", color: u.isActive ? "#991b1b" : "#166534", border: "none", fontWeight: 600, cursor: "pointer" }}>
                {u.isActive ? "Desativar" : "Ativar"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

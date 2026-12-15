import { useState, type FormEvent } from "react";

interface PublicRegisterFormProps {
  onSuccess: () => void;
}

export function PublicRegisterForm({ onSuccess }: PublicRegisterFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const apiBase = import.meta.env.VITE_API_URL ?? "";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (password && password !== confirmPassword) {
      setError("As senhas não conferem.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`${apiBase}/public/register/driver`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          password: password.trim() || undefined,
          confirmPassword: confirmPassword.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message ?? "Erro ao realizar cadastro.");
      if (data.inviteError) {
        setError(`Conta criada, mas falhou o envio do convite: ${data.inviteError}`);
      } else if (data.inviteSent) {
        setFeedback("Cadastro realizado! Verifique seu e-mail para definir sua senha e fazer login.");
      } else {
        setFeedback("Cadastro de motorista realizado! Agora você já pode entrar com suas credenciais.");
      }
      setName("");
      setEmail("");
      setPassword("");
      setConfirmPassword("");
      onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao realizar cadastro.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: "grid", gap: 10 }}>
      <input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Nome completo"
        required
        style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
      />
      <input
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="E-mail"
        required
        style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
      />
      <input
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Senha (mín. 8 caracteres, opcional para convite)"
        minLength={8}
        style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
      />
      <input
        type="password"
        value={confirmPassword}
        onChange={(e) => setConfirmPassword(e.target.value)}
        placeholder="Confirmar senha"
        minLength={8}
        style={{ padding: 10, borderRadius: 6, border: "1px solid #cbd5e1" }}
      />
      {error && <div style={{ color: "#b91c1c", fontSize: 13 }}>{error}</div>}
      {feedback && <div style={{ color: "#15803d", fontSize: 13 }}>{feedback}</div>}
      <button
        type="submit"
        disabled={loading}
        style={{
          padding: 10,
          borderRadius: 6,
          background: "#0284c7",
          color: "#fff",
          border: "none",
          fontWeight: 600,
          cursor: "pointer",
        }}
      >
        {loading ? "Cadastrando..." : "Cadastrar como Motorista"}
      </button>
    </form>
  );
}

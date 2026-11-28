import { APP_ROUTES } from "./routes/routes";

export function App() {
  return (
    <main style={{ maxWidth: 880, margin: "40px auto", padding: "0 20px" }}>
      <h1>Viagem Segura — Painel Web</h1>
      <p>Estrutura base preparada para integração com Figma e API Fastify.</p>
      <h2>Rotas planejadas</h2>
      <ul>
        {APP_ROUTES.map((route) => (
          <li key={route.path}>
            <code>{route.path}</code> — {route.label}
          </li>
        ))}
      </ul>
    </main>
  );
}

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { portalTargets, type PortalTarget } from "../config/portalTargets";

export function PortalPage() {
  const navigate = useNavigate();
  const [configError, setConfigError] = useState<string | null>(null);

  function handleSelect(target: PortalTarget) {
    setConfigError(null);
    if (!target.href) {
      setConfigError(
        `O endereço de destino para "${target.title}" ainda não foi configurado neste ambiente.`
      );
      return;
    }
    if (target.isExternal || /^https?:\/\//i.test(target.href)) {
      if (typeof window !== "undefined") {
        try {
          const parsed = new URL(target.href);
          if (parsed.origin === window.location.origin) {
            navigate(`${parsed.pathname}${parsed.search}${parsed.hash}`);
            return;
          }
        } catch {
          // fallback to direct assignment
        }
        window.location.href = target.href;
      }
    } else {
      navigate(target.href);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "linear-gradient(180deg, #06130f 0%, #0f172a 100%)",
        color: "#f8fafc",
        fontFamily: "Inter, system-ui, -apple-system, sans-serif",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header
        style={{
          maxWidth: 1200,
          width: "100%",
          margin: "0 auto",
          padding: "28px 24px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 4,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: "50%",
              background: "#10b981",
              boxShadow: "0 0 0 4px rgba(16, 185, 129, 0.2)",
            }}
          />
          <span
            style={{
              fontSize: 15,
              fontWeight: 800,
              letterSpacing: "0.08em",
              color: "#ecfdf5",
            }}
          >
            VIAGEM RASTREADA
          </span>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "#94a3b8" }}>
          Plataforma inteligente de gestão e acompanhamento de entregas.
        </p>
      </header>

      <main
        style={{
          maxWidth: 1200,
          width: "100%",
          margin: "0 auto",
          padding: "24px 24px 48px",
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
        }}
      >
        <div style={{ marginBottom: 32 }}>
          <h1
            style={{
              margin: "0 0 10px",
              fontSize: "clamp(1.75rem, 3.2vw, 2.5rem)",
              fontWeight: 800,
              color: "#ffffff",
              letterSpacing: "-0.02em",
            }}
          >
            Tudo começa com uma escolha.
          </h1>
          <p style={{ margin: 0, fontSize: 16, color: "#cbd5e1", maxWidth: 620 }}>
            Acesse seu ambiente e acompanhe sua jornada com o Viagem Rastreada.
          </p>
        </div>

        {configError && (
          <div
            role="alert"
            style={{
              marginBottom: 20,
              padding: "12px 16px",
              borderRadius: 10,
              background: "rgba(245, 158, 11, 0.14)",
              border: "1px solid #f59e0b",
              color: "#fef3c7",
              fontSize: 14,
            }}
          >
            {configError}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: 20,
          }}
        >
          {portalTargets.map((target) => (
            <button
              key={target.id}
              type="button"
              onClick={() => handleSelect(target)}
              style={{
                position: "relative",
                minHeight: 380,
                borderRadius: 16,
                overflow: "hidden",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                background: "#0f172a",
                padding: 28,
                textAlign: "left",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                transition: "transform 0.2s ease, border-color 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-4px)";
                e.currentTarget.style.borderColor = "#10b981";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.borderColor = "rgba(255, 255, 255, 0.14)";
              }}
            >
              <img
                src={target.image}
                alt={target.title}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  opacity: 0.55,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "linear-gradient(180deg, rgba(6,19,15,0.2) 0%, rgba(6,19,15,0.88) 72%, rgba(6,19,15,0.96) 100%)",
                }}
              />
              <div style={{ position: "relative", zIndex: 1 }}>
                <h2
                  style={{
                    margin: "0 0 8px",
                    fontSize: 22,
                    fontWeight: 700,
                    color: "#ffffff",
                  }}
                >
                  {target.title}
                </h2>
                <p
                  style={{
                    margin: "0 0 20px",
                    fontSize: 14,
                    lineHeight: 1.5,
                    color: "#e2e8f0",
                  }}
                >
                  {target.description}
                </p>
                <span
                  style={{
                    display: "inline-block",
                    padding: "11px 16px",
                    borderRadius: 8,
                    background: "#059669",
                    color: "#ffffff",
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    border: "1px solid rgba(245, 158, 11, 0.35)",
                  }}
                >
                  {target.cta}
                </span>
              </div>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}

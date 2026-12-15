import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import type { MembershipRole } from "@viagem-segura/types";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { AppLayout } from "./layouts/AppLayout";
import { LoginPage } from "./pages/LoginPage";
import { PortalPage } from "./pages/PortalPage";
import { UsersPage } from "./pages/UsersPage";
import { DashboardPage } from "./pages/DashboardPage";
import { DeliveriesPage } from "./pages/DeliveriesPage";
import { DeliveryDetailPage } from "./pages/DeliveryDetailPage";
import { TrackingPage } from "./pages/TrackingPage";
import { CommercialNetworkPage } from "./pages/CommercialNetworkPage";
import { ModulePlaceholderPage } from "./pages/ModulePlaceholderPage";
import { ErrorState } from "./components/ui";
import { MembershipRole as Role } from "@viagem-segura/types";

export function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: MembershipRole[];
  children: React.ReactNode;
}) {
  const { session, hasRole } = useAuth();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (!hasRole(allowedRoles)) {
    return <ErrorState message="Acesso negado (403): seu papel na organização não possui permissão para esta tela." />;
  }
  return <>{children}</>;
}

const OPS_ROLES: MembershipRole[] = [Role.OWNER, Role.ADMIN, Role.DISPATCHER];
const ADMIN_ROLES: MembershipRole[] = [Role.OWNER, Role.ADMIN];

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<PortalPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route element={<AppLayout />}>
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/deliveries"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <DeliveriesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/deliveries/:id"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <DeliveryDetailPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tracking/:id"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <TrackingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/drivers"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <CommercialNetworkPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/assignments"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <ModulePlaceholderPage title="Atribuições" backendDependency="GET /assignments (visão consolidada; atribuição individual já disponível em Detalhes da Entrega)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tracking"
              element={
                <ProtectedRoute allowedRoles={OPS_ROLES}>
                  <ModulePlaceholderPage title="Rastreamento Global" backendDependency="GET /tracking/sessions (visão por entrega já disponível em Detalhes da Entrega)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/customers"
              element={
                <ProtectedRoute allowedRoles={ADMIN_ROLES}>
                  <ModulePlaceholderPage title="Gestão de Clientes" backendDependency="GET /customers (listagem de CustomerProfile)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute allowedRoles={ADMIN_ROLES}>
                  <ModulePlaceholderPage title="Relatórios" backendDependency="GET /reports/deliveries (agregações operacionais)" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute allowedRoles={ADMIN_ROLES}>
                  <ModulePlaceholderPage title="Configurações da Organização" backendDependency="GET/PATCH /organization/settings" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute allowedRoles={ADMIN_ROLES}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

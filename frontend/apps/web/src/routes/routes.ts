import { MembershipRole } from "@viagem-segura/types";

export interface AppRouteDefinition {
  path: string;
  label: string;
  allowedRoles: MembershipRole[] | "PUBLIC";
}

/**
 * Mapa arquitetural de rotas do painel web.
 * Nota: ocultar rotas na UI não substitui validação RBAC/ACL no backend.
 */
export const APP_ROUTES: AppRouteDefinition[] = [
  { path: "/login", label: "Login", allowedRoles: "PUBLIC" },
  {
    path: "/dashboard",
    label: "Dashboard",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/deliveries",
    label: "Gestão de Entregas",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/drivers",
    label: "Gestão de Motoristas",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/assignments",
    label: "Atribuições",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/tracking",
    label: "Rastreamento",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/customers",
    label: "Gestão de Clientes",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
  {
    path: "/reports",
    label: "Relatórios",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
  {
    path: "/settings",
    label: "Configurações",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
];

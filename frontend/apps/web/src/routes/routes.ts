import { MembershipRole } from "@viagem-segura/types";

export type NavSection = "VISÃO GERAL" | "OPERAÇÃO" | "GESTÃO" | "SISTEMA";

export interface AppRouteDefinition {
  path: string;
  label: string;
  section?: NavSection;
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
    section: "VISÃO GERAL",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/deliveries",
    label: "Entregas",
    section: "OPERAÇÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/tracking",
    label: "Rastreamento",
    section: "OPERAÇÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/drivers",
    label: "Entregadores",
    section: "GESTÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/assignments",
    label: "Atribuições",
    section: "GESTÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.DISPATCHER],
  },
  {
    path: "/customers",
    label: "Clientes",
    section: "GESTÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
  {
    path: "/reports",
    label: "Relatórios",
    section: "GESTÃO",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
  {
    path: "/settings",
    label: "Configurações",
    section: "SISTEMA",
    allowedRoles: [MembershipRole.OWNER, MembershipRole.ADMIN],
  },
];

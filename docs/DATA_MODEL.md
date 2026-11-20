# Modelo de Dados — Viagem Segura

## 1. Visão Geral
O banco de dados relacional principal é o **PostgreSQL 16 com extensão PostGIS**, garantindo consistência transacional ACID e indexação espacial de alta precisão.

## 2. Entidades Principais

### Organizações e Usuários (Multi-Tenancy)
- `Organization`: Empresa ou parceiro de logística titular do contrato.
- `User`: Identidade autenticada via OIDC (email, phone, nome, avatar).
- `Membership`: Associação M:N vinculando `User` a `Organization` com papel estrito (`OWNER`, `ADMIN`, `DISPATCHER`, `DRIVER`, `CUSTOMER`).
- `Role`: Papéis customizáveis por organização com array granular de permissões.

### Perfis Específicos
- `CustomerProfile`: Dados de clientes vinculados à organização.
- `DriverProfile`: Dados do entregador (CNH, placa, tipo de veículo: `MOTORCYCLE`, `SEDAN`, `H100`, `SINGLE_CAB`, status de aprovação, disponibilidade `isOnline`).

### Entregas e Rastreamento
- `Delivery`: Entregas com trackingCode único, status, coordenadas de coleta e entrega, e **código de segurança PIN de 4 dígitos** para validação na entrega.
- `DeliveryAssignment`: Histórico de despacho e atribuição de motoristas.
- `DeliveryEvent`: Log imutável de transições de status com ator, motivo, timestamps e geolocalização.
- `LocationSample`: Amostras de telemetria GPS transmitidas durante a entrega ativa (`latitude`, `longitude`, `speedMps`, `heading`, `accuracyM`, `capturedAt`, `receivedAt`).

### Infraestrutura, Comunicação e Auditoria
- `Device`: Registro de dispositivos mobile com tokens de push notification para APNs e FCM.
- `Notification`: Histórico de notificações transacionais disparadas.
- `AuditLog`: Registro imutável de ações administrativas sensíveis.
- `OutboxEvent`: Padrão Transactional Outbox para garantir publicação segura de eventos.

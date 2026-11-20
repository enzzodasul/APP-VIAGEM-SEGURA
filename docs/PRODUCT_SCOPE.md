# Escopo funcional

## Cliente
- Cadastro e login por e-mail.
- Login social Google e Apple via OIDC.
- Verificação de e-mail e recuperação de senha.
- Lista e detalhe de pedidos.
- Tela de rastreamento com mapa, posição, status e previsão.
- Notificações e histórico limitado.
- Gestão de sessões e privacidade.

## Entregador
- Cadastro/convite e validação pela empresa.
- Login e recuperação de conta.
- Perfil e status operacional.
- Lista de entregas atribuídas.
- Aceitar/iniciar conforme política da empresa.
- Permissão de localização em primeiro e segundo plano com explicação.
- Indicador claro de transmissão GPS.
- Atualização de status e conclusão.
- Reportar problema e encerrar transmissão.

## Administração
- Cadastro de organização.
- Convites e gestão de membros.
- Papéis e permissões.
- Cadastro/gestão de entregadores.
- Pedidos e entregas.
- Acompanhamento operacional.
- Auditoria, configurações e políticas de retenção.

## Máquina de estados
`CREATED -> READY -> DISPATCHED -> IN_TRANSIT -> DELIVERED`

Estados alternativos: `CANCELLED`, `DELIVERY_FAILED`.

Transições são validadas no servidor. Registrar ator, timestamp, motivo e origem de cada mudança. Impedir transições inválidas e duplicadas.

## Fora do primeiro corte
- Otimização automática de rotas em larga escala.
- Marketplace aberto de entregadores.
- Pagamentos e split.
- Previsão por machine learning.
- Navegação turn-by-turn própria.

# Bot de WhatsApp — etapas 2 e 3: celular no login e avisos automáticos

Data: 2026-12-16 · Aprovado pelo dono na conversa.

## Por que

O bot já conecta e envia (etapa 1). Agora ele precisa cobrar o registro de retirada e devolução e
avisar a Juliana de reserva nova. Sem o celular das pessoas, os lembretes não têm destino, então o
pedido do número entra junto.

## O que o dono decidiu

- Bot se apresenta: "Aqui é o Maki, o bot do MakerCar". Nome **Maki** (proposta aceita), editável.
- Emoji ligado.
- Lembrete de **retirada** 5 min depois do horário de retirada, se ainda não registrada, com o nome da
  pessoa. Lembrete de **devolução** do mesmo jeito.
- Aviso à **Juliana** quando há reserva de veículo para aprovar.
- Cada mensagem tem um campo editável no painel e um balão mostrando como vai chegar.
- Celular corporativo pedido no login (+55 fixo); publicar depois de testar aqui.

## Regras (propostas na conversa e aprovadas)

- Celular obrigatório: quem entra sem celular vê uma tela pedindo o WhatsApp, como a de troca de
  senha obrigatória. Editável no perfil.
- Painel: "WhatsApp de quem aprova" recebe o aviso de reserva nova.
- Cada lembrete sai uma vez por reserva. Só reservas cujo horário passou nas **últimas 2 horas**
  recebem lembrete: as 30 travadas antigas não recebem nada.
- Silêncio, pausa e "digitando…" valem para tudo.
- Campos do texto: `{nome}`, `{bot}`, `{veiculo}`, `{placa}`, `{retirada}`, `{devolucao}`,
  `{motivo}`, `{link}`. Link: `FRONTEND_URL` + `/frota` (usuário) ou `/admin` (Juliana).
- Texto vazio no painel = volta ao padrão.

## Fora do escopo

Lembretes de equipamento e sala; repetir lembrete; bloqueio de nova reserva (projeto separado).

## Abordagem

Uma só sensata, seguindo a etapa 1: templates guardados em `whatsapp_settings` (nulos = padrão do
código, assim o SQL da migration fica sem acento), varredura de lembretes no mesmo laço do bot a cada
60 s, aviso à Juliana disparado na criação da reserva sem nunca falhar a criação.

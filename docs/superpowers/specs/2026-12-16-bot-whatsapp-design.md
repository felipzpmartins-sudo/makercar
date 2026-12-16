# Bot de WhatsApp do MakerCar — etapa 1: conexão, painel e teste

Data: 2026-12-16

## Por que

Muita gente não registra a retirada e a devolução dos veículos. Hoje há 37 reservas travadas
(30 aprovadas sem retirada, 7 em uso sem devolução, com atraso médio de 43 e 56 dias). Quem
registra costuma registrar na hora (mediana de 2,3 h na retirada e de 12 min na devolução), ou seja,
o problema é esquecer. Hoje o único aviso automático é um e-mail ao RH quando há reserva pendente.

O dono do sistema (Imperador Supremo) quer um bot no **WhatsApp corporativo dele**, conectado por
QR code, que mande sozinho todos os avisos do sistema: para a Juliana (nova reserva etc.) e para cada
usuário. Para reduzir o risco de banimento, as mensagens saem com uma pausa entre uma e outra.

## Etapas

1. **Esta etapa:** o bot em si, o painel do Imperador Supremo para conectar por QR code e um envio
   de teste. Nada é mandado automaticamente ainda.
2. Pedir o celular corporativo de cada pessoa logo após o login (desenho próprio, depois).
3. Ligar os avisos automáticos: nova reserva para a Juliana, aprovação/recusa, lembretes de
   retirada e devolução (desenho próprio, depois).

O bloqueio de nova reserva para quem não registrou a retirada é um projeto separado.

## Objetivos desta etapa

- O Imperador Supremo conecta o WhatsApp corporativo lendo um QR code no painel administrativo.
- O painel mostra se o bot está conectado, com qual número, e quantas mensagens foram enviadas,
  estão na fila ou falharam hoje.
- O Imperador Supremo manda uma mensagem de teste para qualquer número e a vê chegar.
- A conexão sobrevive a atualizações do sistema (não pede QR de novo a cada deploy).

## Fora do escopo

- Responder ou ler mensagens recebidas. O bot só envia; o que chega é ignorado.
- Grupos, imagens, áudio.
- Avisos automáticos e campo de celular (etapas 2 e 3).

## O que não pode acontecer

- O site falhar ou ficar lento porque o WhatsApp caiu. Falha de envio nunca derruba uma requisição.
- Alguém além do Imperador Supremo ver o QR code ou mandar mensagem pelo número dele.
- Mensagens saindo em rajada.

## Abordagens consideradas

| | Como | Troca |
|---|---|---|
| **A (escolhida)** | Biblioteca Baileys dentro do backend, sessão salva no volume do Railway | Uma peça só, pouca memória; quando o WhatsApp muda o protocolo, é preciso atualizar a biblioteca |
| B | whatsapp-web.js (Chrome invisível no servidor) | Muito mais memória e deploys mais lentos, sem ganho para ~15 mensagens/dia |
| C | Baileys como serviço separado no Railway | Isola falhas do bot do site, mas são dois serviços para manter e pagar |
| — | API oficial da Meta (Cloud API) | Sem risco de banimento, mas não conecta por QR code: descartada pela escolha de usar o número corporativo |

Escolha de A: decisão minha, apresentada ao dono e não contestada; ele pediu para seguir com o bot.
As três primeiras são conexões não oficiais e têm o mesmo risco de banimento.

## Desenho

### Conexão (backend)

- Biblioteca Baileys (pacote estável no momento da implementação), rodando no mesmo processo do
  backend. Supõe uma única instância do backend no Railway (é o caso hoje). Duas instâncias com a
  mesma sessão se derrubariam.
- Sessão salva em `WHATSAPP_AUTH_DIR` (padrão `/data/whatsapp-auth`, no mesmo volume das fotos).
- Ao subir o servidor: se existe sessão salva, reconecta sozinho; se não, fica desconectado até o
  Imperador Supremo pedir para conectar.
- Estados: `disconnected`, `connecting`, `qr` (aguardando leitura), `connected`.
- Queda de conexão: tenta reconectar com espera crescente. Se o WhatsApp encerrar a sessão
  (aparelho desvinculado), apaga a sessão e volta a `disconnected`.

### Fila de envio

- Tabela `whatsapp_messages`: id, telefone de destino, texto, status (`QUEUED`, `SENT`, `FAILED`),
  tentativas, último erro, quem pediu (usuário, opcional), criada em, enviada em. Guarda o histórico
  e sobrevive a reinícios.
- Um laço único processa a fila: no máximo uma mensagem a cada **20 a 40 segundos (aleatório)**.
- **Horário de silêncio** de 22h às 7h (horário de Brasília): mensagens automáticas esperam. O envio
  de teste ignora o horário de silêncio, porque é o dono testando na hora.
- Até 3 tentativas por mensagem; depois fica `FAILED` com o erro.
- Desconectado: as mensagens ficam na fila e saem quando reconectar.

### Configurações do bot

Pedido do dono: configurar o bot pelo painel, por exemplo se ele usa emoji ou não. Ficam numa
tabela `whatsapp_settings` de uma linha só, editável na aba WhatsApp:

- **Usar emoji** (liga/desliga, padrão ligado). Desligado, todo emoji é removido do texto na hora
  do envio, então vale para qualquer mensagem, inclusive as das próximas etapas.
- **Envio pausado** (liga/desliga, padrão desligado). Pausado, nada sai; a fila espera.
- **Pausa entre mensagens**: mínimo e máximo em segundos (padrão 20 e 40; mínimo aceito 5).
- **Horário de silêncio**: início e fim em horas cheias de Brasília (padrão 22 e 7).

Os itens além do emoji são decisão minha, para o dono não precisar mexer no código para ajustar
o ritmo. Mudanças ficam registradas na auditoria.

### Número de destino

- Aceita formatos como `(11) 98765-4321` ou `+55 11 98765-4321`; guarda só dígitos com o 55.
- Antes de enviar, confirma na própria biblioteca se o número existe no WhatsApp, o que também
  resolve a diferença do nono dígito. Número inexistente vira `FAILED` com essa mensagem.

### Acesso (backend)

Rotas novas, todas exclusivas do Imperador Supremo, conferindo `isSupremeOwner()` no servidor,
como a Auditoria:

- `GET /api/whatsapp/status`: estado, QR code (imagem pronta para exibir) quando o estado é `qr`,
  número conectado, contagem de hoje (enviadas, na fila, falhas) e último erro.
- `POST /api/whatsapp/connect`: inicia a conexão e gera o QR.
- `POST /api/whatsapp/disconnect`: desvincula o aparelho e apaga a sessão.
- `POST /api/whatsapp/test` com `{ phone, message? }`: põe uma mensagem de teste na fila.
- `GET /api/whatsapp/settings` e `PUT /api/whatsapp/settings`: lê e grava as configurações.
- `GET /api/whatsapp/messages`: últimas 20 mensagens da fila, para a lista do painel.

Conectar, desconectar e enviar teste ficam registrados na auditoria.

### Painel (frontend)

Nova aba **WhatsApp** no painel administrativo, visível só para o Imperador Supremo (como a aba
Auditoria). Enquanto a aba está aberta, atualiza o estado a cada 3 segundos.

```
WhatsApp do MakerCar
● Conectado — +55 11 9xxxx-xxxx                  [Desconectar]
Hoje: 12 enviadas · 1 na fila · 0 falhas

Configurações
[x] Usar emoji nas mensagens     [ ] Pausar envios
Pausa entre mensagens: [20] a [40] segundos
Silêncio: das [22] h às [7] h                    [Salvar]

Enviar mensagem de teste
Número: [ (11) 98765-4321 ]
Mensagem: [ Teste do bot MakerCar ✅ ]          [Enviar teste]

Últimas mensagens
16/12 14:02  +55 11 9…  Enviada   Teste do bot MakerCar ✅
```

Desconectado, a aba mostra o botão **Conectar**; depois, o QR code com a instrução "Abra o WhatsApp
no celular corporativo › Aparelhos conectados › Conectar um aparelho".

## Teste

1. Local, com o Postgres nativo e um banco descartável: conectar com o celular corporativo (o dono
   lê o QR), mandar teste para o próprio número dele e para mais um, conferir a pausa entre envios,
   derrubar e subir o servidor para ver que reconecta sem QR. No fim, desconectar pelo painel para
   liberar o aparelho vinculado.
2. Produção, só com o ok do dono para publicar: conectar de novo pelo painel e repetir o teste.

## Fica a critério de quem implementar

- Versão exata da Baileys e a forma de salvar a sessão em disco.
- Valores exatos da espera crescente na reconexão.
- Layout fino da aba, seguindo os componentes que o painel já usa.

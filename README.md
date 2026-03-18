# Bot WPP Notícias 📰

Bot que busca as principais notícias do dia anterior via RSS (G1 e BBC Brasil), resume com GPT-4o e envia no WhatsApp usando **WhatsApp Cloud API** (Meta), sem QR Code.

---

## Funcionalidades

- Coleta notícias de múltiplos feeds RSS
- Filtra notícias do dia anterior (com fallback recente)
- Resume e prioriza com GPT-4o
- Envia no WhatsApp via Cloud API
- Agendamento diário configurável (padrão: 08:00)
- Modo `--now` para disparo imediato

---

## Pré-requisitos

- Node.js 18+
- Conta OpenAI com chave de API
- App no Meta for Developers com WhatsApp Cloud API habilitada
- Número de destino permitido (em ambiente de teste/sandbox)

---

## Instalação

```bash
git clone https://github.com/Lu15Gustavo/Bot_WPP_Noticias.git
cd Bot_WPP_Noticias
npm install
```

Crie o `.env` a partir do exemplo:

```bash
cp .env.example .env
```

No Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Preencha o `.env`:

| Variável | Descrição |
|---|---|
| `OPENAI_API_KEY` | Chave da OpenAI |
| `WA_CLOUD_TOKEN` | Token do WhatsApp Cloud API |
| `WA_PHONE_NUMBER_ID` | Phone Number ID do WhatsApp Cloud API |
| `WA_API_VERSION` | Versão da Graph API (padrão: `v21.0`) |
| `RECIPIENT_PHONE` | Número destino no formato `5511999999999` |
| `SEND_TIME` | Horário diário no formato `HH:MM` |
| `MAX_NEWS` | Quantidade máxima de notícias no resumo |

---

## Uso

Rodar em modo normal (agenda diária):

```bash
npm start
```

Rodar envio imediato (teste):

```bash
npm run send:now
```

---

## Rodar 24/7

Com PM2:

```bash
npm run pm2:start
npm run pm2:status
npm run pm2:logs
```

---

## Estrutura

```text
Bot_WPP_Noticias/
├── src/
│   ├── index.js
│   ├── bot.js
│   ├── newsService.js
│   ├── aiService.js
│   └── scheduler.js
├── .env.example
├── ecosystem.config.cjs
├── package.json
└── README.md
```

---

## Observações

- Não versionar `.env`
- Rotacione tokens/chaves se forem expostos
- O envio pela Cloud API depende de permissões e configuração do app Meta

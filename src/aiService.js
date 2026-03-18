/**
 * aiService.js
 * Usa o GPT-4o da OpenAI para resumir as principais notícias do dia anterior.
 */

const { OpenAI } = require('openai');

// Lazy init: garante que o .env já foi carregado pelo index.js
let openai;
function getOpenAI() {
  if (!openai) openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  return openai;
}

/**
 * Formata a data de ontem em português (ex.: "15 de março de 2026").
 */
function getYesterdayLabel() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  return yesterday.toLocaleDateString('pt-BR', {
    day:   'numeric',
    month: 'long',
    year:  'numeric',
  });
}

/**
 * Recebe uma lista de itens de notícia e retorna um texto formatado
 * com o resumo das principais notícias, pronto para envio no WhatsApp.
 *
 * @param {Array<{source: string, title: string, link: string, snippet: string, pubDate: string}>} newsItems
 * @param {number} maxNews - Número máximo de notícias no resumo.
 * @returns {Promise<string>}
 */
async function summarizeNews(newsItems, maxNews = 10) {
  if (!newsItems || newsItems.length === 0) {
    return '⚠️ Nenhuma notícia encontrada para o dia anterior.';
  }

  const dateLabel = getYesterdayLabel();

  // Monta o bloco de notícias para o prompt
  const newsBlock = newsItems
    .map(
      (item, i) =>
        `${i + 1}. [${item.source}] ${item.title}\n   Trecho: ${item.snippet.slice(0, 200)}\n   Link: ${item.link}`
    )
    .join('\n\n');

  const systemPrompt = `Você é um assistente jornalístico especializado em resumir notícias de forma clara e objetiva para WhatsApp. Sua linguagem deve ser informal mas profissional, direta e fácil de ler no celular. Use emojis com moderação para organizar o conteúdo.`;

  const userPrompt = `
Abaixo estão as principais notícias coletadas de múltiplas fontes referentes ao dia ${dateLabel}.

Selecione as ${maxNews} notícias mais relevantes e importantes (evite duplicatas sobre o mesmo assunto).
Para cada uma, escreva um resumo curto de 2 a 3 linhas em português brasileiro.

Formato esperado da resposta (use EXATAMENTE este formato):
---
📰 *Resumo das Notícias — ${dateLabel}*

1️⃣ *[Título da notícia]*
Resumo breve aqui...
🔗 Link: https://...

2️⃣ *[Título da notícia]*
...

(e assim por diante até ${maxNews})

---
Notícias disponíveis:

${newsBlock}
`.trim();

  console.log('[aiService] Enviando notícias para o GPT-4o...');

  const response = await getOpenAI().chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user',   content: userPrompt   },
    ],
    temperature: 0.5,
    max_tokens: 2000,
  });

  const summary = response.choices[0]?.message?.content?.trim();

  if (!summary) {
    throw new Error('A OpenAI retornou uma resposta vazia.');
  }

  console.log('[aiService] Resumo gerado com sucesso.');
  return summary;
}

module.exports = { summarizeNews };

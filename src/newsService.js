/**
 * newsService.js
 * Busca notícias dos feeds RSS do G1, BBC Brasil e UOL,
 * filtrando itens do dia anterior.
 */

const Parser = require('rss-parser');
const parser = new Parser();

// Feeds RSS das fontes de notícias
const RSS_FEEDS = [
  { name: 'G1',        url: 'https://g1.globo.com/rss/g1/' },
  { name: 'BBC Brasil', url: 'https://feeds.bbci.co.uk/portuguese/rss.xml' },
  { name: 'UOL',       url: 'https://rss.uol.com.br/feed/noticias.xml' },
];

/**
 * Verifica se uma data (string) pertence ao dia anterior.
 */
function isYesterday(dateStr) {
  if (!dateStr) return false;

  const itemDate = new Date(dateStr);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  return (
    itemDate.getFullYear() === yesterday.getFullYear() &&
    itemDate.getMonth()    === yesterday.getMonth()    &&
    itemDate.getDate()     === yesterday.getDate()
  );
}

/**
 * Verifica se uma data (string) está dentro das últimas N horas.
 * Usado como fallback quando não há notícias de ontem.
 */
function isWithinLastHours(dateStr, hours = 48) {
  if (!dateStr) return false;
  const itemDate = new Date(dateStr);
  const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);
  return itemDate >= cutoff;
}

/**
 * Busca e retorna notícias do dia anterior de todos os feeds.
 * Se nenhum feed retornar itens de ontem, retorna os das últimas 48h.
 * @param {number} maxPerFeed - Máximo de itens por fonte.
 * @returns {Promise<Array>}
 */
async function fetchNews(maxPerFeed = 5) {
  const yesterdayNews = [];
  const recentNews    = [];

  for (const feed of RSS_FEEDS) {
    try {
      console.log(`[newsService] Buscando feed: ${feed.name}...`);
      const result = await parser.parseURL(feed.url);

      const mapItem = (item) => ({
        source:  feed.name,
        title:   item.title   || 'Sem título',
        link:    item.link    || '',
        snippet: item.contentSnippet || item.content || item.summary || '',
        pubDate: item.pubDate || item.isoDate || '',
      });

      const fromYesterday = result.items
        .filter((item) => isYesterday(item.pubDate || item.isoDate))
        .slice(0, maxPerFeed)
        .map(mapItem);

      const fromRecent = result.items
        .filter((item) => isWithinLastHours(item.pubDate || item.isoDate, 48))
        .slice(0, maxPerFeed)
        .map(mapItem);

      yesterdayNews.push(...fromYesterday);
      recentNews.push(...fromRecent);

      console.log(
        `[newsService] ${feed.name}: ${fromYesterday.length} de ontem, ${fromRecent.length} recentes`
      );
    } catch (err) {
      console.error(`[newsService] Erro ao buscar ${feed.name}:`, err.message);
    }
  }

  // Se há notícias de ontem, usa-as; caso contrário, usa as recentes
  const news = yesterdayNews.length > 0 ? yesterdayNews : recentNews;

  console.log(`[newsService] Total de notícias encontradas: ${news.length}`);
  return news;
}

module.exports = { fetchNews };

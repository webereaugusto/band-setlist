/**
 * Extrai músicas do HTML salvo do Cifra Club (ol#js-sng_list).
 * Uso: node scripts/extract-from-cifraclub.js [arquivo.html]
 */
const fs = require('fs');
const path = require('path');

const input = process.argv[2] || path.join(__dirname, '..', 'Top músicas e artistas - Cifra Club (19_05_2026 15：49：06).html');
const html = fs.readFileSync(input, 'utf8');

const olMatch = html.match(/<ol id=js-sng_list[\s\S]*?>([\s\S]*?)<\/ol>/i);
if (!olMatch) {
  console.error('Lista js-sng_list não encontrada no HTML');
  process.exit(1);
}

const block = olMatch[1];
const songs = [];
const liParts = block.split(/<li>/i).slice(1);

for (const part of liParts) {
  const href = part.match(/<a href=(https:\/\/www\.cifraclub\.com\.br\/[^>\s]+)>/i);
  if (!href) continue;
  let url = href[1].replace(/\/$/, '') + '/';
  if (/\/letra\/?$/i.test(url)) continue;

  let title = '';
  const titleAttr = part.match(/<strong[^>]*title="([^"]*)"/i);
  if (titleAttr) title = titleAttr[1].trim();
  else {
    const titleText = part.match(/<strong[^>]*>([^<]*)<\/strong>/i);
    if (titleText) title = titleText[1].trim();
  }

  const artistMatch = part.match(/<span class=top-txt_secondary>([^<]*)<\/span>/i);
  const artist = artistMatch ? artistMatch[1].trim() : '';

  if (!title || !artist) continue;
  songs.push({
    pos: songs.length + 1,
    title,
    artist,
    url,
  });
}

if (!songs.length) {
  console.error('Nenhuma música extraída');
  process.exit(1);
}

const out = {
  id: 'default',
  name: 'Lista completa',
  description: 'Catálogo extraído do Cifra Club — Mais acessadas Rock',
  source: 'https://www.cifraclub.com.br/mais-acessadas/rock/',
  extractedAt: new Date().toISOString(),
  songs,
};

const outPath = path.join(__dirname, '..', 'data', 'default.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2), 'utf8');
console.log('Extraídas', songs.length, 'músicas →', outPath);

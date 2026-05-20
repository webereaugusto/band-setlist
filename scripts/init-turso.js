/**
 * Aplica o schema no banco configurado em TURSO_DATABASE_URL.
 * Uso: npm run init-db
 */
require('dotenv').config();
const { ensureSchema } = require('../server/db');

async function main() {
  await ensureSchema();
  console.log('Schema aplicado em:', process.env.TURSO_DATABASE_URL || 'file:data/setlist.db');
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});

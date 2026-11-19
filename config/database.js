require('dotenv').config();
const { Sequelize } = require('sequelize');

/**
 * Sanitiza a DATABASE_URL para compatibilidade com Sequelize + Neon + Vercel:
 * - Remove aspas acidentais, espaços extras e prefixos como "DATABASE_URL=" ou "psql ".
 * - Remove parâmetros ?sslmode=... e ?channel_binding=... da query string para evitar que
 *   o pg-connection-string sobrescreva `dialectOptions.ssl: { require: true, rejectUnauthorized: false }`.
 */
function limparDatabaseUrl(raw = '') {
  let url = String(raw || '').trim();
  url = url.replace(/^DATABASE_URL\s*=\s*/i, '').replace(/^psql\s+/i, '').trim();
  url = url.replace(/^['"]+|['"]+$/g, '').trim();

  if (!url) return '';

  try {
    const parsed = new URL(url);
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('ssl');
    parsed.searchParams.delete('channel_binding');
    return parsed.toString();
  } catch {
    return url;
  }
}

const rawDatabaseUrl = process.env.DATABASE_URL;
const databaseUrl = limparDatabaseUrl(rawDatabaseUrl);

if (!databaseUrl) {
  console.error(
    '[DocFlow API] ERRO CRÍTICO: DATABASE_URL não definida nas Environment Variables.'
  );
}

const sequelize = new Sequelize(
  databaseUrl || 'postgres://postgres:postgres@localhost:5432/docflow',
  {
    dialect: 'postgres',
    dialectModule: require('pg'),
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: false
      }
    },
    logging: false,
    pool: {
      max: 5,
      min: 0,
      idle: 10000,
      acquire: 30000
    }
  }
);

module.exports = sequelize;

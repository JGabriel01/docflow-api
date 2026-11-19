require('dotenv').config();
const { Sequelize } = require('sequelize');

if (!process.env.DATABASE_URL) {
  console.warn(
    '[DocFlow API] Aviso: DATABASE_URL não definida. Configure a string de conexão do Neon PostgreSQL no ambiente.'
  );
}

const databaseUrl = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/docflow';

const sequelize = new Sequelize(databaseUrl, {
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
});

module.exports = sequelize;

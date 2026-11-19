const sequelize = require('../config/database');
const Empresa = require('./Empresa');
const Cliente = require('./Cliente');
const Processo = require('./Processo');
const DocumentoChecklist = require('./DocumentoChecklist');
const LembreteEnviado = require('./LembreteEnviado');

// Empresa 1:N Cliente
Empresa.hasMany(Cliente, {
  foreignKey: 'empresaId',
  as: 'clientes',
  onDelete: 'CASCADE'
});
Cliente.belongsTo(Empresa, {
  foreignKey: 'empresaId',
  as: 'empresa'
});

// Cliente 1:N Processo
Cliente.hasMany(Processo, {
  foreignKey: 'clienteId',
  as: 'processos',
  onDelete: 'CASCADE'
});
Processo.belongsTo(Cliente, {
  foreignKey: 'clienteId',
  as: 'cliente'
});

// Processo 1:N DocumentoChecklist
Processo.hasMany(DocumentoChecklist, {
  foreignKey: 'processoId',
  as: 'documentos',
  onDelete: 'CASCADE'
});
DocumentoChecklist.belongsTo(Processo, {
  foreignKey: 'processoId',
  as: 'processo'
});

// Processo 1:N LembreteEnviado (Plano Pro)
Processo.hasMany(LembreteEnviado, {
  foreignKey: 'processoId',
  as: 'lembretes',
  onDelete: 'CASCADE'
});
LembreteEnviado.belongsTo(Processo, {
  foreignKey: 'processoId',
  as: 'processo'
});

let syncPromise = null;

/**
 * Garante a sincronização segura das tabelas no PostgreSQL (Neon) uma única vez por instância.
 */
async function syncDatabase() {
  if (!syncPromise) {
    syncPromise = sequelize.sync().catch((err) => {
      syncPromise = null;
      throw err;
    });
  }
  return syncPromise;
}

module.exports = {
  sequelize,
  Empresa,
  Cliente,
  Processo,
  DocumentoChecklist,
  LembreteEnviado,
  syncDatabase
};

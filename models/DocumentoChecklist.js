const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const DocumentoChecklist = sequelize.define(
  'DocumentoChecklist',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    processoId: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    nomeDocumento: {
      type: DataTypes.STRING(100),
      allowNull: false
    },
    status: {
      type: DataTypes.ENUM('PENDENTE', 'RECEBIDO'),
      allowNull: false,
      defaultValue: 'PENDENTE'
    },
    arquivoNome: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    arquivoTipo: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    arquivoConteudo: {
      type: DataTypes.BLOB('long'),
      allowNull: true
    },
    dataEnvio: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    tableName: 'documentos_checklist',
    timestamps: false,
    defaultScope: {
      attributes: { exclude: ['arquivoConteudo'] }
    },
    scopes: {
      comConteudo: {
        attributes: { include: ['arquivoConteudo'] }
      }
    }
  }
);

module.exports = DocumentoChecklist;

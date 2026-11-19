const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Processo = sequelize.define(
  'Processo',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    clienteId: {
      type: DataTypes.INTEGER,
      allowNull: false
    },
    nomeProcesso: {
      type: DataTypes.STRING(150),
      allowNull: false
    },
    tokenAcesso: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      allowNull: false,
      unique: true
    },
    status: {
      type: DataTypes.ENUM('EM_ANDAMENTO', 'CONCLUIDO'),
      allowNull: false,
      defaultValue: 'EM_ANDAMENTO'
    },
    dataConclusao: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    tableName: 'processos',
    timestamps: true
  }
);

module.exports = Processo;

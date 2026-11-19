const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const LembreteEnviado = sequelize.define(
  'LembreteEnviado',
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
    dataHoraEnvio: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW
    }
  },
  {
    tableName: 'lembretes_enviados',
    timestamps: false
  }
);

module.exports = LembreteEnviado;

const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Empresa = sequelize.define(
  'Empresa',
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true
    },
    razaoSocial: {
      type: DataTypes.STRING(150),
      allowNull: false
    },
    cnpj: {
      type: DataTypes.STRING(18),
      allowNull: false,
      unique: true
    },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true
    },
    senhaHash: {
      type: DataTypes.STRING(255),
      allowNull: false
    },
    telefone: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    plano: {
      type: DataTypes.ENUM('GRATIS', 'PRO'),
      allowNull: false,
      defaultValue: 'GRATIS'
    },
    ativa: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },
    resetPasswordToken: {
      type: DataTypes.STRING(255),
      allowNull: true
    },
    resetPasswordExpires: {
      type: DataTypes.DATE,
      allowNull: true
    }
  },
  {
    tableName: 'empresas',
    timestamps: true
  }
);

module.exports = Empresa;

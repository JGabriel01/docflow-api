const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { Empresa, Cliente } = require('../models');

const SALT_ROUNDS = 10;
const LIMITE_PROCESSOS_GRATIS = 3;
const LIMITE_DOCUMENTOS_GRATIS = 3;
const PRECO_PLANO_PRO = 'R$ 59,90';

/**
 * Obtém o segredo JWT do ambiente.
 */
function obterJwtSecret() {
  return process.env.JWT_SECRET || 'docflow_jwt_secret_dev_change_in_production';
}

/**
 * Gera um token JWT contendo a identidade da empresa/usuário autenticado.
 * @param {Object} empresa
 * @returns {string}
 */
function gerarTokenJwt(empresa) {
  const payload = {
    id: empresa.id,
    email: empresa.email,
    name: empresa.razaoSocial,
    razaoSocial: empresa.razaoSocial,
    plano: empresa.plano,
    role: 'EMPRESA'
  };

  return jwt.sign(payload, obterJwtSecret(), {
    expiresIn: process.env.JWT_EXPIRES_IN || '24h'
  });
}

/**
 * Serializa apenas os campos públicos da empresa/usuário (nunca expõe senhaHash).
 * Inclui `name`, `nome`, `razaoSocial` e `role` para compatibilidade com o Frontend PWA.
 * @param {Object} empresa
 */
function serializarEmpresa(empresa) {
  if (!empresa) return null;
  const plain = typeof empresa.toJSON === 'function' ? empresa.toJSON() : empresa;
  const base = {
    id: plain.id,
    name: plain.razaoSocial,
    nome: plain.razaoSocial,
    razaoSocial: plain.razaoSocial,
    cnpj: plain.cnpj,
    email: plain.email,
    telefone: plain.telefone,
    plano: plain.plano,
    role: 'EMPRESA',
    ativa: plain.ativa,
    createdAt: plain.createdAt,
    updatedAt: plain.updatedAt
  };
  if (plain.clientes) {
    base.clientes = plain.clientes;
  }
  return base;
}

/**
 * Normaliza o CNPJ mantendo o formato com pontuação 00.000.000/0000-00.
 * @param {string} cnpj
 */
function formatarCnpj(cnpj = '') {
  const digits = String(cnpj).replace(/\D/g, '');
  if (digits.length === 14) {
    return digits.replace(
      /^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,
      '$1.$2.$3/$4-$5'
    );
  }
  return String(cnpj).trim();
}

/**
 * Cadastra uma nova empresa verificando duplicidade de CNPJ (RN-01 / CB-01) e e-mail.
 * @param {Object} dados
 */
async function cadastrarEmpresa({ razaoSocial, cnpj, email, senha, telefone }) {
  const cnpjFormatado = formatarCnpj(cnpj);
  const cnpjBruto = String(cnpj).trim();
  const emailNormalizado = String(email).trim().toLowerCase();

  // Verifica RN-01 / CB-01: CNPJ único
  const cnpjExistente = await Empresa.findOne({
    where: {
      [Op.or]: [{ cnpj: cnpjFormatado }, { cnpj: cnpjBruto }]
    }
  });

  if (cnpjExistente) {
    const erro = new Error('Já existe uma empresa cadastrada com este CNPJ.');
    erro.status = 400;
    erro.code = 'CNPJ_DUPLICADO';
    erro.field = 'cnpj';
    throw erro;
  }

  // Verifica unicidade do e-mail
  const emailExistente = await Empresa.findOne({
    where: { email: emailNormalizado }
  });

  if (emailExistente) {
    const erro = new Error('Já existe uma empresa cadastrada com este e-mail.');
    erro.status = 400;
    erro.code = 'EMAIL_DUPLICADO';
    erro.field = 'email';
    throw erro;
  }

  const senhaHash = await bcrypt.hash(String(senha), SALT_ROUNDS);

  const novaEmpresa = await Empresa.create({
    razaoSocial: String(razaoSocial).trim(),
    cnpj: cnpjFormatado,
    email: emailNormalizado,
    senhaHash,
    telefone: telefone ? String(telefone).trim() : null,
    plano: 'GRATIS',
    ativa: true
  });

  return serializarEmpresa(novaEmpresa);
}

/**
 * Autentica uma empresa por e-mail e senha (CB-09).
 * @param {string} email
 * @param {string} senha
 */
async function autenticarEmpresa(email, senha) {
  if (!email || !senha) {
    return null;
  }

  const emailNormalizado = String(email).trim().toLowerCase();
  const empresa = await Empresa.findOne({
    where: { email: emailNormalizado }
  });

  if (!empresa || !empresa.ativa) {
    return null;
  }

  const senhaValida = await bcrypt.compare(String(senha), empresa.senhaHash);
  if (!senhaValida) {
    return null;
  }

  return serializarEmpresa(empresa);
}

/**
 * Busca os dados públicos de uma empresa pelo ID (opcionalmente com clientes incluídos).
 * @param {number} empresaId
 * @param {boolean} [incluirClientes=false]
 */
async function buscarEmpresaPorId(empresaId, incluirClientes = false) {
  const options = {
    attributes: [
      'id',
      'razaoSocial',
      'cnpj',
      'email',
      'telefone',
      'plano',
      'ativa',
      'createdAt',
      'updatedAt'
    ]
  };

  if (incluirClientes) {
    options.include = [
      {
        model: Cliente,
        as: 'clientes'
      }
    ];
  }

  const empresa = await Empresa.findByPk(Number(empresaId), options);
  return serializarEmpresa(empresa);
}

/**
 * Atualiza os dados cadastrais da empresa autenticada.
 */
async function atualizarDadosEmpresa(empresaId, { razaoSocial, email, telefone, plano }) {
  const id = Number(empresaId);
  const empresa = await Empresa.findByPk(id);
  if (!empresa) {
    const err = new Error('Empresa não encontrada.');
    err.status = 404;
    err.code = 'NAO_ENCONTRADA';
    throw err;
  }

  const atualizacoes = {};

  if (razaoSocial !== undefined) {
    const nomeLimpo = String(razaoSocial).trim();
    if (!nomeLimpo) {
      const err = new Error('A Razão Social não pode ficar vazia.');
      err.status = 400;
      err.code = 'RAZAO_SOCIAL_OBRIGATORIA';
      throw err;
    }
    atualizacoes.razaoSocial = nomeLimpo;
  }

  if (email !== undefined) {
    const emailNormalizado = String(email).trim().toLowerCase();
    const outroComEmail = await Empresa.findOne({
      where: {
        email: emailNormalizado,
        id: { [Op.ne]: id }
      },
      attributes: ['id']
    });

    if (outroComEmail) {
      const err = new Error('Já existe outra empresa cadastrada com este e-mail.');
      err.status = 400;
      err.code = 'EMAIL_DUPLICADO';
      throw err;
    }
    atualizacoes.email = emailNormalizado;
  }

  if (telefone !== undefined) {
    atualizacoes.telefone = telefone ? String(telefone).trim() : null;
  }

  if (plano !== undefined) {
    const planoNorm = String(plano).trim().toUpperCase();
    if (planoNorm !== 'GRATIS' && planoNorm !== 'PRO') {
      const err = new Error('Plano inválido. Use GRATIS ou PRO.');
      err.status = 400;
      err.code = 'PLANO_INVALIDO';
      throw err;
    }
    atualizacoes.plano = planoNorm;
  }

  await empresa.update(atualizacoes);
  return serializarEmpresa(empresa);
}

/**
 * Altera a senha da empresa autenticada após validar a senha atual.
 */
async function alterarSenhaEmpresa(empresaId, { senhaAtual, novaSenha }) {
  const id = Number(empresaId);
  const empresa = await Empresa.findByPk(id);

  if (!empresa) {
    const err = new Error('Empresa não encontrada.');
    err.status = 404;
    err.code = 'NAO_ENCONTRADA';
    throw err;
  }

  const senhaOk = await bcrypt.compare(String(senhaAtual || ''), empresa.senhaHash);
  if (!senhaOk) {
    const err = new Error('A senha atual informada está incorreta.');
    err.status = 400;
    err.code = 'SENHA_INVALIDA';
    throw err;
  }

  const novoHash = await bcrypt.hash(String(novaSenha), SALT_ROUNDS);
  await empresa.update({ senhaHash: novoHash });
  return true;
}

/**
 * Exclui permanentemente a conta da empresa após confirmar a senha.
 */
async function excluirContaEmpresa(empresaId, senhaConfirmacao) {
  const id = Number(empresaId);
  const empresa = await Empresa.findByPk(id);

  if (!empresa) {
    const err = new Error('Empresa não encontrada.');
    err.status = 404;
    err.code = 'NAO_ENCONTRADA';
    throw err;
  }

  const senhaOk = await bcrypt.compare(
    String(senhaConfirmacao || ''),
    empresa.senhaHash
  );
  if (!senhaOk) {
    const err = new Error('Senha incorreta. A exclusão da conta foi cancelada.');
    err.status = 400;
    err.code = 'SENHA_INVALIDA';
    throw err;
  }

  await empresa.destroy();
  return true;
}

/**
 * Gera token de redefinição persistido no PostgreSQL (compatível com ambiente serverless)
 * e envia e-mail se SMTP estiver configurado.
 * @param {string} email
 * @param {string} baseUrl
 */
async function solicitarRedefinicaoSenha(email, baseUrl) {
  const emailNormalizado = String(email || '').trim().toLowerCase();
  const empresa = await Empresa.findOne({
    where: { email: emailNormalizado }
  });

  if (!empresa || !empresa.ativa) {
    return { encontrada: false };
  }

  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await empresa.update({
    resetPasswordToken: token,
    resetPasswordExpires: expiresAt
  });

  const urlBaseLimpa = String(
    baseUrl || process.env.FRONTEND_URL || process.env.BASE_URL || 'http://localhost:5173'
  ).replace(/\/+$/, '');
  const linkReset = `${urlBaseLimpa}/redefinir-senha/${token}`;
  let emailEnviado = false;

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const nodemailer = require('nodemailer');
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: String(process.env.SMTP_SECURE || 'false') === 'true',
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS
        }
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || `"DocFlow" <${process.env.SMTP_USER}>`,
        to: empresa.email,
        subject: 'Redefinição de senha — DocFlow',
        html: `
          <p>Olá, <strong>${empresa.razaoSocial}</strong>.</p>
          <p>Recebemos uma solicitação para redefinir a senha da sua conta no DocFlow.</p>
          <p><a href="${linkReset}">Clique aqui para cadastrar uma nova senha</a> (válido por 15 minutos).</p>
          <p>Se você não solicitou essa alteração, ignore este e-mail.</p>
        `
      });
      emailEnviado = true;
    } catch (mailErr) {
      console.error('[DocFlow API] Falha ao enviar e-mail SMTP:', mailErr.message);
    }
  } else {
    console.info(`[DocFlow API] Link de redefinição para ${empresa.email}: ${linkReset}`);
  }

  return {
    encontrada: true,
    email: empresa.email,
    token: emailEnviado ? undefined : token,
    emailEnviado
  };
}

/**
 * Valida se o token de redefinição existe no banco e não expirou.
 */
async function validarTokenRedefinicao(token) {
  if (!token) return null;

  const empresa = await Empresa.findOne({
    where: {
      resetPasswordToken: String(token),
      resetPasswordExpires: { [Op.gt]: new Date() }
    },
    attributes: ['id', 'email', 'razaoSocial', 'resetPasswordExpires']
  });

  if (!empresa) return null;

  return {
    empresaId: empresa.id,
    email: empresa.email,
    expiresAt: empresa.resetPasswordExpires
  };
}

/**
 * Redefine a senha da empresa usando um token válido e invalida o token após o uso.
 */
async function redefinirSenhaComToken(token, novaSenha) {
  const empresa = await Empresa.findOne({
    where: {
      resetPasswordToken: String(token || ''),
      resetPasswordExpires: { [Op.gt]: new Date() }
    }
  });

  if (!empresa) {
    const err = new Error('Link de redefinição inválido ou expirado.');
    err.status = 400;
    err.code = 'TOKEN_INVALIDO';
    throw err;
  }

  const novoHash = await bcrypt.hash(String(novaSenha), SALT_ROUNDS);
  await empresa.update({
    senhaHash: novoHash,
    resetPasswordToken: null,
    resetPasswordExpires: null
  });

  return true;
}

/**
 * Atualiza o plano da empresa autenticada (GRATIS <-> PRO).
 * @param {number} empresaId
 * @param {'GRATIS'|'PRO'} novoPlano
 */
async function atualizarPlanoEmpresa(empresaId, novoPlano) {
  const planoNormalizado = String(novoPlano || '').trim().toUpperCase();
  if (planoNormalizado !== 'PRO' && planoNormalizado !== 'GRATIS') {
    const err = new Error('Plano selecionado é inválido.');
    err.status = 400;
    err.code = 'PLANO_INVALIDO';
    throw err;
  }

  const empresa = await Empresa.findByPk(Number(empresaId));
  if (!empresa) {
    const err = new Error('Empresa não encontrada.');
    err.status = 404;
    err.code = 'NAO_ENCONTRADA';
    throw err;
  }

  await empresa.update({ plano: planoNormalizado });
  return serializarEmpresa(empresa);
}

module.exports = {
  LIMITE_PROCESSOS_GRATIS,
  LIMITE_DOCUMENTOS_GRATIS,
  PRECO_PLANO_PRO,
  obterJwtSecret,
  gerarTokenJwt,
  serializarEmpresa,
  formatarCnpj,
  cadastrarEmpresa,
  autenticarEmpresa,
  buscarEmpresaPorId,
  atualizarDadosEmpresa,
  alterarSenhaEmpresa,
  excluirContaEmpresa,
  atualizarPlanoEmpresa,
  solicitarRedefinicaoSenha,
  validarTokenRedefinicao,
  redefinirSenhaComToken
};

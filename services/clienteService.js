const { Op } = require('sequelize');
const { Cliente, Processo, DocumentoChecklist } = require('../models');

/**
 * Formata o CPF no padrão 000.000.000-00 se possuir 11 dígitos.
 * @param {string} cpf
 */
function formatarCpf(cpf = '') {
  const digits = String(cpf).replace(/\D/g, '');
  if (digits.length === 11) {
    return digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
  }
  return String(cpf).trim();
}

/**
 * Lista todos os clientes pertencentes à empresa autenticada, com busca opcional por nome ou CPF.
 * @param {number} empresaId
 * @param {string} [busca]
 */
async function listarClientes(empresaId, busca = '') {
  const termo = String(busca || '').trim();
  const termoDigitos = termo.replace(/\D/g, '');

  const where = {
    empresaId: Number(empresaId)
  };

  if (termo) {
    const condicoes = [
      { nome: { [Op.iLike]: `%${termo}%` } },
      { cpf: { [Op.iLike]: `%${termo}%` } }
    ];
    if (termoDigitos) {
      condicoes.push({ cpf: { [Op.iLike]: `%${formatarCpf(termoDigitos)}%` } });
    }
    where[Op.or] = condicoes;
  }

  return Cliente.findAll({
    where,
    include: [
      {
        model: Processo,
        as: 'processos',
        separate: true,
        order: [['createdAt', 'DESC']]
      }
    ],
    order: [['nome', 'ASC']]
  });
}

/**
 * Busca um cliente pelo ID garantindo isolamento multi-tenant (CB-12).
 * @param {number} empresaId
 * @param {number} clienteId
 * @param {boolean} [incluirProcessos=false]
 */
async function buscarClientePorId(empresaId, clienteId, incluirProcessos = false) {
  const id = Number(clienteId);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }

  const options = {
    where: {
      id,
      empresaId: Number(empresaId)
    }
  };

  if (incluirProcessos) {
    options.include = [
      {
        model: Processo,
        as: 'processos',
        include: [
          {
            model: DocumentoChecklist,
            as: 'documentos'
          }
        ]
      }
    ];
  }

  return Cliente.findOne(options);
}

/**
 * Cadastra um novo cliente para a empresa autenticada (RN-02 / CB-02).
 * @param {number} empresaId
 * @param {Object} dados
 */
async function cadastrarCliente(empresaId, { nome, cpf, email, telefone }) {
  const cpfLimpo = cpf ? String(cpf).trim() : '';
  const cpfFormatado = cpfLimpo ? formatarCpf(cpfLimpo) : null;

  if (cpfFormatado) {
    const existente = await Cliente.findOne({
      where: {
        empresaId: Number(empresaId),
        [Op.or]: [{ cpf: cpfFormatado }, { cpf: cpfLimpo }]
      }
    });

    if (existente) {
      const erro = new Error('Já existe um cliente cadastrado com este CPF.');
      erro.status = 400;
      erro.code = 'CPF_DUPLICADO';
      erro.field = 'cpf';
      throw erro;
    }
  }

  return Cliente.create({
    empresaId: Number(empresaId),
    nome: String(nome).trim(),
    cpf: cpfFormatado,
    email: email ? String(email).trim().toLowerCase() : null,
    telefone: telefone ? String(telefone).trim() : null
  });
}

/**
 * Atualiza um cliente existente garantindo isolamento multi-tenant (CB-12).
 * @param {number} empresaId
 * @param {number} clienteId
 * @param {Object} dados
 */
async function atualizarCliente(empresaId, clienteId, { nome, cpf, email, telefone }) {
  const cliente = await buscarClientePorId(empresaId, clienteId);
  if (!cliente) {
    return null;
  }

  const atualizacoes = {};

  if (nome !== undefined) {
    const nomeLimpo = String(nome).trim();
    if (!nomeLimpo) {
      const erro = new Error('O nome do cliente não pode ficar vazio.');
      erro.status = 400;
      erro.code = 'NOME_OBRIGATORIO';
      throw erro;
    }
    atualizacoes.nome = nomeLimpo;
  }

  if (cpf !== undefined) {
    const cpfLimpo = cpf ? String(cpf).trim() : '';
    const cpfFormatado = cpfLimpo ? formatarCpf(cpfLimpo) : null;

    if (cpfFormatado) {
      const duplicado = await Cliente.findOne({
        where: {
          empresaId: Number(empresaId),
          id: { [Op.ne]: cliente.id },
          [Op.or]: [{ cpf: cpfFormatado }, { cpf: cpfLimpo }]
        }
      });

      if (duplicado) {
        const erro = new Error('Já existe outro cliente cadastrado com este CPF.');
        erro.status = 400;
        erro.code = 'CPF_DUPLICADO';
        erro.field = 'cpf';
        throw erro;
      }
    }
    atualizacoes.cpf = cpfFormatado;
  }

  if (email !== undefined) {
    atualizacoes.email = email ? String(email).trim().toLowerCase() : null;
  }

  if (telefone !== undefined) {
    atualizacoes.telefone = telefone ? String(telefone).trim() : null;
  }

  await cliente.update(atualizacoes);
  return buscarClientePorId(empresaId, cliente.id, true);
}

/**
 * Exclui um cliente pertencente à empresa autenticada.
 * @param {number} empresaId
 * @param {number} clienteId
 */
async function excluirCliente(empresaId, clienteId) {
  const cliente = await buscarClientePorId(empresaId, clienteId);
  if (!cliente) {
    return false;
  }

  await cliente.destroy();
  return true;
}

/**
 * Obtém um cliente existente na empresa (por CPF ou nome exato) ou cria um novo registro.
 * Evita vincular clientes diferentes por telefone/e-mail repetido e não exige CPF.
 * @param {number} empresaId
 * @param {Object} dados
 */
async function obterOuCriarCliente(
  empresaId,
  { nome, email, telefone, cpf }
) {
  const nomeLimpo = String(nome || '').trim();
  const emailLimpo = email ? String(email).trim().toLowerCase() : null;
  const telLimpo = telefone ? String(telefone).trim() : null;
  const cpfFormatado = cpf ? formatarCpf(cpf) : null;

  const condicoes = [];
  if (cpfFormatado) condicoes.push({ cpf: cpfFormatado });
  if (nomeLimpo) condicoes.push({ nome: nomeLimpo });

  let cliente = null;
  if (condicoes.length > 0) {
    cliente = await Cliente.findOne({
      where: {
        empresaId: Number(empresaId),
        [Op.or]: condicoes
      }
    });
  }

  if (cliente) {
    const atualizacoes = {};
    if (emailLimpo && emailLimpo !== cliente.email) atualizacoes.email = emailLimpo;
    if (telLimpo && telLimpo !== cliente.telefone) atualizacoes.telefone = telLimpo;
    if (nomeLimpo && nomeLimpo !== cliente.nome) atualizacoes.nome = nomeLimpo;

    if (Object.keys(atualizacoes).length > 0) {
      await cliente.update(atualizacoes);
    }
    return cliente;
  }

  return Cliente.create({
    empresaId: Number(empresaId),
    nome: nomeLimpo || 'Cliente Titular',
    cpf: cpfFormatado,
    email: emailLimpo,
    telefone: telLimpo
  });
}

module.exports = {
  formatarCpf,
  listarClientes,
  cadastrarCliente,
  buscarClientePorId,
  atualizarCliente,
  excluirCliente,
  obterOuCriarCliente,
  obterOuCriarClientePorCpf: obterOuCriarCliente
};

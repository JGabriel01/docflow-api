const { validationResult } = require('express-validator');
const clienteService = require('../services/clienteService');

/**
 * GET /clientes
 * Lista os clientes da empresa autenticada (com processos incluídos).
 */
async function listarClientes(req, res, next) {
  try {
    const empresaId = req.empresa.id;
    const { busca = '' } = req.query;
    const clientes = await clienteService.listarClientes(empresaId, busca);

    return res.status(200).json({
      sucesso: true,
      message: 'Clientes listados com sucesso.',
      clientes
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /clientes/:id
 * Obtém um cliente específico da empresa autenticada com seus processos e documentos.
 */
async function buscarCliente(req, res, next) {
  try {
    const cliente = await clienteService.buscarClientePorId(
      req.empresa.id,
      req.params.id,
      true
    );

    if (!cliente) {
      const msg = 'Cliente não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Cliente encontrado.',
      cliente
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /clientes
 * Cadastra um novo cliente para a empresa autenticada.
 */
async function cadastrarCliente(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const erros = {};
      validacao.array().forEach((err) => {
        if (!erros[err.path]) erros[err.path] = err.msg;
      });
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg,
        erros
      });
    }

    const { nome, cpf, email, telefone } = req.body;
    const cliente = await clienteService.cadastrarCliente(req.empresa.id, {
      nome,
      cpf,
      email,
      telefone
    });
    const msg = 'Cliente cadastrado com sucesso.';

    return res.status(201).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      cliente
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /clientes/:id
 * Atualiza os dados de um cliente da empresa autenticada.
 */
async function atualizarCliente(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const { nome, cpf, email, telefone } = req.body;
    const cliente = await clienteService.atualizarCliente(
      req.empresa.id,
      req.params.id,
      { nome, cpf, email, telefone }
    );

    if (!cliente) {
      const msg = 'Cliente não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Cliente atualizado com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      cliente
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /clientes/:id
 * Exclui um cliente da empresa autenticada.
 */
async function excluirCliente(req, res, next) {
  try {
    const excluido = await clienteService.excluirCliente(
      req.empresa.id,
      req.params.id
    );

    if (!excluido) {
      const msg = 'Cliente não encontrado ou não pertence à sua empresa.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = 'Cliente excluído com sucesso.';
    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listarClientes,
  buscarCliente,
  cadastrarCliente,
  atualizarCliente,
  excluirCliente
};

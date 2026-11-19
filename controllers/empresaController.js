const { validationResult } = require('express-validator');
const empresaService = require('../services/empresaService');
const processoService = require('../services/processoService');

/**
 * GET /empresas
 * Lista os dados da empresa autenticada (isolamento multi-tenant) com clientes incluídos.
 */
async function listarEmpresas(req, res, next) {
  try {
    const [empresa, usoPlano] = await Promise.all([
      empresaService.buscarEmpresaPorId(req.empresa.id, true),
      processoService.obterUsoPlanoEmpresa(req.empresa.id)
    ]);

    return res.status(200).json({
      sucesso: true,
      message: 'Empresa carregada com sucesso.',
      empresas: empresa ? [empresa] : [],
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /empresas/:id
 * Busca a empresa por ID (restrito à própria empresa autenticada) com clientes incluídos.
 */
async function obterEmpresa(req, res, next) {
  try {
    const idSolicitado = Number(req.params.id);
    if (idSolicitado !== req.empresa.id) {
      const msg = 'Acesso negado: você só pode consultar os dados da sua própria empresa.';
      return res.status(403).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const [empresa, usoPlano] = await Promise.all([
      empresaService.buscarEmpresaPorId(idSolicitado, true),
      processoService.obterUsoPlanoEmpresa(idSolicitado)
    ]);

    if (!empresa) {
      const msg = 'Empresa não encontrada.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Empresa encontrada.',
      empresa,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /empresas
 * Cria uma nova empresa (equivalente ao cadastro de conta) e retorna token + user/empresa.
 */
async function criarEmpresa(req, res, next) {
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

    const { razaoSocial, cnpj, email, senha, telefone } = req.body;
    const empresa = await empresaService.cadastrarEmpresa({
      razaoSocial,
      cnpj,
      email,
      senha,
      telefone
    });
    const token = empresaService.gerarTokenJwt(empresa);
    const msg = 'Empresa cadastrada com sucesso.';

    return res.status(201).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      token,
      user: empresa,
      empresa
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /empresas/:id
 * Atualiza os dados da empresa autenticada.
 */
async function atualizarEmpresa(req, res, next) {
  try {
    const idSolicitado = Number(req.params.id);
    if (idSolicitado !== req.empresa.id) {
      const msg = 'Acesso negado: você só pode editar os dados da sua própria empresa.';
      return res.status(403).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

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

    const { razaoSocial, email, telefone, plano } = req.body;
    const empresa = await empresaService.atualizarDadosEmpresa(idSolicitado, {
      razaoSocial,
      email,
      telefone,
      plano
    });
    const msg = 'Empresa atualizada com sucesso.';

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      user: empresa,
      empresa
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /empresas/:id
 * Exclui a conta da empresa autenticada após confirmação de senha.
 */
async function excluirEmpresa(req, res, next) {
  try {
    const idSolicitado = Number(req.params.id);
    if (idSolicitado !== req.empresa.id) {
      const msg = 'Acesso negado: você só pode excluir a sua própria empresa.';
      return res.status(403).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const senhaConfirmacao =
      req.body?.senhaConfirmacao || req.body?.senha || req.body?.password || '';
    if (!senhaConfirmacao) {
      const msg = 'Informe a senha de confirmação (senhaConfirmacao) para excluir a empresa.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    await empresaService.excluirContaEmpresa(idSolicitado, senhaConfirmacao);
    const msg = 'Empresa excluída permanentemente.';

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
  listarEmpresas,
  obterEmpresa,
  criarEmpresa,
  atualizarEmpresa,
  excluirEmpresa
};

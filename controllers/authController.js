const { validationResult } = require('express-validator');
const empresaService = require('../services/empresaService');
const processoService = require('../services/processoService');

/**
 * Helper para formatar erros de validação do express-validator.
 */
function extrairErrosValidacao(validacao) {
  const erros = {};
  validacao.array().forEach((err) => {
    if (!erros[err.path]) {
      erros[err.path] = err.msg;
    }
  });
  return erros;
}

/**
 * POST /auth/register
 * Cadastra uma nova empresa e retorna o token JWT + objeto user/empresa (sem senha).
 */
async function register(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg,
        erros: extrairErrosValidacao(validacao)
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
    if (err.code === 'CNPJ_DUPLICADO' || err.code === 'EMAIL_DUPLICADO') {
      return res.status(400).json({
        sucesso: false,
        error: err.message,
        message: err.message,
        erro: err.message,
        codigo: err.code,
        campo: err.field
      });
    }
    return next(err);
  }
}

/**
 * POST /auth/login
 * Autentica a empresa por e-mail e senha e retorna o token JWT + user/empresa (sem senha).
 */
async function login(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg,
        erros: extrairErrosValidacao(validacao)
      });
    }

    const { email, senha } = req.body;
    const empresa = await empresaService.autenticarEmpresa(email, senha);

    if (!empresa) {
      const msg = 'E-mail ou senha inválidos.';
      return res.status(401).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const token = empresaService.gerarTokenJwt(empresa);
    const usoPlano = await processoService.obterUsoPlanoEmpresa(empresa.id);
    const msg = `Bem-vindo(a), ${empresa.razaoSocial}!`;

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      token,
      user: empresa,
      empresa,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /auth/me
 * Valida o token atual e retorna os dados do usuário/empresa logado e o consumo do plano.
 */
async function me(req, res, next) {
  try {
    const [empresa, usoPlano] = await Promise.all([
      empresaService.buscarEmpresaPorId(req.empresa.id),
      processoService.obterUsoPlanoEmpresa(req.empresa.id)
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
      message: 'Sessão válida.',
      user: empresa,
      empresa,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /auth/me
 * Atualiza os dados cadastrais da empresa autenticada.
 */
async function atualizarDadosEmpresa(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg,
        erros: extrairErrosValidacao(validacao)
      });
    }

    const { razaoSocial, email, telefone } = req.body;
    const empresa = await empresaService.atualizarDadosEmpresa(req.empresa.id, {
      razaoSocial,
      email,
      telefone
    });
    const msg = 'Dados da empresa atualizados com sucesso.';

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
 * PUT /auth/password
 * Altera a senha da empresa autenticada após validar a senha atual.
 */
async function alterarSenhaEmpresa(req, res, next) {
  try {
    const validacao = validationResult(req);
    if (!validacao.isEmpty()) {
      const msg = validacao.array()[0].msg;
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg,
        erros: extrairErrosValidacao(validacao)
      });
    }

    const { senhaAtual, novaSenha, confirmarSenha } = req.body;
    if (confirmarSenha !== undefined && novaSenha !== confirmarSenha) {
      const msg = 'A confirmação da nova senha não confere.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    await empresaService.alterarSenhaEmpresa(req.empresa.id, {
      senhaAtual,
      novaSenha
    });
    const msg = 'Senha alterada com sucesso.';

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /auth/me
 * Exclui permanentemente a conta da empresa após confirmar a senha.
 */
async function excluirContaEmpresa(req, res, next) {
  try {
    const senhaConfirmacao =
      req.body?.senhaConfirmacao || req.body?.senha || req.body?.password || '';

    if (!senhaConfirmacao) {
      const msg = 'Informe a senha para confirmar a exclusão da conta.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    await empresaService.excluirContaEmpresa(req.empresa.id, senhaConfirmacao);
    const msg = 'Conta da empresa excluída permanentemente.';

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /auth/forgot-password
 * Solicita token de redefinição de senha (persistido no PostgreSQL).
 */
async function solicitarRedefinicaoSenha(req, res, next) {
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

    const { email } = req.body;
    const baseUrl =
      process.env.FRONTEND_URL ||
      process.env.BASE_URL ||
      `${req.protocol}://${req.get('host')}`;

    const resultado = await empresaService.solicitarRedefinicaoSenha(email, baseUrl);

    if (!resultado.encontrada) {
      const msg = 'Nenhuma empresa ativa foi encontrada com este e-mail.';
      return res.status(404).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    const msg = resultado.emailEnviado
      ? `Enviamos um link de redefinição de senha para ${resultado.email}.`
      : 'Token de redefinição gerado com sucesso.';

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      emailEnviado: resultado.emailEnviado,
      ...(resultado.token ? { resetToken: resultado.token } : {})
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /auth/reset-password/:token
 * Valida se o token de redefinição de senha está ativo.
 */
async function validarTokenRedefinicao(req, res, next) {
  try {
    const { token } = req.params;
    const registro = await empresaService.validarTokenRedefinicao(token);

    if (!registro) {
      const msg = 'Link de redefinição inválido ou expirado.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    return res.status(200).json({
      sucesso: true,
      message: 'Token de redefinição válido.',
      email: registro.email,
      expiresAt: registro.expiresAt
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /auth/reset-password/:token
 * Conclui a redefinição de senha com o token válido.
 */
async function redefinirSenha(req, res, next) {
  try {
    const { token } = req.params;
    const novaSenha = req.body?.novaSenha || req.body?.password || '';
    const confirmarSenha = req.body?.confirmarSenha;

    if (String(novaSenha).length < 6) {
      const msg = 'A nova senha deve ter no mínimo 6 caracteres.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    if (confirmarSenha !== undefined && novaSenha !== confirmarSenha) {
      const msg = 'A confirmação da nova senha não confere.';
      return res.status(400).json({
        sucesso: false,
        error: msg,
        message: msg,
        erro: msg
      });
    }

    await empresaService.redefinirSenhaComToken(token, novaSenha);
    const msg = 'Senha redefinida com sucesso! Faça login com sua nova senha.';

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /auth/planos
 * Retorna os detalhes dos planos e uso atual da empresa autenticada.
 */
async function exibirPlanos(req, res, next) {
  try {
    const usoPlano = await processoService.obterUsoPlanoEmpresa(req.empresa.id);

    return res.status(200).json({
      sucesso: true,
      message: 'Planos carregados com sucesso.',
      user: req.empresa,
      empresa: req.empresa,
      usoPlano,
      planos: {
        GRATIS: {
          nome: 'Plano Gratuito',
          preco: 'R$ 0,00',
          limiteProcessos: empresaService.LIMITE_PROCESSOS_GRATIS,
          limiteDocumentosPorProcesso: empresaService.LIMITE_DOCUMENTOS_GRATIS
        },
        PRO: {
          nome: 'Plano Pro Completo',
          preco: empresaService.PRECO_PLANO_PRO,
          limiteProcessos: null,
          limiteDocumentosPorProcesso: null
        }
      }
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /auth/planos/assinar
 * Ativa o Plano Pro para a empresa autenticada.
 */
async function assinarPlanoPro(req, res, next) {
  try {
    const metodoPagamento =
      String(req.body?.metodoPagamento || 'PIX').toUpperCase() === 'CARTAO'
        ? 'CARTAO'
        : 'PIX';

    const empresa = await empresaService.atualizarPlanoEmpresa(
      req.empresa.id,
      'PRO'
    );
    const usoPlano = await processoService.obterUsoPlanoEmpresa(req.empresa.id);
    const msg = `Plano Pro Completo (${empresaService.PRECO_PLANO_PRO}/mês) ativado via ${metodoPagamento === 'CARTAO' ? 'Cartão de Crédito' : 'PIX'}!`;

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      user: empresa,
      empresa,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /auth/planos/cancelar
 * Retorna a conta da empresa autenticada para o Plano Gratuito.
 */
async function cancelarPlanoPro(req, res, next) {
  try {
    const empresa = await empresaService.atualizarPlanoEmpresa(
      req.empresa.id,
      'GRATIS'
    );
    const usoPlano = await processoService.obterUsoPlanoEmpresa(req.empresa.id);
    const msg = `Conta retornou para o Plano Gratuito (limite de ${empresaService.LIMITE_PROCESSOS_GRATIS} processos e ${empresaService.LIMITE_DOCUMENTOS_GRATIS} documentos por checklist).`;

    return res.status(200).json({
      sucesso: true,
      message: msg,
      mensagem: msg,
      user: empresa,
      empresa,
      usoPlano
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  register,
  login,
  me,
  atualizarDadosEmpresa,
  alterarSenhaEmpresa,
  excluirContaEmpresa,
  solicitarRedefinicaoSenha,
  validarTokenRedefinicao,
  redefinirSenha,
  exibirPlanos,
  assinarPlanoPro,
  cancelarPlanoPro
};

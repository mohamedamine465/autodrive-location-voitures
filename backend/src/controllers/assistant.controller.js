const prisma = require('../lib/prisma');
const { ApiError } = require('../utils/apiError');
const { normalizeRole, isToolAllowedForRole } = require('../assistant/toolRegistry');
const { interpretPrompt } = require('../assistant/geminiEngine');
const {
  executeToolPrompt,
  confirmToolExecution,
} = require('../assistant/toolExecutor');

const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PROMPT_LENGTH = 1000;

function parseCommandId(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      'Identifiant de commande invalide.',
      [{ field: 'commandId', message: 'commandId doit être un entier positif.' }]
    );
  }
  return id;
}

async function handlePrompt(req, res) {
  const startedAt = Date.now();
  const rawPrompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';

  if (!rawPrompt) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Veuillez saisir une commande.', [
      { field: 'prompt', message: 'Le champ prompt est requis.' },
    ]);
  }

  if (rawPrompt.length > MAX_PROMPT_LENGTH) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `La commande ne doit pas dépasser ${MAX_PROMPT_LENGTH} caractères.`,
      [{ field: 'prompt', message: `Maximum ${MAX_PROMPT_LENGTH} caractères.` }]
    );
  }

  const user = req.user || null;
  const role = normalizeRole(user);

  const interpretation = await interpretPrompt({
    prompt: rawPrompt,
    userOrRole: user,
  });

  // Cas 1 : Intention refusée par RBAC
  if (interpretation.status === 'FORBIDDEN_INTENT') {
    const latencyMs = Date.now() - startedAt;
    const log = await prisma.commandLog.create({
      data: {
        userId: user?.id || null,
        userRole: role,
        promptText: rawPrompt,
        engine: interpretation.engine,
        intent: interpretation.toolName,
        toolName: interpretation.toolName,
        resultSummary: interpretation.message,
        status: 'REJECTED',
        errorCode: 'FORBIDDEN_INTENT',
        latencyMs,
      },
    });

    return res.status(200).json({
      commandId: log.id,
      status: 'REJECTED',
      engine: interpretation.engine,
      fallbackReason: interpretation.fallbackReason || null,
      toolName: interpretation.toolName,
      resultType: 'ERROR',
      summary: interpretation.message,
      errorCode: 'FORBIDDEN_INTENT',
      latencyMs,
    });
  }

  // Cas 2 : Demande non reconnue
  if (interpretation.status !== 'MATCHED' || !interpretation.toolName) {
    const latencyMs = Date.now() - startedAt;
    const log = await prisma.commandLog.create({
      data: {
        userId: user?.id || null,
        userRole: role,
        promptText: rawPrompt,
        engine: interpretation.engine,
        resultSummary: interpretation.message,
        status: 'NEEDS_CLARIFICATION',
        latencyMs,
      },
    });

    return res.status(200).json({
      commandId: log.id,
      status: 'NEEDS_CLARIFICATION',
      engine: interpretation.engine,
      fallbackReason: interpretation.fallbackReason || null,
      toolName: null,
      resultType: 'MESSAGE',
      summary: interpretation.message,
      latencyMs,
    });
  }

  // Double garde-fou RBAC côté serveur avant exécution
  if (!isToolAllowedForRole(interpretation.toolName, role)) {
    const latencyMs = Date.now() - startedAt;
    const message = 'Accès refusé : votre rôle ne permet pas d’exécuter cette action.';
    const log = await prisma.commandLog.create({
      data: {
        userId: user?.id || null,
        userRole: role,
        promptText: rawPrompt,
        engine: interpretation.engine,
        intent: interpretation.toolName,
        toolName: interpretation.toolName,
        resultSummary: message,
        status: 'REJECTED',
        errorCode: 'FORBIDDEN',
        latencyMs,
      },
    });

    return res.status(200).json({
      commandId: log.id,
      status: 'REJECTED',
      engine: interpretation.engine,
      toolName: interpretation.toolName,
      resultType: 'ERROR',
      summary: message,
      errorCode: 'FORBIDDEN',
      latencyMs,
    });
  }

  // Exécution READ ou Preview WRITE
  let outcome;
  try {
    outcome = await executeToolPrompt({
      toolName: interpretation.toolName,
      args: interpretation.args || {},
      rawPrompt,
      user,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    const isApiErr = err instanceof ApiError;
    const errorCode = isApiErr ? err.code : 'EXECUTION_ERROR';
    const summary = isApiErr
      ? err.message
      : 'Une erreur technique est survenue lors du traitement de la commande.';

    const log = await prisma.commandLog.create({
      data: {
        userId: user?.id || null,
        userRole: role,
        promptText: rawPrompt,
        engine: interpretation.engine,
        intent: interpretation.toolName,
        toolName: interpretation.toolName,
        extractedArgs: interpretation.args || {},
        resultSummary: summary,
        status: isApiErr ? 'REJECTED' : 'FAILED',
        errorCode,
        latencyMs,
      },
    });

    return res.status(200).json({
      commandId: log.id,
      status: log.status,
      engine: interpretation.engine,
      fallbackReason: interpretation.fallbackReason || null,
      toolName: interpretation.toolName,
      resultType: 'ERROR',
      summary,
      errorCode,
      details: isApiErr ? err.details : [],
      latencyMs,
    });
  }

  const latencyMs = Date.now() - startedAt;
  const expiresAt =
    outcome.status === 'PENDING_CONFIRMATION'
      ? new Date(Date.now() + CONFIRMATION_TTL_MS)
      : null;

  const log = await prisma.commandLog.create({
    data: {
      userId: user?.id || null,
      userRole: role,
      promptText: rawPrompt,
      engine: interpretation.engine,
      intent: interpretation.toolName,
      toolName: interpretation.toolName,
      extractedArgs: interpretation.args || {},
      pendingPayload: outcome.pendingPayload || null,
      resultSummary: outcome.summary || null,
      status: outcome.status,
      errorCode: outcome.errorCode || null,
      latencyMs,
      expiresAt,
    },
  });

  return res.status(200).json({
    commandId: log.id,
    status: outcome.status,
    engine: interpretation.engine,
    fallbackReason: interpretation.fallbackReason || null,
    toolName: interpretation.toolName,
    resultType: outcome.resultType,
    summary: outcome.summary,
    data: outcome.data || null,
    preview: outcome.preview || null,
    clarification: outcome.clarification || null,
    errorCode: outcome.errorCode || null,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    latencyMs,
  });
}

async function handleConfirm(req, res) {
  const commandId = parseCommandId(req.body?.commandId);
  const user = req.user;

  const log = await prisma.commandLog.findUnique({
    where: { id: commandId },
  });

  if (!log) {
    throw new ApiError(404, 'COMMAND_NOT_FOUND', 'Commande introuvable.');
  }

  if (log.userId !== user.id) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Vous ne pouvez confirmer que vos propres commandes.'
    );
  }

  if (log.status !== 'PENDING_CONFIRMATION') {
    throw new ApiError(
      409,
      'COMMAND_ALREADY_PROCESSED',
      `Cette commande n’est plus en attente de confirmation (statut actuel : ${log.status}).`
    );
  }

  if (log.expiresAt && log.expiresAt.getTime() < Date.now()) {
    await prisma.commandLog.update({
      where: { id: log.id },
      data: {
        status: 'FAILED',
        errorCode: 'CONFIRMATION_EXPIRED',
        pendingPayload: null,
      },
    });
    throw new ApiError(
      410,
      'CONFIRMATION_EXPIRED',
      'La confirmation a expiré (délai de 10 minutes dépassé). Veuillez relancer la commande.'
    );
  }

  // Re-vérification RBAC stricte au moment de la confirmation
  if (!log.toolName || !isToolAllowedForRole(log.toolName, user)) {
    await prisma.commandLog.update({
      where: { id: log.id },
      data: {
        status: 'REJECTED',
        errorCode: 'FORBIDDEN',
        pendingPayload: null,
      },
    });
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Accès refusé : votre rôle ne permet pas de confirmer cette action.'
    );
  }

  try {
    const outcome = await confirmToolExecution({
      pendingPayload: log.pendingPayload,
      user,
    });

    await prisma.commandLog.update({
      where: { id: log.id },
      data: {
        status: 'EXECUTED',
        resultSummary: outcome.summary,
        confirmedAt: new Date(),
        pendingPayload: null,
        errorCode: null,
      },
    });

    return res.status(200).json({
      commandId: log.id,
      status: 'EXECUTED',
      toolName: log.toolName,
      resultType: outcome.resultType,
      summary: outcome.summary,
      data: outcome.data || null,
    });
  } catch (err) {
    const isApiErr = err instanceof ApiError;
    await prisma.commandLog.update({
      where: { id: log.id },
      data: {
        status: isApiErr ? 'REJECTED' : 'FAILED',
        errorCode: isApiErr ? err.code : 'EXECUTION_ERROR',
        resultSummary: err.message || 'Échec lors de la confirmation.',
        pendingPayload: null,
      },
    });
    throw err;
  }
}

async function handleCancel(req, res) {
  const commandId = parseCommandId(req.body?.commandId);
  const user = req.user;

  const log = await prisma.commandLog.findUnique({
    where: { id: commandId },
  });

  if (!log) {
    throw new ApiError(404, 'COMMAND_NOT_FOUND', 'Commande introuvable.');
  }

  if (log.userId !== user.id) {
    throw new ApiError(
      403,
      'FORBIDDEN',
      'Vous ne pouvez annuler que vos propres commandes.'
    );
  }

  if (log.status !== 'PENDING_CONFIRMATION') {
    throw new ApiError(
      409,
      'COMMAND_ALREADY_PROCESSED',
      `Cette commande ne peut plus être annulée (statut actuel : ${log.status}).`
    );
  }

  await prisma.commandLog.update({
    where: { id: log.id },
    data: {
      status: 'CANCELLED',
      resultSummary: 'Action annulée par l’utilisateur.',
      pendingPayload: null,
    },
  });

  return res.status(200).json({
    commandId: log.id,
    status: 'CANCELLED',
    summary: 'Action annulée.',
  });
}

async function handleHistory(req, res) {
  const limitRaw = Number(req.query.limit || 20);
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : 20;

  const logs = await prisma.commandLog.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: 'desc' },
    take: limit,
    select: {
      id: true,
      promptText: true,
      engine: true,
      toolName: true,
      resultSummary: true,
      status: true,
      errorCode: true,
      latencyMs: true,
      confirmedAt: true,
      createdAt: true,
    },
  });

  return res.status(200).json({ history: logs });
}

module.exports = {
  CONFIRMATION_TTL_MS,
  handlePrompt,
  handleConfirm,
  handleCancel,
  handleHistory,
};

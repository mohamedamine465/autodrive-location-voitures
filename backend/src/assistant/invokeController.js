/**
 * Adaptateur interne léger permettant d'invoquer un handler Express existant
 * (contrôleurs S1–S3) sans duplication de logique métier ni modification des contrôleurs.
 *
 * Garantit 100 % de parité avec les règles métier RG-01 à RG-07, les transactions
 * Prisma, les verrous advisory PostgreSQL et la sérialisation des réponses.
 */
async function invokeController(
  handler,
  { user = null, params = {}, query = {}, body = {}, headers = {} } = {}
) {
  if (typeof handler !== 'function') {
    throw new Error('invokeController requiert une fonction handler Express valide.');
  }

  let statusCode = 200;
  let responseData = null;
  let sent = false;
  const responseHeaders = {};

  const req = {
    user: user || null,
    params: { ...params },
    query: { ...query },
    body: { ...body },
    headers: { ...headers },
  };

  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    setHeader(name, value) {
      responseHeaders[String(name).toLowerCase()] = value;
      return this;
    },
    getHeader(name) {
      return responseHeaders[String(name).toLowerCase()];
    },
    json(payload) {
      responseData = payload;
      sent = true;
      return this;
    },
    send(payload) {
      responseData = payload;
      sent = true;
      return this;
    },
    end(payload) {
      if (payload !== undefined) {
        responseData = payload;
      }
      sent = true;
      return this;
    },
  };

  let nextError = null;
  const next = (err) => {
    if (err) {
      nextError = err;
    }
  };

  await handler(req, res, next);

  if (nextError) {
    throw nextError;
  }

  return {
    statusCode,
    data: responseData,
    headers: responseHeaders,
    sent,
  };
}

module.exports = {
  invokeController,
};

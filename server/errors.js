class HttpError extends Error {
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

function notFound(req, res) {
  res.status(404).json({ error: { message: 'Not found' } });
}

// Express recognises error handlers by their 4-argument signature.
function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    const error = { message: err.message };
    if (err.fields) error.fields = err.fields;
    return res.status(err.status).json({ error });
  }
  // body-parser errors carry a client status (400 bad JSON, 413 too large, 415 charset)
  if (err.status >= 400 && err.status < 500 && err.expose) {
    const message = err.type === 'entity.parse.failed' ? 'Malformed JSON body' : err.message;
    return res.status(err.status).json({ error: { message } });
  }
  // Log only what is needed to debug; never request bodies or headers (they hold tokens).
  console.error(`[error] ${req.method} ${req.path}:`, process.env.NODE_ENV === 'production' ? `${err.code || ''} ${err.message}` : err);
  res.status(500).json({ error: { message: 'Internal server error' } });
}

module.exports = { HttpError, notFound, errorHandler };

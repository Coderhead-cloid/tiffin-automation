function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.path}`);
  res.status(404);
  next(error);
}

function errorHandler(err, _req, res, _next) {
  const isDev = process.env.NODE_ENV === 'development';
  let statusCode = res.statusCode && res.statusCode !== 200 ? res.statusCode : 500;
  let message = err.message || 'Internal Server Error';

  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((e) => e.message)
      .join(', ');
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = 'Invalid identifier format.';
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {}).join(', ');
    message = `Duplicate value for: ${fields || 'unique field'}`;
  } else if (statusCode >= 500 && !isDev) {
    console.error('[ServerError]', err.message);
    message = 'Internal Server Error';
  }

  res.status(statusCode).json({
    message,
    ...(isDev && { stack: err.stack }),
  });
}

module.exports = { notFound, errorHandler };

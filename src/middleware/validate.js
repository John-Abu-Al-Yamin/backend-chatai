import { ZodError } from "zod";

const formatZodIssues = (issues) => {
  const first = issues?.[0];
  if (!first) return "Invalid request data.";
  const path = Array.isArray(first.path) && first.path.length ? `${first.path.join(".")}: ` : "";
  return `${path}${first.message}`;
};

export const validate = (schemas = {}) => (req, _res, next) => {
  try {
    if (schemas.body) {
      req.body = schemas.body.parse(req.body ?? {});
    }
    if (schemas.params) {
      req.params = schemas.params.parse(req.params ?? {});
    }
    if (schemas.query) {
      const parsedQuery = schemas.query.parse(req.query ?? {});
      Object.defineProperty(req, "query", {
        value: parsedQuery,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }
    next();
  } catch (error) {
    if (error instanceof ZodError) {
      const err = new Error(formatZodIssues(error.issues));
      err.statusCode = 400;
      return next(err);
    }
    next(error);
  }
};

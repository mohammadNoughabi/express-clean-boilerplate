# Express Clean Boilerplate

A production-minded Express 5 + TypeScript starter built on Clean Architecture. It is meant to be cloned as the foundation for new backend projects, from small REST APIs to larger applications.

It ships with:

- Strict TypeScript, ES Modules, Node 20+
- Clean Architecture layers with dependency injection through one composition root
- Provider-based database layer: MongoDB, PostgreSQL, and Redis, each optional
- Cookie-based JWT auth with access and refresh tokens, refresh rotation, reuse detection, and logout
- CSRF protection (double-submit cookie), Helmet, CORS allowlist, rate limiting, body size limits, and NoSQL operator-injection guards
- Zod validation, a centralized error handler, and a single consistent error response shape
- Pino structured logging with request IDs and secret redaction
- Reusable pagination, slug, and duration utilities
- Local file uploads behind a storage interface (Multer, MIME and extension checks, generated keys)
- Liveness, readiness, and full health endpoints
- Graceful shutdown on SIGINT, SIGTERM, and fatal process errors
- OpenAPI 3 docs with Swagger UI
- Vitest unit and integration tests (Supertest), which need no external databases
- Multi-stage Dockerfile (non-root) and a docker-compose stack with MongoDB, PostgreSQL, and Redis

## Quick start

```bash
cp .env.example .env          # then set both JWT secrets (32+ characters each)
npm install
npm run dev                   # http://localhost:3000  ·  docs at /api-docs
```

Without any database configured, development uses an in-memory user store. This is convenient for experiments and is never allowed in production (startup fails).

## Scripts

| Script                                  | Purpose                          |
| --------------------------------------- | -------------------------------- |
| `dev`                                   | Run with hot reload (tsx)        |
| `build`                                 | Compile to `dist/`               |
| `start`                                 | Run the compiled server          |
| `test` / `test:watch` / `test:coverage` | Vitest                           |
| `typecheck`                             | `tsc --noEmit`                   |
| `lint` / `format`                       | ESLint (type-aware) and Prettier |

## Architecture

```
src/
├── config/              Zod-validated env (env.ts) → typed AppConfig (config.ts). Only place reading process.env.
├── domain/              Entities, value objects, repository ports, domain errors. No framework imports.
├── application/         Use cases, DTOs, ports (PasswordHasher, TokenService, FileStorage, sessions),
│                        services (SessionManager, unique slug). Depends on domain only.
├── infrastructure/      Adapters: database providers + DatabaseManager, repositories, JWT, bcrypt,
│                        local file storage, logging, process lifecycle. Implements the inner ports.
├── presentation/        HTTP: routes, controllers, middleware, validators, cookies, OpenAPI.
├── shared/              Cross-cutting utilities and constants (pagination, duration, crypto, slug).
├── container.ts         Composition root: chooses concrete adapters and wires use cases.
├── app.ts               Builds the Express app (no listening; testable).
└── server.ts            Startup: config → databases → container → app → listen → lifecycle.
tests/
├── unit/                Pure logic, middleware, use cases with in-memory adapters.
├── integration/         Full HTTP stack via Supertest (auth flow, RBAC, uploads, health).
└── helpers/             Test app factory and env.
```

Dependency rule: `presentation → application → domain`, and `infrastructure` implements ports owned by `application` or `domain`. Controllers never contain business logic, and use cases never import Express or a database driver.

### Request pipeline

Request ID and logging → Swagger (dev only) → Helmet → CORS allowlist → rate limit → JSON body parser (size-limited) → operator-key guard → cookie parser → CSRF → routes (validate → authenticate → authorize → controller → use case) → 404 → error handler.

## Authentication

| Cookie          | Scope       | Lifetime                      | Contents                                            |
| --------------- | ----------- | ----------------------------- | --------------------------------------------------- |
| `access_token`  | `/`         | `JWT_ACCESS_EXPIRES_IN` (15m) | Signed JWT with `sub`, `role`, `typ: access`        |
| `refresh_token` | `/api/auth` | `JWT_REFRESH_EXPIRES_IN` (7d) | Signed JWT with `sub`, `sid`, `jti`, `typ: refresh` |
| `csrf_token`    | `/`         | Session                       | Readable by JavaScript, echoed in `X-CSRF-Token`    |

Flow:

1. `GET /api/auth/csrf` sets the CSRF cookie and returns its value.
2. `POST /api/auth/register` or `/login` (with `X-CSRF-Token`) creates or opens a session. Login sets the cookies.
3. Clients call `/api/users/me`, etc. The access cookie is verified on each request.
4. `POST /api/auth/refresh` rotates the refresh token. The server stores only a SHA-256 hash of the current refresh token.
5. Presenting a rotated-out refresh token is treated as theft: the whole session is revoked (`REFRESH_TOKEN_REUSED`).
6. `POST /api/auth/logout` revokes the session and clears cookies.

Passwords are hashed with bcrypt (12 rounds). Login runs a comparison even for unknown emails, so timing does not reveal account existence. Public registration always creates `role: "user"`; admins are created by trusted code paths only.

Tokens are never stored in localStorage and are never returned in response bodies.

### CSRF design

Every non-safe method (POST, PUT, PATCH, DELETE) must send an `X-CSRF-Token` header that equals the `csrf_token` cookie. Browsers attach cookies to cross-site requests, but a foreign site cannot read the cookie to copy its value into a header, so the check blocks cross-site forgery. CORS is a separate control and is not a CSRF defense.

Limitation: double-submit tokens do not protect against an attacker who controls a sibling subdomain that can set cookies on your domain. Set `COOKIE_DOMAIN` deliberately and keep untrusted subdomains off your cookie domain.

## Configuration

All variables are validated at startup. Missing or invalid values stop the process with a message that names each problem.

| Variable                                           | Default           | Notes                                                  |
| -------------------------------------------------- | ----------------- | ------------------------------------------------------ |
| `NODE_ENV`                                         | `development`     | `development`, `test`, or `production`                 |
| `PORT`                                             | `3000`            |                                                        |
| `LOG_LEVEL`                                        | `info`            | Pino levels; `silent` in tests                         |
| `SHUTDOWN_TIMEOUT_MS`                              | `10000`           | Time allowed for in-flight requests                    |
| `TRUST_PROXY`                                      | `0`               | Number of proxy hops for correct client IPs            |
| `API_DOCS_ENABLED`                                 | `true`            | Serves `/api-docs`; set `false` in production          |
| `CORS_ORIGINS`                                     | _(none)_          | Comma-separated allowlist of exact origins             |
| `CORS_CREDENTIALS`                                 | `true`            |                                                        |
| `RATE_LIMIT_WINDOW_MS` / `RATE_LIMIT_MAX`          | `900000` / `100`  | Per client, per instance                               |
| `BODY_LIMIT`                                       | `100kb`           | JSON body size                                         |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET`         | _(required)_      | 32+ characters, must differ                            |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | `15m` / `7d`      |                                                        |
| `COOKIE_SECURE`                                    | `false`           | Must be `true` in production                           |
| `COOKIE_SAME_SITE`                                 | `lax`             | `strict`, `lax`, or `none`                             |
| `COOKIE_DOMAIN`                                    | _(host-only)_     | Set only when needed                                   |
| `MONGO_URI` / `MONGO_REQUIRED`                     | _(off)_ / `false` | Provider enabled when URI is set                       |
| `POSTGRES_URL` / `POSTGRES_REQUIRED`               | _(off)_ / `false` |                                                        |
| `REDIS_URL` / `REDIS_REQUIRED`                     | _(off)_ / `false` | Used for refresh sessions when present                 |
| `UPLOAD_DIR`                                       | `uploads`         |                                                        |
| `UPLOAD_MAX_FILE_SIZE`                             | `5242880`         | Bytes                                                  |
| `UPLOAD_ALLOWED_MIME_TYPES`                        | _(all supported)_ | Subset of `image/png`, `image/jpeg`, `application/pdf` |

Production refuses to start without a user database (`POSTGRES_URL` or `MONGO_URI`).

## Databases

Each provider implements `DatabaseProvider` (`connect`, `disconnect`, `healthCheck`). `DatabaseManager` connects every registered provider, aborts startup when a **required** provider fails, logs and skips **optional** ones, reports health, and disconnects everything on shutdown.

Shipped providers:

- `MongoProvider` (Mongoose)
- `PostgresProvider` (pg pool, idempotent migrations applied on connect)
- `RedisProvider` (ioredis)

Repositories for users exist for PostgreSQL and MongoDB. Refresh sessions use Redis when available, otherwise in memory (single instance only). The container picks the first connected user store in this order: PostgreSQL, MongoDB, in-memory.

### Adding a database provider

1. Create `src/infrastructure/database/providers/<name>-provider.ts` implementing `DatabaseProvider`.
2. Register it in `src/infrastructure/database/create-providers.ts` behind a config flag.
3. Add its variables to `src/config/env.ts` and `src/config/config.ts`.
4. Optionally add a repository or session store and select it in `src/container.ts`.

Nothing else changes: the manager, health endpoints, and shutdown pick up the new provider automatically.

## Adding a feature module

Use the Users module as a template:

1. **Domain:** entity in `src/domain/entities/`, repository port in `src/domain/interfaces/`, errors in `src/domain/errors/`.
2. **Application:** use cases in `src/application/use-cases/`, DTOs in `src/application/dtos/`. Use cases receive ports through their constructor.
3. **Infrastructure:** repository adapter(s) in `src/infrastructure/repositories/`, and wire them in `src/container.ts`.
4. **Presentation:** Zod schemas in `src/presentation/http/validators/`, a controller factory in `controllers/`, a router in `routes/`, and mount it in `routes/index.ts`.
5. **Docs:** add paths and schemas in `src/presentation/docs/openapi.ts`.
6. **Tests:** use-case tests with the in-memory adapter, and an endpoint test in `tests/integration/` using `createTestApp()`.

## Validation, errors, and responses

Routes validate with `validate({ body, params, query })`. Parsed values are available to controllers through `validatedInput(res.locals, 'body')`, so controllers never touch raw input.

Every error uses the same shape:

```json
{
  "success": false,
  "message": "Something went wrong",
  "code": "INTERNAL_SERVER_ERROR",
  "errors": null
}
```

Validation failures include `errors: [{ "field": "email", "message": "…" }]`. Throw `AppError` subclasses from `src/domain/errors/app-error.ts` for expected failures. Unexpected errors are logged with full detail on the server and returned to clients without internals.

Successful responses are `{ "success": true, "data": … }`. Paginated lists add `pagination` with `page`, `limit`, `total`, `totalPages`, `hasNextPage`, and `hasPreviousPage`.

## Health

| Endpoint            | Returns                              | Use             |
| ------------------- | ------------------------------------ | --------------- |
| `GET /health/live`  | 200 when the process runs            | Liveness probe  |
| `GET /health/ready` | 503 when a required database is down | Readiness probe |
| `GET /health`       | Application info and database status | Dashboards      |

## File uploads

`POST /api/uploads` (authenticated, CSRF-protected, multipart field `files`, up to 5 files) and `DELETE /api/uploads/:key`.

Files are accepted only when both the MIME type and the extension match an allowed type. Stored names are generated UUIDs, and the client's file name is kept only as sanitized metadata. Delete keys are validated against the same pattern, which blocks path traversal.

Storage is behind `FileStorage`. Add an S3-compatible adapter by implementing `save` and `delete`, then selecting it in `container.ts`.

## Security summary

- Helmet security headers; `x-powered-by` disabled
- CORS allowlist; unlisted origins get 403
- CSRF on all state-changing methods (see design above)
- Refresh token rotation with hashed storage and reuse detection
- Body size limit; strict JSON; unknown fields rejected by schemas
- `$`-prefixed and dotted keys rejected anywhere in input (NoSQL injection guard)
- HTML sanitization is available as `sanitizeHtml` / `safeHtmlSchema`. Use it only on fields that legitimately accept markup; plain strings are never sanitized blindly.
- Logs redact passwords, tokens, cookies, and authorization headers
- Passwords must be 8–72 characters with a letter and a digit (bcrypt's limit is 72 bytes)

Known limits to address before a high-traffic launch: the rate limiter and in-memory sessions are per instance (use Redis for sessions and a shared store for rate limiting), and there is no email verification or password reset yet. These are good first additions for a new project.

## Docker

```bash
cp .env.example .env          # set secrets and database credentials
docker compose up --build
```

The image runs as the non-root `node` user, uses a multi-stage build with production dependencies only, and has a health check. Compose starts MongoDB, PostgreSQL, and Redis with health checks, persistent volumes, and credentials taken from `.env`. Production mode requires `COOKIE_SECURE=true`, so serve the app over HTTPS (for example behind a reverse proxy with `TRUST_PROXY=1`).

## Testing

```bash
npm test                  # unit + integration
npm run test:coverage     # with coverage report
```

Tests run against the in-memory adapters and never need a database or network access.

## Using this as a template

1. Clone or copy the repository and remove `.git`.
2. Rename `name` in `package.json` and the `service` field in `src/infrastructure/logging/logger.ts`, and update `JWT_ISSUER` in `src/shared/constants/index.ts`.
3. Replace the Users example with your own domain modules (see "Adding a feature module").
4. Set real secrets and database URLs in `.env`; never commit `.env`.

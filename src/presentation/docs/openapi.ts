/**
 * OpenAPI 3.0 document. Reusable schemas live under components so new modules can reference them.
 * Add a path entry here when you add a route.
 */
const errorResponse = {
  description: 'Error',
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } },
} as const;

const userSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', example: '6f1c0b0e-2d3a-4a5b-9c8d-7e6f5a4b3c2d' },
    email: { type: 'string', format: 'email', example: 'ada@example.com' },
    name: { type: 'string', example: 'Ada Lovelace' },
    role: { type: 'string', enum: ['admin', 'user'] },
    createdAt: { type: 'string', format: 'date-time' },
  },
  required: ['id', 'email', 'name', 'role', 'createdAt'],
} as const;

const csrfHeader = [{ CsrfToken: [] }] as const;
const cookieAuth = [{ cookieAuth: [] }] as const;

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Express Clean Boilerplate API',
    version: '1.0.0',
    description:
      'Cookie-based authentication. Mutating requests require the X-CSRF-Token header, which must match the csrf_token cookie. Call GET /api/auth/csrf first.',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Auth' }, { name: 'Users' }, { name: 'Uploads' }, { name: 'Health' }],
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'access_token' },
      CsrfToken: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' },
    },
    schemas: {
      User: userSchema,
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string', example: 'Something went wrong' },
          code: { type: 'string', example: 'INTERNAL_SERVER_ERROR' },
          errors: {
            nullable: true,
            type: 'array',
            items: {
              type: 'object',
              properties: { field: { type: 'string' }, message: { type: 'string' } },
            },
          },
        },
        required: ['success', 'message', 'code', 'errors'],
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          total: { type: 'integer', example: 100 },
          totalPages: { type: 'integer', example: 10 },
          hasNextPage: { type: 'boolean' },
          hasPreviousPage: { type: 'boolean' },
        },
      },
    },
  },
  paths: {
    '/api/auth/csrf': {
      get: {
        tags: ['Auth'],
        summary: 'Get a CSRF token and set the csrf_token cookie',
        responses: {
          200: {
            description: 'CSRF token',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: { type: 'object', properties: { csrfToken: { type: 'string' } } },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user (role is always "user")',
        security: csrfHeader,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email' },
                  name: { type: 'string', maxLength: 100 },
                  password: {
                    type: 'string',
                    minLength: 8,
                    maxLength: 72,
                    description: 'Must contain a letter and a digit',
                  },
                },
                required: ['email', 'name', 'password'],
              },
            },
          },
        },
        responses: {
          201: {
            description: 'User created',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: { user: { $ref: '#/components/schemas/User' } },
                    },
                  },
                },
              },
            },
          },
          400: errorResponse,
          403: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in and set httpOnly access and refresh cookies',
        security: csrfHeader,
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  email: { type: 'string', format: 'email' },
                  password: { type: 'string' },
                },
                required: ['email', 'password'],
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Logged in',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: { user: { $ref: '#/components/schemas/User' } },
                    },
                  },
                },
              },
            },
          },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Rotate the refresh token and issue new cookies',
        description: 'Reusing an old refresh token revokes the whole session.',
        security: csrfHeader,
        responses: {
          200: { description: 'Session rotated' },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Revoke the session and clear cookies',
        security: csrfHeader,
        responses: { 200: { description: 'Logged out' }, 403: errorResponse },
      },
    },
    '/api/users/me': {
      get: {
        tags: ['Users'],
        summary: 'Get the authenticated user',
        security: cookieAuth,
        responses: {
          200: {
            description: 'Current user',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: { user: { $ref: '#/components/schemas/User' } },
                    },
                  },
                },
              },
            },
          },
          401: errorResponse,
        },
      },
    },
    '/api/users': {
      get: {
        tags: ['Users'],
        summary: 'List users (admin only, paginated)',
        security: cookieAuth,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          {
            name: 'limit',
            in: 'query',
            schema: { type: 'integer', minimum: 1, maximum: 100, default: 10 },
          },
        ],
        responses: {
          200: {
            description: 'Paginated users',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: { type: 'array', items: { $ref: '#/components/schemas/User' } },
                    pagination: { $ref: '#/components/schemas/Pagination' },
                  },
                },
              },
            },
          },
          401: errorResponse,
          403: errorResponse,
        },
      },
    },
    '/api/users/{id}': {
      get: {
        tags: ['Users'],
        summary: 'Get a user (self or admin)',
        security: cookieAuth,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: {
            description: 'User',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean' },
                    data: {
                      type: 'object',
                      properties: { user: { $ref: '#/components/schemas/User' } },
                    },
                  },
                },
              },
            },
          },
          401: errorResponse,
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/api/uploads': {
      post: {
        tags: ['Uploads'],
        summary: 'Upload one to five files (png, jpeg, pdf)',
        security: [...cookieAuth, ...csrfHeader],
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                properties: {
                  files: { type: 'array', items: { type: 'string', format: 'binary' } },
                },
                required: ['files'],
              },
            },
          },
        },
        responses: {
          201: { description: 'Files stored' },
          400: errorResponse,
          413: errorResponse,
        },
      },
    },
    '/api/uploads/{key}': {
      delete: {
        tags: ['Uploads'],
        summary: 'Delete an uploaded file by its generated key',
        security: [...cookieAuth, ...csrfHeader],
        parameters: [{ name: 'key', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: { description: 'Deleted' }, 404: errorResponse },
      },
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Full health report',
        responses: { 200: { description: 'Healthy' }, 503: { description: 'Degraded' } },
      },
    },
    '/health/live': {
      get: {
        tags: ['Health'],
        summary: 'Liveness probe',
        responses: { 200: { description: 'Alive' } },
      },
    },
    '/health/ready': {
      get: {
        tags: ['Health'],
        summary: 'Readiness probe',
        responses: { 200: { description: 'Ready' }, 503: { description: 'Not ready' } },
      },
    },
  },
} as const;

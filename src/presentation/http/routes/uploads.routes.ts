import { Router } from 'express';
import multer from 'multer';
import type { createUploadsController } from '@presentation/http/controllers/uploads.controller.js';
import type { AppConfig } from '@config/config.js';
import type { TokenService } from '@application/interfaces/token-service.js';
import { UPLOAD_EXTENSIONS } from '@shared/constants/index.js';
import { BadRequestError } from '@domain/errors/app-error.js';
import { authenticate } from '@presentation/http/middlewares/authenticate.js';
import { asyncHandler } from '@presentation/http/middlewares/async-handler.js';
import { validate } from '@presentation/http/middlewares/validate.js';
import { fileKeyParamsSchema } from '@presentation/http/validators/upload.validators.js';

type UploadsController = ReturnType<typeof createUploadsController>;

const MAX_FILES_PER_REQUEST = 5;

/**
 * Accepts a file only when its MIME type is allowed AND its extension matches that type.
 * The client's file name is never used as a storage path.
 */
function buildFileFilter(allowedMimeTypes: readonly string[]): multer.Options['fileFilter'] {
  return (_req, file, callback) => {
    const allowedExtensions = UPLOAD_EXTENSIONS[file.mimetype] ?? [];
    const extension = file.originalname.toLowerCase().slice(file.originalname.lastIndexOf('.'));
    const valid = allowedMimeTypes.includes(file.mimetype) && allowedExtensions.includes(extension);
    if (valid) {
      callback(null, true);
      return;
    }
    // @types/multer types the error slot as `null`, but multer forwards real errors to next(err).
    const reject = callback as unknown as (error: Error, accept: boolean) => void;
    reject(new BadRequestError(`File type not allowed: ${file.originalname}`), false);
  };
}

export function createUploadsRouter(
  controller: UploadsController,
  tokens: TokenService,
  config: AppConfig,
): Router {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.upload.maxFileSize, files: MAX_FILES_PER_REQUEST },
    fileFilter: buildFileFilter(config.upload.allowedMimeTypes),
  });

  const router = Router();
  router.use(authenticate(tokens));
  router.post('/', upload.array('files', MAX_FILES_PER_REQUEST), asyncHandler(controller.upload));
  router.delete(
    '/:key',
    validate({ params: fileKeyParamsSchema }),
    asyncHandler(controller.remove),
  );
  return router;
}

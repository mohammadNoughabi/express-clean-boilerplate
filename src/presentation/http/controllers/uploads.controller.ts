import type { Request, Response } from 'express';
import type { z } from 'zod';
import type { UploadFilesUseCase } from '@application/use-cases/upload-files.js';
import type { DeleteFileUseCase } from '@application/use-cases/delete-file.js';
import { BadRequestError } from '@domain/errors/app-error.js';
import { sendSuccess } from '@presentation/http/response.js';
import { validatedInput } from '@presentation/http/middlewares/validate.js';
import type { fileKeyParamsSchema } from '@presentation/http/validators/upload.validators.js';

export interface UploadsControllerDeps {
  readonly uploadFiles: UploadFilesUseCase;
  readonly deleteFile: DeleteFileUseCase;
}

export function createUploadsController(deps: UploadsControllerDeps) {
  return {
    upload: async (req: Request, res: Response): Promise<void> => {
      const files = req.files;
      if (!Array.isArray(files) || files.length === 0) {
        throw new BadRequestError('No files were provided under the "files" field');
      }
      const stored = await deps.uploadFiles.execute(
        files.map((file) => ({
          originalName: file.originalname,
          mimeType: file.mimetype,
          buffer: file.buffer,
        })),
      );
      sendSuccess(res, 201, { files: stored });
    },

    remove: async (_req: Request, res: Response): Promise<void> => {
      const { key } = validatedInput<z.infer<typeof fileKeyParamsSchema>>(res.locals, 'params');
      await deps.deleteFile.execute(key);
      sendSuccess(res, 200, { deleted: true });
    },
  };
}

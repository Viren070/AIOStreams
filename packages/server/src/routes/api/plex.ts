import { Router, type Request, type Response } from 'express';
import { APIError, ErrorCode, UserRepository } from '@aiostreams/core';
import { z } from 'zod';
import {
  linkPlex,
  plexStatus,
  runPlexSync,
  unlinkPlex,
} from '../../plex-sync.js';
import { resolveConfigCredentials } from '../../utils/basic-auth.js';
import { createResponse } from '../../utils/responses.js';

const router: Router = Router();

async function authenticate(req: Request, res: Response) {
  const credentials = await resolveConfigCredentials(req, res, {
    allowEncrypted: false,
  });
  if (!credentials) throw new APIError(ErrorCode.UNAUTHORIZED);
  await UserRepository.verifyUser(credentials.uuid, credentials.password);
  return credentials;
}

router.get('/', async (req, res) => {
  const { uuid } = await authenticate(req, res);
  res.json(createResponse({ success: true, data: await plexStatus(uuid) }));
});

router.put('/', async (req, res) => {
  const { uuid, password } = await authenticate(req, res);
  const token = z
    .string()
    .trim()
    .min(1)
    .max(1024)
    .regex(/^[!-~]+$/)
    .safeParse(req.body?.token);
  if (!token.success)
    throw new APIError(ErrorCode.BAD_REQUEST, 400, 'Enter a valid Plex token.');
  res.json(
    createResponse({
      success: true,
      data: await linkPlex(uuid, password, token.data),
    })
  );
});

router.delete('/', async (req, res) => {
  const { uuid } = await authenticate(req, res);
  res.json(createResponse({ success: true, data: await unlinkPlex(uuid) }));
});

router.post('/sync', async (req, res) => {
  const { uuid } = await authenticate(req, res);
  // The HTTP request does not hold open while a catalog or file is downloaded.
  if (!(await plexStatus(uuid)).linked)
    throw new APIError(ErrorCode.BAD_REQUEST, 400, 'Link Plex before syncing.');
  void runPlexSync(uuid).catch(() => {});
  res
    .status(202)
    .json(createResponse({ success: true, data: { accepted: true } }));
});

export default router;

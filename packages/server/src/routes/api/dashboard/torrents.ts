import { Router } from 'express';
import {
  removeLibraryTorrent,
  torrentDetails,
  torrentOverview,
} from '@aiostreams/core';
import { createResponse } from '../../../utils/responses.js';

const router: Router = Router();

router.get('/', async (_req, res) => {
  res.json(createResponse({ success: true, data: await torrentOverview() }));
});

router.get('/:hash', async (req, res) => {
  const details = await torrentDetails(req.params.hash);
  if (!details) {
    res.status(404).json(
      createResponse({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'No torrent in the library has that hash',
        },
      })
    );
    return;
  }
  res.json(createResponse({ success: true, data: details }));
});

router.delete('/:hash', async (req, res) => {
  await removeLibraryTorrent(req.params.hash);
  res.json(createResponse({ success: true, data: { removed: true } }));
});

export default router;

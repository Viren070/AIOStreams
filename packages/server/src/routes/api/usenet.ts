import { Router } from 'express';
import { corsMiddleware } from '../../middlewares/cors.js';
import { serveEngineStream } from './engine.js';

const router: Router = Router();

router.use(corsMiddleware);

// Links handed out before streams moved to /api/v1/engine/stream.
router.get('/stream/:token{/:filename}', serveEngineStream);

export default router;

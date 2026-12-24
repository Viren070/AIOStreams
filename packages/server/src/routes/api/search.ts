import { Router, Request, Response, NextFunction } from 'express';
import {
  AIOStreams,
  AIOStreamResponse,
  UserData,
  APIError,
  constants,
  formatZodError,
  createLogger,
  ApiTransformer,
  SearchApiResponseData,
  SearchApiResultField,
  StremioTransformer,
  parseVariantSelector,
  recordClientAgent,
  VARIANT_QUERY_PARAM,
} from '@aiostreams/core';
import { streamApiRateLimiter } from '../../middlewares/ratelimit.js';
import { ApiResponse, createResponse } from '../../utils/responses.js';
import {
  LoadedConfig,
  loadConfig,
  logVariants,
  type RequestConfig,
} from '../../utils/loaded-config.js';
import { parseBasicAuthHeader } from '../../utils/basic-auth.js';
import { buildVariantRequestContext } from '../../utils/variant-context.js';
import { z, ZodError } from 'zod';
const router: Router = Router();

const logger = createLogger('server');

router.use(streamApiRateLimiter);

const SearchApiRequestSchema = z.object({
  type: z.string(),
  id: z.string(),
  format: z.coerce.boolean().optional().default(false),
  requiredFields: z
    .union([z.array(SearchApiResultField), SearchApiResultField])
    .optional()
    .default([])
    .transform((val) => {
      if (Array.isArray(val)) {
        return val;
      }
      return [val];
    }),
});

router.get(
  '/',
  async (
    req: Request,
    res: Response<ApiResponse<SearchApiResponseData>>,
    next: NextFunction
  ) => {
    try {
      const { type, id, requiredFields, format } = SearchApiRequestSchema.parse(
        req.query
      );
      let encodedUserData: string | undefined = z
        .string()
        .optional()
        .parse(req.headers['x-aiostreams-user-data']);
      let auth: string | undefined = z
        .string()
        .optional()
        .parse(req.headers['authorization']);

      if (!encodedUserData && !auth) {
        throw new APIError(
          constants.ErrorCode.UNAUTHORIZED,
          undefined,
          `At least one of AIOStreams-User-Data or Authorization headers must be present`
        );
      }

      let loaded: LoadedConfig | null = null;

      if (encodedUserData) {
        try {
          const userData: UserData | null = JSON.parse(
            Buffer.from(encodedUserData, 'base64').toString('utf-8')
          );
          if (userData) {
            userData.trusted = false;
            userData.uuid = undefined;
            loaded = new LoadedConfig(userData);
            logger.debug(`Using encodedUserData for Search API request`);
          }
        } catch (error: any) {
          throw new APIError(
            constants.ErrorCode.BAD_REQUEST,
            undefined,
            `Invalid encodedUserData: ${error.message}`
          );
        }
      } else if (auth) {
        const creds = parseBasicAuthHeader(req);
        if (!creds) {
          throw new APIError(
            constants.ErrorCode.BAD_REQUEST,
            undefined,
            `Invalid auth: missing Authorization header`
          );
        }
        const { uuid, password } = creds;
        logger.debug(`Using basic auth for Search API request: ${uuid}`);
        loaded = await loadConfig(uuid, password);
      }
      if (!loaded) {
        throw new APIError(constants.ErrorCode.USER_INVALID_DETAILS);
      }
      let config: RequestConfig;
      try {
        const selected = parseVariantSelector(req.query[VARIANT_QUERY_PARAM]);
        const context = buildVariantRequestContext(req, 'search', { type, id });
        void recordClientAgent(loaded.saved.uuid, context.userAgent, 'search');
        config = await loaded.forRequest(selected, context, { ip: req.userIp });
      } catch (error: any) {
        throw new APIError(
          constants.ErrorCode.USER_INVALID_CONFIG,
          undefined,
          error.message
        );
      }
      logVariants('search', config);
      const { userData, setupKey } = config;
      const transformer = new ApiTransformer(userData);
      const stremioTransformer = format
        ? new StremioTransformer(userData)
        : null;

      const aiostreams = await new AIOStreams(userData, {
        setupKey,
      }).initialise();
      const response = await aiostreams.getStreams(id, type);
      const ctx = aiostreams.getStreamContext();

      if (!ctx) {
        throw new Error('Stream context not available');
      }
      const formatterContext = ctx.toFormatterContext(response.data.streams);

      const stremioData = await stremioTransformer?.transformStreams(
        response,
        formatterContext
      );
      const stremioStreams = stremioData?.streams.filter(
        (stream) =>
          !['statistic', 'error'].includes(stream.streamData?.type || '')
      );

      const apiData = await transformer.transformStreams(
        response,
        requiredFields
      );
      if (stremioStreams && format) {
        apiData.results = apiData.results.map((result, index) => {
          const stream = stremioStreams[index];
          return {
            ...result,
            name: stream?.name,
            description: stream?.description,
          };
        });
      }

      res.status(200).json(
        createResponse<SearchApiResponseData>({
          success: true,
          data: apiData,
        })
      );
    } catch (error) {
      next(error);
    }
  }
);

export default router;

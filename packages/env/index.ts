import { createEnv } from '@t3-oss/env-nextjs'
import { z } from 'zod'

export const env = createEnv({
  server: {
    SERVER_PORT: z.coerce.number().default(3131),
    DATABASE_URL: z.url(),

    JWT_SECRET: z.string(),
    FISCAL_ENCRYPTION_KEY: z.string().min(32).optional(),
  },
  client: {},
  shared: {},
  runtimeEnv: {
    SERVER_PORT: process.env.SERVER_PORT,
    DATABASE_URL: process.env.DATABASE_URL,

    JWT_SECRET: process.env.JWT_SECRET,
    FISCAL_ENCRYPTION_KEY: process.env.FISCAL_ENCRYPTION_KEY,
  },
  emptyStringAsUndefined: true,
})

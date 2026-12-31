import { z } from "zod"

const url = z.url().transform(value => value.replace(/\/+$/, ""))

const Env = z
  .object({
    NODE_ENV: z.string().default("development"),
    PORT: z.coerce.number().int().default(8787),
    PUBLIC_URL: url,
    SERVICE_KEY: z.string().min(32).optional(),
    MCPIZE_PROXY_SECRET: z.string().min(16).optional(),
    STORE: z.enum(["memory", "dynamo"]).default("dynamo"),
    TABLE_NAME: z.string().optional(),
    KMS_KEY_ID: z.string().optional(),
    LOCAL_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i)
      .optional(),
    META_GRAPH_VERSION: z
      .string()
      .regex(/^v\d+\.\d$/)
      .default("v27.0"),
    RETENTION_DAYS: z.coerce.number().int().min(1).default(180),
  })
  .refine(env => env.STORE !== "dynamo" || env.TABLE_NAME, "TABLE_NAME is required")
  .refine(env => env.KMS_KEY_ID || env.LOCAL_ENCRYPTION_KEY, "Set KMS_KEY_ID")
  .refine(
    env => env.NODE_ENV !== "production" || (env.STORE === "dynamo" && env.KMS_KEY_ID),
    "Production needs STORE=dynamo and KMS_KEY_ID"
  )

export type Config = z.infer<typeof Env>

export const loadConfig = (env: Record<string, string | undefined>): Config => Env.parse(env)

import { betterAuth } from 'better-auth';
export function createAuth(env, origin = env.APP_ORIGIN) {
  return betterAuth({
    appName: '序事 · TaskoraNow',
    baseURL: origin,
    secret: env.BETTER_AUTH_SECRET,
    database: env.AUTH_DB || env.DB,
    trustedOrigins: [origin],
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 128 },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    rateLimit: { enabled: true, storage: 'database', window: 60, max: 100,
      customRules: { '/sign-in/email': { window: 60, max: 8 }, '/sign-up/email': { window: 60, max: 4 } } },
    advanced: { ipAddress: { ipAddressHeaders: ['cf-connecting-ip', 'x-forwarded-for'] } },
    logger: { level: 'error' },
  });
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  piNetwork: (process.env.PI_NETWORK ?? 'testnet') as 'testnet' | 'mainnet',
  piApiKey: required('PI_API_KEY'),
  supabaseUrl: required('SUPABASE_URL'),
  supabaseServiceKey: required('SUPABASE_SERVICE_KEY'),
  jwtSecret: (() => {
    const s = required('JWT_SECRET');
    if (s.length < 32) throw new Error('JWT_SECRET doit faire au moins 32 caractères');
    return s;
  })(),
  adminPiUsernames: (process.env.ADMIN_PI_USERNAMES ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  appOrigin: process.env.APP_ORIGIN ?? '',
};

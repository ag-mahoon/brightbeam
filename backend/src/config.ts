const REQUIRED = ['OPENROUTER_API_KEY', 'API_KEY'] as const;

export function validateEnv(): void {
  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(', ')}`);
    console.error('Check your .env file and restart.');
    process.exit(1);
  }
}

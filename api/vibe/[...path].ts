import { app } from '../../server/app.ts';

// Vercel Node.js function: all /api/vibe/* requests are handled by Express.
export default function handler(req: unknown, res: unknown) {
  return app(req as never, res as never);
}

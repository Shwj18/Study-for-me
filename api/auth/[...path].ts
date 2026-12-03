import { app } from '../../server/app.ts';

// Vercel Node.js function: all /api/auth/* requests are handled by the Express app.
export default function handler(req: unknown, res: unknown) {
  return app(req as never, res as never);
}

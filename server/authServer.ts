import { app } from './app.ts';

const PORT = Number(process.env.AUTH_SERVER_PORT || 5179);

app.listen(PORT, () => {
  console.log(`LUMEN OAuth 2.0 server listening on http://localhost:${PORT}`);
});

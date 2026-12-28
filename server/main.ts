import path from 'node:path';
import { createApp } from './app.ts';

const data = path.resolve(process.env.DATA_DIR || './data');
const { app, ctx } = await createApp({ data });
await app.listen({ port: Number(process.env.PORT || 8080), host: '0.0.0.0' });
if (ctx.setupNeeded()) console.log(`\n  FamNet is ready to set up. Open it in a browser and enter this setup code: ${ctx.setupCode()}\n`);
for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, () => { app.close().then(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); });

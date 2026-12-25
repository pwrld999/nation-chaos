// Cloudflare Pages Functions entry: every /api/* request goes to the shared handler.
import { handle } from '../../shared/api.mjs';
export const onRequest = ({ request, env }) => handle(request, env);

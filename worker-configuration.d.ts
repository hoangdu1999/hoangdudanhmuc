// Cloudflare Workers binding and handler types matching wrangler.jsonc
// Run `npx wrangler types` after changing bindings in wrangler.jsonc.

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ExportedHandler<Env = unknown> {
  fetch?: (request: Request, env: Env, ctx: ExecutionContext) => Response | Promise<Response>;
}

interface Env {
  ASSETS: Fetcher;
  ADMIN_EMAIL: string;
  GEMINI_API_KEY?: string;
  ADMIN_PASSCODE?: string;
  RESEND_API_KEY?: string;
}

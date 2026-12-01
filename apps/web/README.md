# HarbourScope web application

The web application uses the Next.js App Router. The default local path uses Next.js with the Go analysis API; `make dev` starts this workspace on port 3000 when available.

## Cloudflare Worker preview

The optional Worker path uses vinext, the stable Cloudflare Vite plugin and Wrangler. Check compatibility before changing framework features:

```bash
pnpm dlx vinext check
```

Start the Go API with `make api`, then use `make worker-dev` or `make worker-preview`. The Worker reads `HARBOURSCOPE_API_URL` from `apps/web/.dev.vars`; copy the tracked example if needed. For deployment, configure that value as a Worker secret pointing to a publicly reachable Go API origin, authenticate Wrangler, then run `make worker-deploy`.

The Worker is not deployed and no hosted API or R2 bucket is configured. See [deployment notes](../../docs/DEPLOYMENT.md) for the current limits.

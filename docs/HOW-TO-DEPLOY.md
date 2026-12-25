# How to Deploy

This guide records only deployment facts that are present in this repository.
Replace `<angle bracket>` placeholders with project-specific values.

## Build

The repository requires Node.js 24.x. Install dependencies and create
the production bundle:

```sh
npm ci
npm run build
```

The build runs `tsc -b` and Vite. It publishes static files under `dist/`.
`npm run preview` serves the build locally for a smoke check, but it does not
verify deployed-host rewrite behavior.

## Static hosting

Publish the contents of `dist/` to a static host. Configure the host to serve
`index.html` for client-side routes. The included `public/_redirects` file
contains the Cloudflare Pages-style rule `/* /index.html 200`; use the
equivalent rewrite or fallback mechanism for other hosts.

The default Vite base path is `/`. For a subdirectory deployment, set Vite's
`base` and the TanStack Router `basepath` in `src/main.tsx` to the same prefix.

The repository does not define a deployment command, provider account,
production domain, or Cloudflare Pages project: `<to fill in>`.

## Environment variables

No build or runtime application environment variables are declared in the
repository. The Playwright and Vitest configuration reads `CI` for test
behavior, but this is a test runner variable rather than a deployment setting.

- Production environment variables: `<to fill in>`
- Preview or staging environment variables: `<to fill in>`
- Required secrets: `<to fill in>`

## Release verification

After deployment, verify in a browser:

- The root page loads and assets resolve.
- Nested routes load directly and remain working after refresh.
- The unknown route displays the app's 404 screen.
- Subdirectory deployments resolve route links, favicon, and prefixed assets.
- The deployed fallback behavior is correct for the selected host.

Run the repository checks before release:

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e
```

## Security headers

`deployment/security-headers.example` is an optional `_headers`-style example.
It is not deployed automatically. Before use, copy or adapt its directives to
the provider configuration and calculate the SHA-256 hash for the exact inline
theme bootstrap in `index.html`. The CSP placeholder must not be deployed.

## Rollback

No rollback command or automated rollback procedure is defined in the
repository: `<to fill in>`.

## Monitoring

No monitoring service, uptime check, alert, or analytics integration is
configured in the repository: `<to fill in>`.

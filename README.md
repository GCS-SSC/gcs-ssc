# GCS-SSC

GCS-SSC is an internal grants and contributions system designed to manage the lifecycle from agency setup to funding case agreements.

## Live demo

Experience the application immediately: **[Launch Demo](https://gcs-ssc.github.io/gcs-ssc/)**

Credentials:

- **Username**: root@example.com
- **Password**: password123

### ⚠️ Important Notes (WebContainers)

This demo uses **[WebContainers](https://webcontainers.io/)** to run the full Node.js server and PostgreSQL database (PGlite) directly inside your browser tab. Allow time for the server and database to start.

1.  **Local Execution:** No data is sent to a remote backend. Everything happens locally in your browser.
2.  **Persistence:** Changes (e.g., creating users, editing records) are **NOT** saved if you refresh your browser or leave the app.
3.  **Resetting State:** If you break the configuration, or an update has new migrations, or want to start fresh:
    - **Clear Site Data:** Go to your browser's DevTools -> Application -> Storage -> "Clear site data".
    - **Incognito:** Alternatively, open the link in a new Incognito/Private window for a disposable session.

### Build the browser demo

Complete the [public workspace installation](#installation), then build and stage the static Pages artifact:

```bash
bun run build:demo
bun run scripts/webcontainer.ts --from-output --stage-demo .output webcontainer-preview
```

The staging script adds the browser compatibility shim for asynchronous request context. The [Pages workflow](.github/workflows/deploy-demo.yml) builds from the public workspaces, then uses `PRIVATE_TOOLING_READ_TOKEN` to check out pinned private tooling and verify the artifact before publishing.

## AWS demo refresh

Publish and approve an immutable image digest before refreshing the AWS demo.
The [AWS runbook](docs/deployment-aws.md#one-command-demo-refresh) covers preview, database-preserving refresh, and explicit reset.

## 📚 Documentation

- [Browser demo build](#build-the-browser-demo)
- [Shared container image and release promotion](docs/container-images.md)
- [AWS deployment](docs/deployment-aws.md)
- [Railway deployment](docs/deployment-railway.md)
- [Stakeholder setup questionnaire](docs/stakeholder-setup-questionnaire.md)
- [Agent guide bootstrap](AGENTS.md)
- [Private architecture contracts](https://github.com/GCS-SSC/gcs-ssc-tooling/blob/main/architecture/README.md)

## 🛠 Tech Stack

- **Runtime:** Node.js 24.22.1 LTS (server); Bun 1.3.13 (package manager and builds)
- **Framework:** Nuxt 4 + Vue 3 (Composition API)
- **UI:** Nuxt UI v4 (Tailwind-based)
- **Database:** PostgreSQL (PGlite in dev) + Kysely
- **Auth:** Better Auth
- **Validation:** Zod + `useZodI18n`
- **Testing:** Vitest (Unit) + Playwright (E2E)

## 🚀 Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 24.22.1 LTS and [Bun](https://bun.sh/) 1.3.13 must be installed.
- In Bash with [nvm](https://github.com/nvm-sh/nvm) loaded, run `nvm install` and `nvm use` from the repository root to select the pinned Node version.

For fish, select the Node binary already installed by nvm using fish's built-in path helper. Run this in fish after installing Node 24.22.1 through nvm in Bash; do not source `nvm.sh` in fish:

```fish
fish_add_path --universal --move "$HOME/.nvm/versions/node/v24.22.1/bin"
node --version
```

This selection persists for future fish sessions.

### Installation

In Bash, initialize the public SDK and extension workspaces, then install dependencies:

```bash
mapfile -t workspace_submodules < <(
  git config --file .gitmodules --get-regexp path |
    awk '$2 ~ /^extensions\// || $2 == "packages/gcs-ssc-extensions" { print $2 }'
)
git submodule update --init --recursive -- "${workspace_submodules[@]}"
bun install --frozen-lockfile
bun run build:extension-sdk
```

From a checkout with access to private tooling, `bun run setup` initializes both the public workspaces and private verification tooling.

### Development Server

Start the development server (defaults to port 3000):

```bash
bun run dev
```

_Use `bun run dev:clean` to start with a fresh PGlite database._

### Local document generation tools

On Linux or WSL, run `bun run bun:docgen:install` to install LibreOffice and Puppeteer's browser under `.tools/docgen/`. The installer upserts `LIBREOFFICE_SOFFICE_PATH` and `PUPPETEER_CACHE_DIR` in `.env`. Start the app normally with `bun run dev`.

Set `DOCGEN_ENV_FILE` to update a different Nuxt environment file. The [installer](scripts/setup-docgen-tools.ts) also accepts `LIBREOFFICE_VERSION`, `LIBREOFFICE_DOWNLOAD_URL`, and `PUPPETEER_BROWSER`.

### Seeded Data

The development database comes pre-seeded with test users (Password: `password123`):

- **Root Admin:** `root@example.com`
- **Agency User:** `agency@example.com`
- **Program User:** `program@example.com`
- **Standard Users:** `user03@example.com` ... `user20@example.com`

## Testing and quality

Host verification requires access to private tooling. Run `bun run tooling:setup` if the checkout or generated links are missing. See the [managed checks and database requirements](https://github.com/GCS-SSC/gcs-ssc-tooling/blob/main/architecture/tooling.md) for verification commands.

## 📂 Project Structure

- `app/`: Vue/Nuxt application code (pages, components, composables).
- `server/`: Server-side API routes and utilities.
- `shared/`: Types and schemas shared between client and server.
- `tooling/gcs-ssc/tests/`: Private canonical unit, integration, and E2E test suites; `tests/` is a generated local link.
- `tooling/gcs-ssc/architecture/`: Private canonical architecture documentation; `architecture/` is a generated local link.
- `AGENTS.md`: Bootstrap for the private repository operating guide.

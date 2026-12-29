<div align="center">

<!-- Light logo for light themes, dark-theme variant for dark themes (GitHub picks by prefers-color-scheme) -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/logo_dark.svg" />
  <img src="public/logo.svg" alt="Suberus" width="160" />
</picture>

### **Abstract & peer-review management for scientific conferences**

[![TanStack Start](https://img.shields.io/badge/TanStack-Start-EF4444?logo=react&logoColor=white)](https://tanstack.com/start)
[![Node.js](https://img.shields.io/badge/Node.js-26+-5FA04E?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-18+-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org)
[![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)](https://www.prisma.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

</div>

---

## What it does

Suberus runs the full lifecycle of a conference call for submissions: authors submit, editors assign reviewers, reviewers score, decisions are made, and accepted work lands on the program. Everything that drives behaviour — reviewer counts, blinding, scoring criteria, deadlines — is configuration, not code.

- **Multiple submission types** — abstracts, full papers, posters, and exhibitor presentations, each with independent configuration. Enable any combination per conference.
- **Configurable review workflow** — single- or multi-reviewer flows, reviewer-decides vs. editor-decides, multi-round revise-and-resubmit, with full version history. State transitions are validated through an [XState](https://stately.ai/docs) machine.
- **Version comparison (diff)** — compare any two versions of a submission with a highlighted redline of the title, authors, keywords and content, plus a side-by-side document diff of the uploaded files (figures and equations included) with synced scrolling — no downloading into Word. Editors and assigned reviewers see exactly what changed between rounds.
- **Blind review** — OPEN / SINGLE BLIND / DOUBLE BLIND per submission type.
- **Editorial control** — desk accept/reject, decision overrides with reasoning, bulk decisions, custom scoring criteria.
- **Program planner** — schedule accepted submissions into sessions, with drag-and-drop and an autoplan helper.
- **Exhibitor flow** — company applications and presentations on a separate, non-reviewed track.
- **Email templates** — database-stored, placeholder-driven notifications for every workflow event.
- **Document generator** — issue per-participant PDFs (certificates, invitations, invoices) from uploaded DOCX templates with placeholder substitution; generate one at a time or in bulk, with participants downloading theirs from a certificate gallery.
- **Digital signatures** — generated PDFs are signed ([PAdES](https://en.wikipedia.org/wiki/PAdES)) with a self-signed or uploaded certificate, and anyone can confirm authenticity on a public document-verification page.
- **Finances** — board to track income and expenses (VAT-aware, with spreadsheet-style formula fields) and run break-even what-if simulations against projected registration income.
- **Integration with AI assistants** — expose the conference over the [Model Context Protocol](https://modelcontextprotocol.io) so assistants such as Claude Code can manage it.
- **Immutable audit trail** — every user, submission, review, and decision event is logged.

## Quick start

**Prerequisites:** Node.js 26+, pnpm, and Docker (managed via [proto](https://moonrepo.dev/proto) — run `proto install` to get the pinned toolchain).

> **Note:** PostgreSQL must have the [`pgvector`](https://github.com/pgvector/pgvector) extension available — it backs submission embeddings (semantic search / similarity). The Docker image ships with it; a self-managed PostgreSQL needs `pgvector` installed and `CREATE EXTENSION vector` enabled, or migrations will fail.

```bash
# 1. Install dependencies
pnpm install
# 2. Configure environment (the defaults match docker-compose.yml)
cp .env.example .env
# 3. Start infrastructure (PostgreSQL, S3-compatible storage, Mailpit)
docker compose up -d --wait postgres minio mailpit
# 4. Create the bucket for uploaded files
docker compose exec minio sh -c 'mc alias set local http://localhost:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" && mc mb --ignore-existing local/suberus-files'
# 5. Set up the database
pnpm db:update
# 6. Run the dev server
pnpm dev
```

The app is served at **http://localhost:3001**; on an empty database the terminal prints an `[install]` link; open it to create the administrator. Mail sent by the app lands in Mailpit at http://localhost:8025.

The optional services (document extraction, DOCX comparison and PDF generation, autoplan) start with `docker compose up -d`, which builds large images. Then uncomment their `*_API_URL` lines in `.env`.

## Running behind a reverse proxy

Do not expose the app port directly. Sign-in limits recognise a client by the last address in `X-Forwarded-For`, so put exactly one reverse proxy in front, and have it append the client's address or overwrite the header (nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`).

## Backups

Suberus does not back itself up. Include these three in the backup of your server:

1. **The PostgreSQL database**, as a dump (`pg_dump`), not a copy of the files of a running server.
2. **The storage bucket** with uploaded files (`S3_BUCKET`). Copy it after the dump, so that every file the dump mentions is there.
3. **The instance `.env`.** It holds `AUTH_SECRET`; without it the stored signing certificate cannot be read and links already mailed stop working.

After restoring the database, and before starting the app, run `psql -d <database> -f scripts/release-queued-work.sql`. It returns scheduled campaigns and announcements to draft, so they are not sent twice.

## Trusted by

Conferences and institutions running on Suberus:

<div align="center">

|                                                                                                                                            |                                                                                                                                        |
| :----------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------: |
| <img src=".github/assets/institutions/pjmicro2026.svg" alt="15th Polish-Japanese Joint Seminar on Micro and Nano Analysis" height="120" /> |              <img src=".github/assets/institutions/autometform2026.png" alt="AutoMetForm & ConFair 2026" height="120" />               |
|                <a href="https://pjmicro.agh.edu.pl/">**15th Polish–Japanese Joint Seminar on Micro and Nano Analysis**</a>                 |                            <a href="https://www.autometform.pwr.edu.pl/">**AutoMetForm & ConFair 2026**</a>                            |
|                    <img src=".github/assets/institutions/kpt2027.svg" alt="KomPlasTech & NeuroMet 2027" height="120" />                    | <img src=".github/assets/institutions/itshc.png" alt="International Thermal Spraying and Hardfacing Conference (ITSHC)" height="62" /> |
|                               <a href="https://komplastech.agh.edu.pl/">**KomPlasTech & NeuroMet 2027**</a>                                |                <a href="https://www.itshc.pwr.edu.pl/">**International Thermal Spraying and Hardfacing Conference**</a>                |

</div>

> _Using Suberus for your conference? Open a PR adding your logo to `.github/assets/institutions/`._

## Documentation

- **Admin manual** — Starlight site available at [docs.suberus.app](https://docs.suberus.app) or in `docs/`

## Security

Found a vulnerability? Report it privately — see the [security policy](SECURITY.md). Please do not open a public issue.

## License

Released under the [MIT License](LICENSE).

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./app/icon.png" />
    <source media="(prefers-color-scheme: light)" srcset="./app/icon-dark.png" />
    <img src="./app/icon-dark.png" alt="24fps" width="56" align="middle" />
  </picture>
  &nbsp;&nbsp;
  A curated Movies &amp; TV web app where we maintain media for the world.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/Bun-black?style=for-the-badge&logo=bun&logoColor=white" alt="Bun" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-black?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/PostgreSQL-black?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
</p>

<p align="center">
  <img src="./preview_1.png" alt="24fps movies catalog grid" width="100%" />
</p>

<p align="center">
  <img src="./preview_2.png" alt="24fps movie detail bottom sheet over blurred catalog" width="100%" />
</p>

## Quick Start (Local Development)

Most viewers just use the hosted site. To run this client locally:

```bash
bun install
cp .env.example .env
bun run dev
```

### Environment Variables

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL (Neon) connection string shared with the 24fps admin service |
| `SESSION_SECRET` | Secret used to encrypt `iron-session` cookies and sign playback tokens |
| `TMDB_API_KEY` | TMDB API key for title request search and backdrop fallback |
| `TB_SB_ANON_KEY` | Anon key used for media backend authentication |
| `LOG_LEVEL` | Optional Pino log level (default: `info`) |
| `LOG_MAX_ENTRIES` | Maximum number of latest log entries kept in `logs/app.log` (default: `300`) |

### Scripts

- `bun run dev` — Start the Next.js dev server
- `bun run build` — Production build
- `bun run start` — Start the production server
- `bun test tests` — Run the test suite

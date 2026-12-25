<h1 align="center">Relay</h1>

<p align="center">
  The viewer client for Relay, a curated Movies &amp; TV web app where we maintain media for the world.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-black?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/Bun-black?style=for-the-badge&logo=bun&logoColor=white" alt="Bun" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-black?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/PostgreSQL-black?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
</p>

<p align="center">
  <img src="./preview_1.png" alt="Relay movies catalog grid" width="100%" />
</p>

<p align="center">
  <img src="./preview_2.png" alt="Relay movie detail bottom sheet over blurred catalog" width="100%" />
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
| `DATABASE_URL` | PostgreSQL (Neon) connection string shared with the Relay admin service |
| `SESSION_SECRET` | Secret used to encrypt `iron-session` cookies and sign playback tokens |
| `TMDB_API_KEY` | TMDB API key for title request search and backdrop fallback |
| `TB_SB_ANON_KEY` | Anon key used for media backend authentication |
| `LOG_LEVEL` | Optional Pino log level (default: `info`) |

### Scripts

- `bun run dev` — Start the Next.js dev server
- `bun run build` — Production build
- `bun run start` — Start the production server
- `bun test tests` — Run the test suite

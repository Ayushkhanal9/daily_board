# Daily Board

A personal dashboard for a job search and a small stock portfolio. It shows the next interview, applications and whose move each one is, the day's top IT support roles, recent recruiting email, AI engineering openings, and daily closes for each holding against its average cost.

Built with React, TypeScript and Vite. Charts use d3 for the math and React for the SVG.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Make it yours

Your personal information stays on your computer; none of it goes into git.

1. Copy `careerfacts.md` to `private/career-facts.md` and fill in your resume and career facts.
2. Put your resume text in `private/resume.md`.
3. Copy `CLAUDE.local.example.md` to `CLAUDE.local.md` and fill in your board URL and scheduled tasks.
4. Put `DEEPSEEK_API_KEY=...` in a `.env` file here or in the parent folder (for resume matching).

`private/`, `public/data/`, `CLAUDE.local.md` and `.env` are all gitignored.

## How the data works

The app reads JSON files from `public/data/`, one per source, plus `sources.json`, which describes each source and when it was last updated. Scheduled Claude tasks gather the data each day from Gmail and from job-board and market sources. A sync step copies that data here.

`public/data/` is not in git because it holds personal data. Run `npm run check:data` after a sync to check each file's shape and to confirm that no email addresses, tracking links or meeting details got in.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the dev server with hot reload |
| `npm run typecheck` | Type-checks the app |
| `npm run check:data` | Validates `public/data` (shapes and privacy rules) |
| `npm run build` | Type-checks and builds the static site into `dist/` |
| `npm run preview` | Serves the built site |

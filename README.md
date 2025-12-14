# Live App: https://gitgrade-rojoj7mqe-saincode-3046s-projects.vercel.app/
# RepoScore

A minimal full-stack app that scores a public GitHub repository, returns a Bronze/Silver/Gold rating, a short summary, and a personalized roadmap. Built with Node.js + Express and vanilla HTML/CSS/JS.

## Features
- Accepts a GitHub repository URL and fetches public signals (README presence, commits, languages, root entries, tree stats: file/dir counts and depth).
- Computes a rule-based score (0–100) and rating (Bronze/Silver/Gold).
- Generates a concise summary and a mentor-style roadmap.
- Single-page UI with a landing cover and analyzer section.

## Tech Stack
- Backend: Node.js, Express
- Frontend: HTML, CSS, Vanilla JS
- API: Public GitHub REST API (unauthenticated; optional PAT for higher rate limits)

## Getting Started
### Prerequisites
- Node.js 18+

### Install
```bash
npm install
```

### Run locally (Unix/macOS)
```bash
# default port 3000
npm start

# or specify a port
PORT=3002 npm start
```

### Run locally (Windows PowerShell)
```powershell
# default port 3000
npm start

# or specify a port
$env:PORT=3002; npm start
```

Then open http://localhost:<port> in your browser.

### GitHub API rate limits
No API key is required. For higher limits, set `GITHUB_TOKEN` to a personal access token (no scopes needed) and add an `Authorization: Bearer` header in the fetch calls (not wired by default in this MVP).

## How It Works
1) Frontend posts the GitHub URL to `/analyze-repo`.
2) Backend pulls public data via GitHub REST API: repo metadata, README presence, commits (pagination heuristic), languages, root contents, and the full tree (file/dir counts, depth).
3) A rule-based scorer assigns points for docs, activity, language diversity, structure richness, and recency.
4) Response returns score (0–100), rating (Bronze/Silver/Gold), summary, roadmap, and raw details.

## Endpoint
`POST /analyze-repo`
```json
{
  "repoUrl": "https://github.com/owner/repo"
}
```
Response (example):
```json
{
  "score": 78,
  "rating": "Silver",
  "summary": "owner/repo scored 78 (Silver). README present, 42 commits, main languages: JS, files: 75, depth: 4 levels.",
  "roadmap": [
    "Introduce a basic test folder and a couple of sanity tests.",
    "Organize the root with folders like src, tests, docs to clarify structure."
  ],
  "details": {
    "readmeExists": true,
    "commitCount": 42,
    "languages": { "JavaScript": 12345 },
    "rootEntries": [{ "name": "src", "type": "dir" }, { "name": "README.md", "type": "file" }],
    "treeStats": { "fileCount": 75, "dirCount": 12, "maxDepth": 4 },
    "defaultBranch": "main",
    "updatedAt": "2024-06-01T00:00:00Z"
  }
}
```

## Project Structure
- server.js — Express server and /analyze-repo logic
- public/ — static frontend (index.html, style.css, app.js)

## Scoring Signals (rule-based)
- README presence
- Commit count (default branch)
- Language diversity
- Root entries count
- Tree stats: file count, directory count, max depth
- Recent activity (last updated)

## Roadmap Heuristics (examples)
- Add README if missing
- Increase commit cadence if low
- Add tests if none detected in root
- Improve folder organization (too flat or too deep)
- Refresh stale repos

## Deployment Notes
- Static frontend can be served by any static host; the API can be deployed as a Node server or adapted to serverless.
- Vercel (serverless) ready:
  - We include `api/analyze-repo.js` and `vercel.json` that rewrites `/analyze-repo` to the function.
  - Steps:
    1. Push to GitHub.
    2. Create a project in Vercel and import the repo.
    3. Deploy — static files served from `public/`, API at `/api/analyze-repo` (or `/analyze-repo` via rewrite).
    4. Optional: set `GITHUB_TOKEN` as an environment variable for higher rate limits.

## Limitations
- Unauthenticated GitHub API may hit rate limits under load.
- Commit counting uses the GitHub pagination heuristic (last page link).
- Test detection is heuristic (root folder name match like /test/).
- No deep code-quality or CI/PR analysis in this MVP.

## License
MIT

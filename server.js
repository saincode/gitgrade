const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const GITHUB_API = 'https://api.github.com';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.post('/analyze-repo', async (req, res) => {
  const { repoUrl } = req.body || {};
  const parsed = parseRepoUrl(repoUrl);

  if (!repoUrl || !parsed) {
    return res.status(400).json({
      error: 'Provide a valid public GitHub repository URL like https://github.com/owner/repo.'
    });
  }

  const { owner, repo } = parsed;

  try {
    const repoInfo = await fetchJson(`${GITHUB_API}/repos/${owner}/${repo}`);
    const defaultBranch = repoInfo.default_branch || 'main';

    const [readmeExists, commitCount, languages, rootEntries, treeStats] = await Promise.all([
      checkReadme(owner, repo),
      fetchCommitCount(owner, repo, defaultBranch),
      fetchLanguages(owner, repo),
      fetchRootEntries(owner, repo, defaultBranch),
      fetchTreeStats(owner, repo, defaultBranch)
    ]);

    const score = computeScore({
      readmeExists,
      commitCount,
      languages,
      rootEntries,
      treeStats,
      updatedAt: repoInfo.updated_at
    });

    const rating = score >= 80 ? 'Gold' : score >= 50 ? 'Silver' : 'Bronze';
    const summary = buildSummary({ owner, repo, score, rating, readmeExists, commitCount, languages, treeStats });
    const roadmap = buildRoadmap({ readmeExists, commitCount, languages, rootEntries, treeStats, updatedAt: repoInfo.updated_at });

    return res.json({
      score,
      rating,
      summary,
      roadmap,
      details: {
        readmeExists,
        commitCount,
        languages,
        rootEntries,
        treeStats,
        defaultBranch,
        updatedAt: repoInfo.updated_at
      }
    });
  } catch (err) {
    console.error('Analyze error:', err.message);
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || 'Unable to analyze repository right now.' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`RepoScore server listening on port ${PORT}`);
});

function parseRepoUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url);
    if (u.hostname !== 'github.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;
    return { owner: parts[0], repo: parts[1].replace('.git', '') };
  } catch (e) {
    return null;
  }
}

async function fetchJson(url) {
  const resp = await fetch(url, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoScore-app'
    }
  });

  if (!resp.ok) {
    const message = resp.status === 404 ? 'Repository not found or is private.' : `GitHub API error (${resp.status}).`;
    const error = new Error(message);
    error.status = resp.status;
    throw error;
  }

  return resp.json();
}

async function checkReadme(owner, repo) {
  const resp = await fetch(`${GITHUB_API}/repos/${owner}/${repo}/readme`, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoScore-app'
    }
  });

  if (resp.status === 404) return false;
  if (!resp.ok) {
    const error = new Error(`GitHub API error (${resp.status}).`);
    error.status = resp.status;
    throw error;
  }
  return true;
}

async function fetchCommitCount(owner, repo, branch) {
  const url = `${GITHUB_API}/repos/${owner}/${repo}/commits?per_page=1&sha=${encodeURIComponent(branch)}`;
  const resp = await fetch(url, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoScore-app'
    }
  });

  if (resp.status === 409) return 0; // empty repository
  if (!resp.ok) {
    const error = new Error(`GitHub API error (${resp.status}).`);
    error.status = resp.status;
    throw error;
  }

  const link = resp.headers.get('link');
  const data = await resp.json();

  if (link) {
    const match = link.match(/&page=(\d+)>; rel="last"/);
    if (match && match[1]) {
      return parseInt(match[1], 10);
    }
  }

  return Array.isArray(data) ? data.length : 0;
}

async function fetchLanguages(owner, repo) {
  const data = await fetchJson(`${GITHUB_API}/repos/${owner}/${repo}/languages`);
  return data || {};
}

async function fetchRootEntries(owner, repo, branch) {
  const resp = await fetch(`${GITHUB_API}/repos/${owner}/${repo}/contents?ref=${encodeURIComponent(branch)}`, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoScore-app'
    }
  });

  if (resp.status === 404) return [];
  if (!resp.ok) {
    const error = new Error(`GitHub API error (${resp.status}).`);
    error.status = resp.status;
    throw error;
  }

  const data = await resp.json();
  if (!Array.isArray(data)) return [];
  return data.map(item => ({ name: item.name, type: item.type }));
}

async function fetchTreeStats(owner, repo, branch) {
  const resp = await fetch(`${GITHUB_API}/repos/${owner}/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, {
    headers: {
      'Accept': 'application/vnd.github+json',
      'User-Agent': 'RepoScore-app'
    }
  });

  if (resp.status === 404 || resp.status === 409) {
    return { fileCount: 0, dirCount: 0, maxDepth: 0 };
  }

  if (!resp.ok) {
    const error = new Error(`GitHub API error (${resp.status}).`);
    error.status = resp.status;
    throw error;
  }

  const data = await resp.json();
  const tree = Array.isArray(data.tree) ? data.tree : [];

  let fileCount = 0;
  let dirCount = 0;
  let maxDepth = 0;

  for (const entry of tree) {
    const parts = (entry.path || '').split('/').filter(Boolean);
    const depth = parts.length;
    if (depth > maxDepth) maxDepth = depth;

    if (entry.type === 'tree') {
      dirCount += 1;
    } else if (entry.type === 'blob') {
      fileCount += 1;
    }
  }

  return { fileCount, dirCount, maxDepth };
}

function computeScore({ readmeExists, commitCount, languages, rootEntries, treeStats, updatedAt }) {
  let score = 0;

  score += readmeExists ? 20 : 0;

  if (commitCount > 100) score += 30;
  else if (commitCount > 50) score += 25;
  else if (commitCount > 20) score += 20;
  else if (commitCount > 10) score += 15;
  else if (commitCount > 5) score += 10;
  else if (commitCount > 0) score += 5;

  const languageCount = Object.keys(languages || {}).length;
  if (languageCount > 3) score += 20;
  else if (languageCount === 3) score += 16;
  else if (languageCount === 2) score += 12;
  else if (languageCount === 1) score += 8;

  const entryCount = (rootEntries || []).length;
  if (entryCount > 8) score += 10;
  else if (entryCount > 4) score += 6;
  else if (entryCount > 1) score += 3;

  const { fileCount = 0, dirCount = 0, maxDepth = 0 } = treeStats || {};
  if (fileCount > 200) score += 8;
  else if (fileCount > 80) score += 6;
  else if (fileCount > 30) score += 4;
  else if (fileCount > 10) score += 2;

  if (dirCount > 20) score += 5;
  else if (dirCount > 10) score += 3;
  else if (dirCount > 5) score += 2;
  else if (dirCount > 0) score += 1;

  if (maxDepth > 5) score += 5;
  else if (maxDepth > 3) score += 3;
  else if (maxDepth > 2) score += 2;

  const lastUpdated = updatedAt ? new Date(updatedAt) : null;
  if (lastUpdated) {
    const daysSinceUpdate = (Date.now() - lastUpdated.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceUpdate <= 30) score += 10;
    else if (daysSinceUpdate <= 90) score += 8;
    else if (daysSinceUpdate <= 180) score += 5;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

function buildSummary({ owner, repo, score, rating, readmeExists, commitCount, languages, treeStats }) {
  const languageList = Object.keys(languages || {});
  const topLanguages = languageList.slice(0, 3).join(', ') || 'No languages reported';
  const readmeText = readmeExists ? 'README present' : 'README missing';
  const { fileCount = 0, maxDepth = 0 } = treeStats || {};
  return `${owner}/${repo} scored ${score} (${rating}). ${readmeText}, ${commitCount} commits, main languages: ${topLanguages}, files: ${fileCount}, depth: ${maxDepth} levels.`;
}

function buildRoadmap({ readmeExists, commitCount, languages, rootEntries, treeStats, updatedAt }) {
  const items = [];
  const languageCount = Object.keys(languages || {}).length;
  const hasTests = (rootEntries || []).some(e => /test/i.test(e.name));
  const lastUpdated = updatedAt ? new Date(updatedAt) : null;
  const daysSinceUpdate = lastUpdated ? (Date.now() - lastUpdated.getTime()) / (1000 * 60 * 60 * 24) : null;
  const { fileCount = 0, dirCount = 0, maxDepth = 0 } = treeStats || {};

  if (!readmeExists) {
    items.push('Add a clear README with setup, usage, and contribution steps.');
  }

  if (commitCount < 20) {
    items.push('Increase commit frequency and document changes to show active development.');
  }

  if (languageCount < 2) {
    items.push('Add tooling (tests, lint, build scripts) to strengthen project quality.');
  }

  if (!hasTests) {
    items.push('Introduce a basic test folder and a couple of sanity tests.');
  }

  const entryCount = (rootEntries || []).length;
  if (entryCount <= 4) {
    items.push('Organize the root with folders like src, tests, docs to clarify structure.');
  }

  if (dirCount < 3 && fileCount > 15) {
    items.push('Group related files into feature or layer folders to improve navigability.');
  }

  if (maxDepth <= 2 && fileCount > 25) {
    items.push('Introduce deeper module structure (e.g., src/components, src/services) to avoid a flat layout.');
  }

  if (maxDepth > 7) {
    items.push('Simplify deeply nested folders to keep paths understandable.');
  }

  if (daysSinceUpdate !== null && daysSinceUpdate > 60) {
    items.push('Refresh the repo with recent updates or dependency bumps.');
  }

  if (!items.length) {
    items.push('Solid baseline. Continue refining docs, tests, and CI to reach Gold.');
  }

  return items;
}

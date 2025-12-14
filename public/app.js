const form = document.getElementById('analyze-form');
const input = document.getElementById('repo-url');
const statusEl = document.getElementById('status');
const scoreEl = document.getElementById('score');
const ratingEl = document.getElementById('rating');
const summaryEl = document.getElementById('summary');
const roadmapEl = document.getElementById('roadmap');
const analyzeBtn = document.getElementById('analyze-btn');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const repoUrl = input.value.trim();
  if (!repoUrl) {
    setStatus('Enter a GitHub repo URL.', true);
    return;
  }

  setStatus('Analyzing...', false);
  setButtonLoading(true);
  clearResults();

  try {
    const resp = await fetch('/analyze-repo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoUrl })
    });

    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || 'Request failed');
    }

    renderResults(data);
    setStatus('Analysis complete.', false, true);
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'Something went wrong.', true);
  } finally {
    setButtonLoading(false);
  }
});

function renderResults(data) {
  scoreEl.textContent = typeof data.score === 'number' ? data.score : '--';
  const rating = data.rating || '--';
  ratingEl.textContent = rating;
  ratingEl.className = `badge ${rating.toLowerCase()}`;
  summaryEl.textContent = data.summary || 'No summary available.';

  roadmapEl.innerHTML = '';
  (data.roadmap || []).forEach(item => {
    const li = document.createElement('li');
    li.textContent = item;
    roadmapEl.appendChild(li);
  });
}

function clearResults() {
  scoreEl.textContent = '--';
  ratingEl.textContent = '--';
  ratingEl.className = 'badge';
  summaryEl.textContent = 'Running analysis...';
  roadmapEl.innerHTML = '';
}

function setStatus(message, isError = false, isSuccess = false) {
  statusEl.textContent = message;
  statusEl.style.color = isError ? 'var(--error)' : isSuccess ? 'var(--success)' : 'var(--muted)';
}

function setButtonLoading(loading) {
  if (loading) {
    analyzeBtn.disabled = true;
    analyzeBtn.textContent = 'Analyzing...';
  } else {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = 'Analyze';
  }
}

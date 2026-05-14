const API_KEY = typeof CONFIG !== 'undefined' ? CONFIG.GROQ_API_KEY : "";

const btnAnalyze = document.getElementById('btn-analyze');
const loading = document.getElementById('loading');
const mainUi = document.getElementById('main-ui');
const storyContent = document.getElementById('story-content');
const chatMessages = document.getElementById('chat-messages');
const chatInput = document.getElementById('chat-input');
const btnChatSend = document.getElementById('btn-chat-send');
const btnGenDeck = document.getElementById('btn-gen-deck');
const deckStatus = document.getElementById('deck-status');
const btnDownloadDeck = document.getElementById('btn-download-deck');
const btnPlay = document.getElementById('btn-play');
const btnPause = document.getElementById('btn-pause');
const btnResume = document.getElementById('btn-resume');
const btnStop = document.getElementById('btn-stop');
const btnCopyMd = document.getElementById('btn-copy-md');
const btnDownloadMd = document.getElementById('btn-download-md');
const btnDownloadJson = document.getElementById('btn-download-json');
const faqContainer = document.getElementById('summary-faq');
const nextStepsContainer = document.getElementById('summary-next-steps');
const treeContainer = document.getElementById('file-tree');
const hotspotsContainer = document.getElementById('hotspots');
const treeFilter = document.getElementById('tree-filter');
const treeCount = document.getElementById('tree-count');
const treeStatus = document.getElementById('tree-status');
const depStatus = document.getElementById('dep-status');
const depMapContainer = document.getElementById('dep-map');
const depGraphContainer = document.getElementById('dep-graph');
const entryPointsContainer = document.getElementById('entry-points');
const depHubsContainer = document.getElementById('dep-hubs');
const depViewList = document.getElementById('dep-view-list');
const depViewGraph = document.getElementById('dep-view-graph');
const chatBubble = document.getElementById('chat-bubble');
const chatWindow = document.getElementById('chat-window');
const closeChat = document.getElementById('close-chat');
const deckThumbs = document.getElementById('deck-thumbs');
const btnRegenerateDeck = document.getElementById('btn-regenerate-deck');
const toast = document.getElementById('toast');

let repoContext = "";
let deckData = [];
let currentSlide = 0;
let storyText = "";
let charts = {};
let activeUtterance = null;
let statsCache = null;
let lastRepoName = 'uncode-repo';
let summaryData = null;
let treeCache = null;
let fileListCache = [];
let depGraphCache = null;
let graphLayoutCache = null;

chatBubble.addEventListener('click', () => {
    chatWindow.style.display = chatWindow.style.display === 'flex' ? 'none' : 'flex';
    if (chatWindow.style.display === 'flex') {
        chatWindow.style.height = window.innerWidth < 700 ? '82vh' : '75vh';
        chatWindow.style.width = window.innerWidth < 700 ? 'auto' : '600px';
    }
});

closeChat.addEventListener('click', () => {
    chatWindow.style.display = 'none';
});

window.speechSynthesis.onvoiceschanged = () => {
    console.log("Voices loaded");
};

btnAnalyze.addEventListener('click', async () => {
    const url = document.getElementById('repo-url').value.trim();
    if (!url) return;

    if (!API_KEY) {
        alert("API Key missing! Please set it in config.js");
        return;
    }

    loading.style.display = 'block';
    mainUi.style.display = 'none';
    
    try {
        const repoPath = parseUrl(url);
        const data = await fetchRepo(repoPath);
        repoContext = data.context;
        statsCache = data.stats;
        lastRepoName = repoPath.split('/')[1] || 'uncode-repo';
        
        document.getElementById('stat-files').innerText = data.stats.total;
        renderDna(data.stats.languages, data.stats.total);
        renderCharts(data.stats);

        const aiResponse = await getAiResponse(`Analyze this codebase and explain it in detail (approx 300 words). Use a warm, story-telling tone. Use zero technical jargon. Break it into what it is, how it works, and why it's cool. Context:\n${repoContext}`);
        const extrasResponse = await getAiResponse(`Create FAQ and next steps for this repo. Format exactly as JSON: {"faq":[{"q":"...","a":"..."}],"nextSteps":["..."]}. Provide 5-8 FAQ items and 3-6 next steps. Keep answers short and actionable. Context:\n${repoContext}`);
        
        storyText = aiResponse.replace(/\*\*/g, '').replace(/__/g, '').replace(/#/g, '');
        renderSummary(aiResponse);
        summaryData = parseSummaryExtras(extrasResponse);
        renderSummaryExtras(summaryData);

        setTreeStatus('Building file tree...');
        const treeData = await fetchRepoTree(repoPath);
        fileListCache = treeData.files;
        treeCache = treeData.tree;
        renderFileTree(treeCache);
        renderHotspots(fileListCache);
        setTreeStatus('File tree ready.');

        setDepStatus('Scanning dependencies...');
        depGraphCache = await buildDependencyGraph(repoPath, fileListCache);
        renderDependencyMap(depGraphCache);
        setDepStatus('Dependency map ready.');
        renderDependencyGraph(depGraphCache);

        mainUi.style.display = 'block';
    } catch (e) {
        alert("FAILED TO FETCH REPO: " + e.message);
        console.error(e);
        setTreeStatus('File tree failed.');
    } finally {
        loading.style.display = 'none';
    }
});

function parseUrl(url) {
    const clean = url.replace(/\/$/, "").replace(/\.git$/, "");
    const path = new URL(clean.includes('http') ? clean : `https://${clean}`).pathname;
    const parts = path.split('/').filter(p => p);
    return `${parts[0]}/${parts[1]}`;
}

async function fetchRepo(path) {
    const res = await fetch(`https://api.github.com/repos/${path}/contents/`);
    if (!res.ok) throw new Error(`GitHub API Error: ${res.status}`);
    const contents = await res.json();
    
    const langs = {};
    const types = { 'Source': 0, 'Styles': 0, 'Configs': 0, 'Docs': 0, 'Other': 0 };
    let total = 0;

    contents.forEach(f => {
        if (f.type === 'file') {
            const ext = f.name.split('.').pop().toLowerCase();
            const upperExt = ext.toUpperCase();
            langs[upperExt] = (langs[upperExt] || 0) + 1;
            total++;

            if (['js', 'py', 'ts', 'go', 'rs', 'cpp', 'java', 'c', 'php', 'rb'].includes(ext)) types['Source']++;
            else if (['css', 'scss', 'less', 'html'].includes(ext)) types['Styles']++;
            else if (['json', 'yaml', 'yml', 'toml', 'xml'].includes(ext)) types['Configs']++;
            else if (['md', 'txt', 'pdf'].includes(ext)) types['Docs']++;
            else types['Other']++;
        }
    });

    const readme = contents.find(f => f.name.toLowerCase().includes('readme'));
    const samples = contents.filter(f => f.type === 'file' && /\.(js|py|ts|go|rs|cpp|java)$/.test(f.name)).slice(0, 4);
    
    let ctx = "";
    for (const f of (readme ? [readme, ...samples] : samples)) {
        try {
            const fr = await fetch(f.download_url);
            ctx += `\nFILE: ${f.name}\n${(await fr.text()).substring(0, 1500)}`;
        } catch (e) {
            console.warn(`Could not fetch file: ${f.name}`);
        }
    }

    return { context: ctx, stats: { languages: langs, types, total } };
}

function renderDna(langs, total) {
    const list = document.getElementById('stats-lang-list');
    list.innerHTML = '';
    const entries = Object.entries(langs).sort((a, b) => b[1] - a[1]);
    if (entries.length > 0) {
        document.getElementById('stat-top-lang').innerText = entries[0][0];
    }

    entries.forEach(([lang, count]) => {
        const percentage = Math.round((count / total) * 100);
        const row = document.createElement('div');
        row.className = 'stats-lang-row';

        const name = document.createElement('div');
        name.className = 'stats-lang-name';
        name.innerText = lang;

        const fileCount = document.createElement('div');
        fileCount.className = 'stats-lang-count';
        fileCount.innerText = `${count} files`;

        const percent = document.createElement('div');
        percent.className = 'stats-lang-percent';
        percent.innerText = `${percentage}%`;

        row.appendChild(name);
        row.appendChild(fileCount);
        row.appendChild(percent);
        list.appendChild(row);
    });
}

function renderCharts(stats) {
    if (charts.lang) charts.lang.destroy();
    if (charts.type) charts.type.destroy();

    const langCtx = document.getElementById('langChart').getContext('2d');
    const typeCtx = document.getElementById('typeChart').getContext('2d');

    const langLabels = Object.keys(stats.languages);
    const langData = Object.values(stats.languages);

    charts.lang = new Chart(langCtx, {
        type: 'pie',
        data: {
            labels: langLabels,
            datasets: [{
                data: langData,
                backgroundColor: ['#B6EADA', '#FFDD83', '#FFB1B1', '#C3B1E1', '#E2E8F0', '#CBD5E1', '#94A3B8'],
                borderColor: '#000',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: { display: true, text: 'LANGUAGES', color: '#000', font: { size: 14, family: 'Space Grotesk' } },
                legend: { position: 'bottom', labels: { color: '#000', font: { family: 'Space Grotesk', size: 10 } } }
            }
        }
    });

    charts.type = new Chart(typeCtx, {
        type: 'bar',
        data: {
            labels: Object.keys(stats.types),
            datasets: [{
                label: 'File Counts',
                data: Object.values(stats.types),
                backgroundColor: '#FFDD83',
                borderColor: '#000',
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: { beginAtZero: true, ticks: { color: '#000', font: { family: 'Space Grotesk', size: 10 } } },
                x: { ticks: { color: '#000', font: { family: 'Space Grotesk', size: 10 } } }
            },
            plugins: {
                title: { display: true, text: 'FILE TYPES', color: '#000', font: { size: 14, family: 'Space Grotesk' } },
                legend: { display: false }
            }
        }
    });
}

async function getAiResponse(prompt) {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { 
            "Authorization": `Bearer ${API_KEY}`, 
            "Content-Type": "application/json" 
        },
        body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [{ role: "user", content: prompt }]
        })
    });
    if (!res.ok) throw new Error("Groq API Error");
    const data = await res.json();
    return data.choices[0].message.content;
}

btnPlay.addEventListener('click', () => {
    window.speechSynthesis.cancel(); 
    
    const utterance = new SpeechSynthesisUtterance(storyText);
    utterance.rate = 0.85;
    utterance.pitch = 1.1;
    utterance.volume = 1;
    
    const voices = window.speechSynthesis.getVoices();
    
    const neuralVoice = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Neural') || v.name.includes('Natural')));
    const googleVoice = voices.find(v => v.lang.startsWith('en') && v.name.includes('Google'));
    const samanthaVoice = voices.find(v => v.name.includes('Samantha'));
    const genericEnglish = voices.find(v => v.lang.startsWith('en'));

    utterance.voice = neuralVoice || googleVoice || samanthaVoice || genericEnglish;
    activeUtterance = utterance;

    window.speechSynthesis.speak(utterance);
});

btnPause.addEventListener('click', () => {
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
    }
});

btnResume.addEventListener('click', () => {
    if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
    }
});


if (btnCopyMd) {
    btnCopyMd.addEventListener('click', async () => {
        if (!summaryData) return;
        try {
            await navigator.clipboard.writeText(buildSummaryMarkdown(summaryData));
            setDeckStatus('Markdown copied.');
            showToast('Markdown copied');
        } catch (e) {
            console.error(e);
            setDeckStatus('Copy failed.');
            showToast('Copy failed');
        }
    });
}

if (btnDownloadMd) {
    btnDownloadMd.addEventListener('click', () => {
        if (!summaryData) return;
        const md = buildSummaryMarkdown(summaryData);
        const blob = new Blob([md], { type: 'text/markdown' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${getRepoNameFromContext()}-summary.md`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(link.href);
        setDeckStatus('Markdown downloaded.');
        showToast('Markdown downloaded');
    });
}

if (btnDownloadJson) {
    btnDownloadJson.addEventListener('click', () => {
        if (!summaryData) return;
        const json = buildSummaryJson(summaryData);
        const blob = new Blob([json], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${getRepoNameFromContext()}-summary.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(link.href);
        showToast('Summary JSON downloaded');
    });
}

btnStop.addEventListener('click', () => {
    window.speechSynthesis.cancel();
    activeUtterance = null;
});

btnChatSend.addEventListener('click', async () => {
    const q = chatInput.value.trim();
    if (!q) return;
    
    const userMsg = document.createElement('div');
    userMsg.className = 'chat-msg';
    userMsg.classList.add('user');
    userMsg.innerText = "YOU: " + q;
    chatMessages.appendChild(userMsg);
    chatInput.value = "";

    try {
        const ans = await getAiResponse(`Answer this question about the repo in 3-5 concise bullets. Max 120 words total. Avoid long paragraphs. Question: ${q}. Context: ${repoContext}`);
        const botMsg = document.createElement('div');
        botMsg.className = 'chat-msg';
        botMsg.classList.add('bot');
        botMsg.innerHTML = marked.parse(trimChatResponse(ans));
        chatMessages.appendChild(botMsg);
    } catch (e) {
        const errMsg = document.createElement('div');
        errMsg.className = 'chat-msg';
        errMsg.style.color = 'red';
        errMsg.innerText = "BOT: SORRY, I FAILED TO THINK.";
        chatMessages.appendChild(errMsg);
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;
});

btnGenDeck.addEventListener('click', async () => {
    if (!repoContext) {
        alert('Please analyze a repo first.');
        return;
    }

    setDeckStatus('Building preview...');
    document.getElementById('deck-overlay').style.display = 'flex';

    try {
        const deckRes = await getAiResponse(`Create a clean corporate 6-slide presentation deck for this repo. Format exactly as a JSON array: [{"title": "...", "body": ["...", "...", "..."]}, ...]. Slides: 1. Project Name and one-line tagline, 2. The Problem, 3. The Solution, 4. How it works (3 steps), 5. Stats and insights (short bullets), 6. Summary and impact. Use 3-5 bullet points per slide. Keep bullets short (6-10 words). Avoid paragraphs. Context:\n${repoContext}`);

        const start = deckRes.indexOf('[');
        const end = deckRes.lastIndexOf(']') + 1;
        const jsonStr = deckRes.substring(start, end);
        deckData = enforceSixSlides(normalizeSlides(JSON.parse(jsonStr)));
        deckData = deckData.map((slide, idx) => enrichSlide(slide, idx, statsCache));
        renderPreviewDeck(deckData, getChartImages());
        setDeckStatus('Preview ready.');
        showSlide(0);
    } catch (e) {
        console.error(e);
        setDeckStatus('Failed to generate preview.');
        alert('Deck Preview Error. Try again.');
    }
});

if (btnRegenerateDeck) {
    btnRegenerateDeck.addEventListener('click', async () => {
        if (!repoContext) return;
        await regenerateDeck();
    });
}

function showSlide(idx) {
    currentSlide = idx;
    const slide = deckData[idx];
    const target = document.getElementById('active-slide');
    if (target && slide && slide.previewHtml) {
        target.innerHTML = slide.previewHtml;
        updatePreviewFooter(idx, deckData.length);
        updateThumbs(idx);
    }
}

window.changeSlide = (dir) => {
    const next = currentSlide + dir;
    if (next >= 0 && next < deckData.length) showSlide(next);
}

window.closeDeck = () => { 
    document.getElementById('deck-overlay').style.display = 'none'; 
}

function showToast(message) {
    if (!toast) return;
    toast.innerText = message;
    toast.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
        toast.classList.remove('show');
    }, 1500);
}

function setDeckStatus(text) {
    if (deckStatus) deckStatus.innerText = text;
}

function setTreeStatus(text) {
    if (treeStatus) treeStatus.innerText = text;
}

function setDepStatus(text) {
    if (depStatus) depStatus.innerText = text;
}

function getFileTypeLabel(path) {
    if (!path) return '';
    const ext = path.split('.').pop().toLowerCase();
    if (!ext || ext === path.toLowerCase()) return '';
    return ext.toUpperCase();
}

depViewList.addEventListener('click', () => {
    if (depMapContainer) depMapContainer.style.display = 'grid';
    if (depGraphContainer) depGraphContainer.style.display = 'none';
});

depViewGraph.addEventListener('click', () => {
    if (depMapContainer) depMapContainer.style.display = 'none';
    if (depGraphContainer) depGraphContainer.style.display = 'block';
    if (depGraphContainer) depGraphContainer.dataset.locked = '';
    if (depGraphCache) renderDependencyGraph(depGraphCache);
});

function getChartImages() {
    const langCanvas = document.getElementById('langChart');
    const typeCanvas = document.getElementById('typeChart');
    return {
        languages: langCanvas ? langCanvas.toDataURL('image/png', 1.0) : null,
        types: typeCanvas ? typeCanvas.toDataURL('image/png', 1.0) : null
    };
}

function getRepoNameFromContext() {
    return lastRepoName || 'uncode-repo';
}

async function regenerateDeck() {
    setDeckStatus('Regenerating preview...');
    try {
        const deckRes = await getAiResponse(`Create a clean corporate 6-slide presentation deck for this repo. Format exactly as a JSON array: [{"title": "...", "body": ["...", "...", "..."]}, ...]. Slides: 1. Project Name and one-line tagline, 2. The Problem, 3. The Solution, 4. How it works (3 steps), 5. Stats and insights (short bullets), 6. Summary and impact. Use 3-5 bullet points per slide. Keep bullets short (6-10 words). Avoid paragraphs. Context:\n${repoContext}`);
        const start = deckRes.indexOf('[');
        const end = deckRes.lastIndexOf(']') + 1;
        const jsonStr = deckRes.substring(start, end);
        deckData = enforceSixSlides(normalizeSlides(JSON.parse(jsonStr)));
        deckData = deckData.map((slide, idx) => enrichSlide(slide, idx, statsCache));
        renderPreviewDeck(deckData, getChartImages());
        showSlide(0);
        setDeckStatus('Preview ready.');
    } catch (e) {
        console.error(e);
        setDeckStatus('Failed to regenerate preview.');
        showToast('Regenerate failed');
    }
}

function renderDeckThumbs(total) {
    if (!deckThumbs) return;
    deckThumbs.innerHTML = '';
    for (let i = 0; i < total; i++) {
        const btn = document.createElement('button');
        btn.className = 'deck-thumb';
        btn.innerText = `${i + 1}`;
        btn.addEventListener('click', () => showSlide(i));
        deckThumbs.appendChild(btn);
    }
    updateThumbs(currentSlide);
}

function updateThumbs(activeIdx) {
    if (!deckThumbs) return;
    const thumbs = deckThumbs.querySelectorAll('.deck-thumb');
    thumbs.forEach((thumb, idx) => {
        thumb.classList.toggle('active', idx === activeIdx);
    });
}

async function fetchRepoTree(repoPath) {
    const repoRes = await fetch(`https://api.github.com/repos/${repoPath}`);
    if (!repoRes.ok) throw new Error('GitHub repo error');
    const repoData = await repoRes.json();
    const defaultBranch = repoData.default_branch || 'main';

    const branchRes = await fetch(`https://api.github.com/repos/${repoPath}/branches/${defaultBranch}`);
    if (!branchRes.ok) throw new Error('GitHub branch error');
    const branchData = await branchRes.json();
    const sha = branchData.commit.sha;

    const treeRes = await fetch(`https://api.github.com/repos/${repoPath}/git/trees/${sha}?recursive=1`);
    if (!treeRes.ok) throw new Error('GitHub tree error');
    const treeData = await treeRes.json();
    const files = (treeData.tree || [])
        .filter((node) => node.type === 'blob')
        .slice(0, 2000)
        .map((node) => ({
            path: node.path,
            size: node.size || 0,
            ext: node.path.includes('.') ? node.path.split('.').pop().toLowerCase() : ''
        }));

    return { files, tree: buildTree(files) };
}

async function buildDependencyGraph(repoPath, files) {
    const allowedExt = ['js', 'ts', 'tsx', 'jsx', 'html', 'css'];
    const filtered = files.filter((f) => allowedExt.includes(f.ext)).slice(0, 300);

    const dependencies = new Map();
    const entryPoints = new Set();

    const packageFile = files.find((f) => f.path.endsWith('package.json'));
    if (packageFile) {
        try {
            const res = await fetch(`https://raw.githubusercontent.com/${repoPath}/HEAD/${packageFile.path}`);
            if (res.ok) {
                const pkg = await res.json();
                ['main', 'module', 'browser'].forEach((key) => {
                    if (pkg[key]) entryPoints.add(normalizePath(pkg[key]));
                });
                if (pkg.exports && typeof pkg.exports === 'string') {
                    entryPoints.add(normalizePath(pkg.exports));
                }
            }
        } catch (e) {
            console.warn('Package.json parse failed');
        }
    }

    const entryCandidates = [
        'src/index.js', 'src/index.ts', 'src/index.tsx', 'src/main.ts', 'src/main.js',
        'src/app.ts', 'src/app.js', 'index.js', 'index.ts', 'app.js', 'server.js',
        'public/index.html'
    ];
    entryCandidates.forEach((p) => entryPoints.add(p));

    for (const file of filtered) {
        try {
            const res = await fetch(`https://raw.githubusercontent.com/${repoPath}/HEAD/${file.path}`);
            if (!res.ok) continue;
            const text = await res.text();
            const deps = extractDependencies(text, file.path);
            dependencies.set(file.path, deps);
        } catch (e) {
            console.warn('Dependency parse failed', file.path);
        }
    }

    const cleanedEntries = [...entryPoints].filter((p) => fileExists(files, p));
    const inDegree = new Map();
    dependencies.forEach((deps) => {
        deps.forEach((dep) => {
            inDegree.set(dep, (inDegree.get(dep) || 0) + 1);
        });
    });

    const hubs = [...inDegree.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([path, count]) => ({ path, count }));

    return { dependencies, entryPoints: cleanedEntries, hubs };
}

function extractDependencies(text, filePath) {
    const deps = new Set();
    const dir = filePath.split('/').slice(0, -1).join('/');

    const importRegex = /import\s+[^'\"]*['\"]([^'\"]+)['\"]/g;
    const requireRegex = /require\(\s*['\"]([^'\"]+)['\"]\s*\)/g;
    const dynamicImportRegex = /import\(\s*['\"]([^'\"]+)['\"]\s*\)/g;
    const cssImportRegex = /@import\s+['\"]([^'\"]+)['\"]/g;
    const htmlScriptRegex = /<script[^>]*src=['\"]([^'\"]+)['\"]/g;
    const htmlLinkRegex = /<link[^>]*href=['\"]([^'\"]+)['\"]/g;

    [importRegex, requireRegex, dynamicImportRegex, cssImportRegex, htmlScriptRegex, htmlLinkRegex].forEach((regex) => {
        let match;
        while ((match = regex.exec(text)) !== null) {
            const dep = match[1];
            if (dep.startsWith('http') || dep.startsWith('//')) return;
            const resolved = resolveRelativePath(dir, dep);
            if (resolved) deps.add(resolved);
        }
    });

    return [...deps];
}

function resolveRelativePath(baseDir, dep) {
    if (!dep) return null;
    if (dep.startsWith('.')) {
        const combined = normalizePath(`${baseDir}/${dep}`);
        return combined;
    }
    if (dep.startsWith('/')) {
        return dep.replace(/^\//, '');
    }
    return null;
}

function normalizePath(path) {
    const parts = [];
    path.split('/').forEach((part) => {
        if (!part || part === '.') return;
        if (part === '..') parts.pop();
        else parts.push(part);
    });
    return parts.join('/');
}

function fileExists(files, path) {
    return files.some((f) => f.path === path);
}

function renderDependencyMap(graph) {
    if (!graph || !depMapContainer) return;
    depMapContainer.innerHTML = '';
    const entries = graph.entryPoints || [];

    const sortedDeps = [...graph.dependencies.entries()]
        .sort((a, b) => (b[1]?.length || 0) - (a[1]?.length || 0))
        .slice(0, 10);

    if (!sortedDeps.length) {
        depMapContainer.innerText = 'No dependencies found.';
    } else {
        sortedDeps.forEach(([file, deps]) => {
            const item = document.createElement('div');
            item.className = 'dep-item';
        item.innerHTML = `
            <div class="dep-title" title="${escapeHtml(file)}">${file}</div>
            <div class="dep-badges">
                ${entries.includes(file) ? '<span class="dep-badge entry">Entry</span>' : ''}
                <span class="dep-badge">${deps.length} deps</span>
            </div>
            <ul>
                ${deps.slice(0, 5).map((d) => `<li>${d}</li>`).join('')}
            </ul>
        `;
            depMapContainer.appendChild(item);
        });
    }

    renderEntryPoints(entries);
    renderDepHubs(graph.hubs || []);
}

function renderEntryPoints(entries) {
    if (!entryPointsContainer) return;
    entryPointsContainer.innerHTML = '';
    if (!entries.length) {
        entryPointsContainer.innerText = 'No entry points found.';
        return;
    }
    entries.slice(0, 8).forEach((entry) => {
        const item = document.createElement('div');
        item.className = 'dep-item';
        const type = getFileTypeLabel(entry);
        item.innerHTML = `
            <div class="dep-title-row">
                <div class="dep-title" title="${escapeHtml(entry)}">${entry}</div>
                <div class="dep-badges">
                    ${type ? `<span class="dep-badge type">${type}</span>` : ''}
                    <span class="dep-badge entry">Entry</span>
                </div>
            </div>
        `;
        entryPointsContainer.appendChild(item);
    });
}

function renderDepHubs(hubs) {
    if (!depHubsContainer) return;
    depHubsContainer.innerHTML = '';
    if (!hubs.length) {
        depHubsContainer.innerText = 'No hubs found.';
        return;
    }
    hubs.forEach((hub) => {
        const item = document.createElement('div');
        item.className = 'dep-item';
        const type = getFileTypeLabel(hub.path);
        item.innerHTML = `
            <div class="dep-title" title="${escapeHtml(hub.path)}">${hub.path}</div>
            <div class="dep-badges">
                ${type ? `<span class="dep-badge type">${type}</span>` : ''}
                <span class="dep-badge hub">Hub</span>
                <span class="dep-badge">${hub.count} refs</span>
            </div>
        `;
        depHubsContainer.appendChild(item);
    });
}

function renderDependencyGraph(graph) {
    if (!depGraphContainer || !graph) return;
    depGraphContainer.innerHTML = '';
    depGraphContainer.dataset.locked = '';

    const entries = new Set(graph.entryPoints || []);
    const hubs = new Set((graph.hubs || []).map((h) => h.path));

    const nodes = new Map();
    const edges = [];

    const ranked = [...graph.dependencies.entries()]
        .sort((a, b) => (b[1]?.length || 0) - (a[1]?.length || 0))
        .slice(0, 40);

    ranked.forEach(([file, deps]) => {
        nodes.set(file, { id: file });
        deps.slice(0, 5).forEach((dep) => {
            nodes.set(dep, { id: dep });
            edges.push({ source: file, target: dep });
        });
    });

    const nodeList = [...nodes.values()];
    if (!nodeList.length) {
        depGraphContainer.innerText = 'No graph data available.';
        return;
    }

    const width = depGraphContainer.clientWidth;
    const height = depGraphContainer.clientHeight;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.style.opacity = '0';
    svg.style.transform = 'scale(0.98)';
    svg.style.transition = 'opacity 0.3s ease, transform 0.3s ease';

    const positions = computeGraphLayout(nodeList.length, width, height);
    const positionMap = new Map();
    nodeList.forEach((node, idx) => {
        positionMap.set(node.id, positions[idx]);
    });

    const edgeEls = [];
    edges.forEach((edge) => {
        const source = positionMap.get(edge.source);
        const target = positionMap.get(edge.target);
        if (!source || !target) return;
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', source.x);
        line.setAttribute('y1', source.y);
        line.setAttribute('x2', target.x);
        line.setAttribute('y2', target.y);
        line.setAttribute('stroke', '#94a3b8');
        line.setAttribute('stroke-width', '1');
        line.dataset.source = edge.source;
        line.dataset.target = edge.target;
        edgeEls.push(line);
        svg.appendChild(line);
    });

    const nodeEls = new Map();
    nodeList.forEach((node) => {
        const pos = positionMap.get(node.id);
        if (!pos) return;
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        const isEntry = entries.has(node.id);
        const isHub = hubs.has(node.id);
        const radius = isEntry ? 8 : isHub ? 7 : 5;
        const color = isEntry ? '#10b981' : isHub ? '#facc15' : '#1f2937';

        circle.setAttribute('cx', pos.x);
        circle.setAttribute('cy', pos.y);
        circle.setAttribute('r', radius);
        circle.setAttribute('fill', color);
        circle.setAttribute('stroke', '#000');
        circle.setAttribute('stroke-width', '1');
        circle.dataset.id = node.id;

        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = node.id;
        circle.appendChild(title);
        svg.appendChild(circle);
        nodeEls.set(node.id, circle);
    });

    const legend = document.createElement('div');
    legend.className = 'dep-legend';
    legend.innerHTML = `
        <div class="dep-legend-item"><span class="dep-legend-dot" style="background:#10b981"></span>Entry</div>
        <div class="dep-legend-item"><span class="dep-legend-dot" style="background:#facc15"></span>Hub</div>
        <div class="dep-legend-item"><span class="dep-legend-dot" style="background:#1f2937"></span>File</div>
    `;

    depGraphContainer.appendChild(svg);
    depGraphContainer.appendChild(legend);
    requestAnimationFrame(() => {
        svg.style.opacity = '1';
        svg.style.transform = 'scale(1)';
    });

    depGraphContainer.onclick = (event) => {
        if (event.target === depGraphContainer || event.target === svg) {
            depGraphContainer.dataset.locked = '';
            clearGraphHighlight(nodeEls, edgeEls);
        }
    };

    nodeEls.forEach((circle, id) => {
        circle.addEventListener('mouseenter', () => {
            highlightGraphNode(id, nodeEls, edgeEls);
        });
        circle.addEventListener('mouseleave', () => {
            clearGraphHighlight(nodeEls, edgeEls);
        });
        circle.addEventListener('click', () => {
            highlightGraphNode(id, nodeEls, edgeEls, true);
        });
    });
}

function computeGraphLayout(count, width, height) {
    const positions = [];
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) * 0.35;

    for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        positions.push({
            x: centerX + Math.cos(angle) * radius + (Math.random() - 0.5) * 40,
            y: centerY + Math.sin(angle) * radius + (Math.random() - 0.5) * 40
        });
    }

    return positions;
}

function highlightGraphNode(id, nodeEls, edgeEls, persist = false) {
    if (!persist && depGraphContainer && depGraphContainer.dataset.locked) return;
    edgeEls.forEach((edge) => {
        const active = edge.dataset.source === id || edge.dataset.target === id;
        edge.setAttribute('stroke', active ? '#1f2937' : '#cbd5f5');
        edge.setAttribute('stroke-width', active ? '2' : '1');
    });
    nodeEls.forEach((circle, key) => {
        const active = key === id;
        circle.setAttribute('opacity', active ? '1' : '0.45');
    });
    if (persist) {
        depGraphContainer.dataset.locked = id;
    }
}

function clearGraphHighlight(nodeEls, edgeEls) {
    if (depGraphContainer && depGraphContainer.dataset.locked) return;
    edgeEls.forEach((edge) => {
        edge.setAttribute('stroke', '#94a3b8');
        edge.setAttribute('stroke-width', '1');
    });
    nodeEls.forEach((circle) => {
        circle.setAttribute('opacity', '1');
    });
}

function buildTree(files) {
    const root = { name: 'root', children: {}, files: [] };
    files.forEach((file) => {
        const parts = file.path.split('/');
        let current = root;
        parts.forEach((part, index) => {
            const isFile = index === parts.length - 1;
            if (isFile) {
                current.files.push({ ...file, name: part });
            } else {
                if (!current.children[part]) {
                    current.children[part] = { name: part, children: {}, files: [] };
                }
                current = current.children[part];
            }
        });
    });
    return root;
}

function renderFileTree(tree) {
    if (!treeContainer) return;
    treeContainer.innerHTML = '';
    const rootEl = document.createElement('div');
    Object.values(tree.children).forEach((child) => {
        rootEl.appendChild(renderTreeNode(child));
    });
    treeContainer.appendChild(rootEl);
    updateTreeCount();
}

function renderTreeNode(node) {
    const wrapper = document.createElement('div');

    const header = document.createElement('div');
    header.className = 'tree-item';
    header.innerHTML = `<span>📁</span><span class="tree-label">${node.name}</span>`;

    const childrenContainer = document.createElement('div');
    childrenContainer.className = 'tree-children';
    childrenContainer.style.display = 'none';

    header.addEventListener('click', () => {
        childrenContainer.style.display = childrenContainer.style.display === 'none' ? 'block' : 'none';
    });

    const sortedFolders = Object.values(node.children).sort((a, b) => a.name.localeCompare(b.name));
    const sortedFiles = node.files.sort((a, b) => a.name.localeCompare(b.name));

    sortedFolders.forEach((child) => {
        childrenContainer.appendChild(renderTreeNode(child));
    });

    sortedFiles.forEach((file) => {
        const fileRow = document.createElement('div');
        fileRow.className = 'tree-item';
        fileRow.dataset.path = file.path;
        const sizeLabel = formatFileSize(file.size);
        const extLabel = file.ext ? file.ext.toUpperCase() : 'FILE';
        fileRow.innerHTML = `
            <span>📄</span>
            <span class="tree-label">${file.name}</span>
            <span class="tree-badge type">${extLabel}</span>
            <span class="tree-badge">${sizeLabel}</span>
        `;
        childrenContainer.appendChild(fileRow);
    });

    wrapper.appendChild(header);
    wrapper.appendChild(childrenContainer);
    return wrapper;
}

if (treeFilter) {
    treeFilter.addEventListener('input', () => {
        filterTree(treeFilter.value);
    });
}

function filterTree(query) {
    if (!treeContainer) return;
    const value = (query || '').trim().toLowerCase();
    const fileRows = treeContainer.querySelectorAll('.tree-item[data-path]');
    fileRows.forEach((row) => {
        const path = (row.dataset.path || '').toLowerCase();
        row.style.display = !value || path.includes(value) ? 'flex' : 'none';
    });
    const containers = treeContainer.querySelectorAll('.tree-children');
    containers.forEach((container) => {
        if (!value) {
            container.style.display = 'none';
            return;
        }
        const hasVisible = !!container.querySelector('.tree-item[data-path]:not([style*="display: none"])');
        container.style.display = hasVisible ? 'block' : 'none';
    });
    updateTreeCount(value);
}

function updateTreeCount(filterValue) {
    if (!treeCount) return;
    const total = treeContainer ? treeContainer.querySelectorAll('.tree-item[data-path]').length : 0;
    if (!filterValue) {
        treeCount.innerText = `${total} / ${total}`;
        return;
    }
    const visible = treeContainer ? treeContainer.querySelectorAll('.tree-item[data-path]:not([style*="display: none"])').length : 0;
    treeCount.innerText = `${visible} / ${total}`;
}

function renderHotspots(files) {
    if (!hotspotsContainer) return;
    hotspotsContainer.innerHTML = '';
    if (!files.length) {
        hotspotsContainer.innerText = 'No hotspots found.';
        return;
    }
    const topFiles = [...files].sort((a, b) => b.size - a.size).slice(0, 8);
    topFiles.forEach((file) => {
        const item = document.createElement('div');
        item.className = 'hotspot-item';
        item.innerHTML = `
            <div class="hotspot-title">${file.path}</div>
            <div class="hotspot-meta">
                <span class="hotspot-reason">Largest</span>
                <span class="hotspot-size">${formatFileSize(file.size)}</span>
                <span class="hotspot-type">${file.ext ? file.ext.toUpperCase() : 'FILE'}</span>
            </div>
        `;
        hotspotsContainer.appendChild(item);
    });
}

function formatFileSize(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
}

async function buildPptx(slides, chartImages) {
    const pptx = new PptxGenJS();
    pptx.author = 'uncode';
    pptx.company = 'uncode';
    pptx.layout = 'LAYOUT_WIDE';

    const theme = {
        headFontFace: 'Aptos Display',
        bodyFontFace: 'Aptos',
        lang: 'en-US'
    };
    pptx.theme = theme;

    const primary = '1F2937';
    const accent = '1E40AF';
    const light = 'F8FAFC';
    const text = '111827';

    const snapshot = getRepoSnapshot(statsCache);
    const statCards = getStatCards(statsCache);

    slides.forEach((s, i) => {
        const slide = pptx.addSlide();
        slide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 13.33,
            h: 7.5,
            fill: { color: light }
        });

        slide.addShape(pptx.ShapeType.rect, {
            x: 0,
            y: 0,
            w: 13.33,
            h: 0.6,
            fill: { color: accent }
        });

        const title = ensureText(s.title).trim();
        const bullets = normalizeBullets(s.body, 5);
        const trimmed = clampBullets(bullets, 5, statsCache, i);

        slide.addText(title, {
            x: 0.8,
            y: 0.9,
            w: 11.7,
            h: 0.8,
            fontFace: 'Aptos Display',
            fontSize: i === 0 ? 38 : 30,
            color: primary,
            bold: true
        });

        if (i === 0) {
            const subtitle = trimmed[0] || 'A focused, developer-first platform';
            const valueProps = trimmed.slice(1, 3);
            slide.addText(subtitle, {
                x: 0.8,
                y: 2.0,
                w: 11.7,
                h: 0.8,
                fontFace: 'Aptos',
                fontSize: 20,
                color: text
            });
            if (valueProps.length) {
                slide.addText(valueProps.map((b) => ({ text: b })), {
                    x: 0.8,
                    y: 3.0,
                    w: 6.2,
                    h: 2.2,
                    fontFace: 'Aptos',
                    fontSize: 18,
                    color: text,
                    bullet: { indent: 18 }
                });
            }
            if (snapshot.length) {
                slide.addShape(pptx.ShapeType.roundRect, {
                    x: 7.3,
                    y: 3.0,
                    w: 5.4,
                    h: 2.2,
                    fill: { color: 'F8FAFC' },
                    line: { color: primary, width: 1 }
                });
                slide.addText('Repo Snapshot', {
                    x: 7.5,
                    y: 3.2,
                    w: 5,
                    h: 0.3,
                    fontFace: 'Aptos',
                    fontSize: 10,
                    color: accent,
                    bold: true
                });
                slide.addText(snapshot.map((s) => ({ text: s })), {
                    x: 7.5,
                    y: 3.6,
                    w: 5,
                    h: 1.4,
                    fontFace: 'Aptos',
                    fontSize: 14,
                    color: text
                });
            }
        } else if (i === 4) {
            const leftX = 0.8;
            const leftW = 6.1;
            statCards.forEach((card, idx) => {
                slide.addShape(pptx.ShapeType.roundRect, {
                    x: leftX,
                    y: 2.0 + idx * 1.1,
                    w: leftW,
                    h: 0.9,
                    fill: { color: 'FFFFFF' },
                    line: { color: primary, width: 1 }
                });
                slide.addText(card.label, {
                    x: leftX + 0.2,
                    y: 2.05 + idx * 1.1,
                    w: leftW - 0.4,
                    h: 0.3,
                    fontFace: 'Aptos',
                    fontSize: 10,
                    color: '6B7280'
                });
                slide.addText(card.value, {
                    x: leftX + 0.2,
                    y: 2.35 + idx * 1.1,
                    w: leftW - 0.4,
                    h: 0.5,
                    fontFace: 'Aptos',
                    fontSize: 16,
                    color: text
                });
            });
            slide.addText(trimmed.map((b) => ({ text: b })), {
                x: leftX,
                y: 5.4,
                w: leftW,
                h: 1.6,
                fontFace: 'Aptos',
                fontSize: 16,
                color: text,
                bullet: { indent: 16 }
            });

            if (chartImages.languages) {
                slide.addImage({
                    data: chartImages.languages,
                    x: 7.2,
                    y: 2.0,
                    w: 5.2,
                    h: 2.5
                });
            }
            if (chartImages.types) {
                slide.addImage({
                    data: chartImages.types,
                    x: 7.2,
                    y: 4.7,
                    w: 5.2,
                    h: 2.5
                });
            }
        } else if (i === 5) {
            slide.addText(trimmed.map((b) => ({ text: b })), {
                x: 0.8,
                y: 2.0,
                w: 7.0,
                h: 4.8,
                fontFace: 'Aptos',
                fontSize: 18,
                color: text,
                bullet: { indent: 18 }
            });
            const impactItems = getRepoSnapshot(statsCache);
            slide.addShape(pptx.ShapeType.roundRect, {
                x: 8.2,
                y: 2.0,
                w: 4.3,
                h: 2.4,
                fill: { color: 'F8FAFC' },
                line: { color: primary, width: 1 }
            });
            slide.addText('Impact', {
                x: 8.4,
                y: 2.2,
                w: 4.0,
                h: 0.3,
                fontFace: 'Aptos',
                fontSize: 10,
                color: accent,
                bold: true
            });
            slide.addText(impactItems.map((item) => ({ text: item })), {
                x: 8.4,
                y: 2.6,
                w: 4.0,
                h: 1.6,
                fontFace: 'Aptos',
                fontSize: 12,
                color: text
            });
        } else {
            slide.addText(trimmed.map((b) => ({ text: b })), {
                x: 0.8,
                y: 2.0,
                w: 7.0,
                h: 4.8,
                fontFace: 'Aptos',
                fontSize: 18,
                color: text,
                bullet: { indent: 18 }
            });
            const callout = getCalloutForSlide(i, statsCache);
            if (callout) {
                slide.addShape(pptx.ShapeType.roundRect, {
                    x: 8.2,
                    y: 2.0,
                    w: 4.3,
                    h: 2.6,
                    fill: { color: 'F8FAFC' },
                    line: { color: primary, width: 1 }
                });
                slide.addText(callout.title, {
                    x: 8.4,
                    y: 2.2,
                    w: 4.0,
                    h: 0.3,
                    fontFace: 'Aptos',
                    fontSize: 10,
                    color: accent,
                    bold: true
                });
                slide.addText(callout.items.map((item) => ({ text: item })), {
                    x: 8.4,
                    y: 2.6,
                    w: 4.0,
                    h: 1.6,
                    fontFace: 'Aptos',
                    fontSize: 12,
                    color: text
                });
            }
        }

        slide.addText('uncode', {
            x: 0.8,
            y: 6.9,
            w: 4,
            h: 0.4,
            fontFace: 'Aptos',
            fontSize: 12,
            color: primary
        });
        slide.addText(`${i + 1}/${slides.length}`, {
            x: 11.8,
            y: 6.9,
            w: 1,
            h: 0.4,
            fontFace: 'Aptos',
            fontSize: 12,
            color: primary,
            align: 'right'
        });
    });

    const fileName = `${getRepoNameFromContext()}-deck.pptx`;
    await pptx.writeFile({ fileName });
}


btnDownloadDeck.addEventListener('click', async () => {
    if (!deckData.length) return;
    setDeckStatus('Packaging PPTX...');
    try {
        await buildPptx(deckData, getChartImages());
        setDeckStatus('PPTX downloaded.');
    } catch (e) {
        console.error(e);
        setDeckStatus('Failed to download PPTX.');
        alert('Deck Download Error. Try again.');
    }
});

function enforceSixSlides(slides) {
    const defaults = [
        { title: 'Project Overview', body: [] },
        { title: 'The Problem', body: [] },
        { title: 'The Solution', body: [] },
        { title: 'How It Works', body: [] },
        { title: 'Stats and Insights', body: [] },
        { title: 'Summary and Impact', body: [] }
    ];
    const merged = defaults.map((d, i) => ({
        title: slides[i] && slides[i].title ? slides[i].title : d.title,
        body: slides[i] && slides[i].body ? slides[i].body : d.body
    }));
    return merged.slice(0, 6);
}

function enrichSlide(slide, idx, stats) {
    const title = slide.title || '';
    const bullets = normalizeBullets(slide.body, 5);
    const trimmed = clampBullets(bullets, 5, stats, idx);

    const snapshot = getRepoSnapshot(stats);
    const callout = getCalloutForSlide(idx, stats);

    const data = {
        title,
        bullets: trimmed,
        snapshot,
        callout,
        stats
    };

    return {
        ...slide,
        bullets: trimmed,
        previewHtml: renderPreviewHtml(idx, data)
    };
}

function normalizeBullets(body, max) {
    const lines = ensureText(body)
        .replace(/\r/g, '')
        .split('\n')
        .map((line) => line.replace(/^[-*]\s*/, '').trim())
        .filter((line) => line.length > 0);

    if (lines.length === 0) return [];
    const expanded = lines.flatMap((line) => splitLongSentence(line));
    return expanded.slice(0, max);
}

function splitLongSentence(line) {
    if (line.length <= 80) return [line];
    const parts = line.split(/,|;| and | but /i).map((part) => part.trim()).filter(Boolean);
    if (parts.length > 1) return parts;
    return [line];
}

function clampBullets(bullets, max, stats, idx) {
    const cleaned = bullets.map((b) => trimWords(b, 10)).filter(Boolean);
    const result = cleaned.slice(0, max);
    while (result.length < 3) {
        const fallback = getFallbackBullet(stats, idx, result.length);
        if (!fallback) break;
        result.push(fallback);
    }
    return result.slice(0, max);
}

function trimWords(text, maxWords) {
    const words = text.split(' ').filter(Boolean);
    if (words.length <= maxWords) return text;
    return `${words.slice(0, maxWords).join(' ')}...`;
}

function getFallbackBullet(stats, idx, pos) {
    const totalFiles = stats ? stats.total : null;
    const topLang = stats && stats.languages ? Object.entries(stats.languages).sort((a, b) => b[1] - a[1])[0] : null;
    const topLangLabel = topLang ? `${topLang[0]} focus` : 'Focused codebase';
    const totalLabel = totalFiles ? `${totalFiles} files organized` : 'Clear structure and flow';

    const map = {
        0: ['Fast onboarding for new developers', 'Clear product focus and scope', 'Built for maintainable growth'],
        1: ['Manual workflows slow down iteration', 'Hard to keep tools consistent', 'Fragmented experiences reduce productivity'],
        2: ['Unified workflow with predictable outcomes', 'Clean UI for faster tasks', 'Extensible foundation for growth'],
        3: ['Step-by-step flow with clear outputs', 'Automated checks and feedback loops', 'Reliable execution at each stage'],
        4: [totalLabel, topLangLabel, 'Balanced source and config footprint'],
        5: ['Clear value to end users', 'Ready for team adoption', 'Strong foundation for iteration']
    };
    const list = map[idx] || [];
    return list[pos] || list[0] || '';
}

function getRepoSnapshot(stats) {
    if (!stats) return [];
    const totalFiles = stats.total || 0;
    const topLang = stats.languages ? Object.entries(stats.languages).sort((a, b) => b[1] - a[1])[0] : null;
    const topLangLabel = topLang ? topLang[0] : 'N/A';
    const topLangPercent = topLang ? Math.round((topLang[1] / Math.max(totalFiles, 1)) * 100) : 0;
    return [
        `Total files: ${totalFiles}`,
        `Top language: ${topLangLabel} (${topLangPercent}%)`,
        `File types tracked: ${Object.keys(stats.types || {}).length}`
    ];
}

function getCalloutForSlide(idx, stats) {
    const callouts = {
        1: {
            title: 'Pain Points',
            items: ['Slow feedback loops', 'Scattered workflow', 'Low visibility on progress']
        },
        2: {
            title: 'Core Value',
            items: ['Unified experience', 'Fast iteration cycles', 'Developer-first UX']
        },
        3: {
            title: 'Flow',
            items: ['Input', 'Process', 'Outcome']
        },
        5: {
            title: 'Impact',
            items: getRepoSnapshot(stats)
        }
    };
    return callouts[idx] || null;
}

function renderPreviewDeck(slides, chartImages) {
    deckData = slides.map((slide, idx) => ({
        ...slide,
        previewHtml: renderPreviewHtml(idx, {
            title: slide.title,
            bullets: slide.bullets || [],
            snapshot: getRepoSnapshot(statsCache),
            callout: getCalloutForSlide(idx, statsCache),
            stats: statsCache,
            charts: chartImages
        }, chartImages)
    }));
    renderDeckThumbs(deckData.length);
}

function renderPreviewHtml(idx, data, chartImages = {}) {
    const title = data.title || '';
    const bullets = data.bullets || [];
    const snapshot = data.snapshot || [];
    const callout = data.callout;
    const totalSlides = deckData.length || 6;

    if (idx === 0) {
        const subtitle = bullets[0] || 'A focused, developer-first platform';
        const valueProps = bullets.slice(1, 3);
        return `
            <div class="ppt-slide">
                <div class="ppt-topbar"></div>
                <div>
                    <div class="ppt-title">${escapeHtml(title)}</div>
                    <div class="ppt-subtitle">${escapeHtml(subtitle)}</div>
                </div>
                <div class="ppt-grid-2">
                    <div>
                        <ul class="ppt-bullets">
                            ${valueProps.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
                        </ul>
                    </div>
                    <div class="ppt-callout">
                        <div class="ppt-callout-title">Repo Snapshot</div>
                        ${snapshot.map((s) => `<div>${escapeHtml(s)}</div>`).join('')}
                    </div>
                </div>
                ${renderPreviewFooter(idx, totalSlides)}
            </div>
        `;
    }

    if (idx === 4) {
        const charts = chartImages || {};
        const statCards = getStatCards(statsCache);
        return `
            <div class="ppt-slide">
                <div class="ppt-topbar"></div>
                <div class="ppt-title">${escapeHtml(title)}</div>
                <div class="ppt-grid-2">
                    <div class="ppt-stat-grid">
                        ${statCards.map((card) => `
                            <div class="ppt-stat-card">
                                <div class="ppt-stat-label">${escapeHtml(card.label)}</div>
                                <div class="ppt-stat-value">${escapeHtml(card.value)}</div>
                            </div>
                        `).join('')}
                        <ul class="ppt-bullets">
                            ${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
                        </ul>
                    </div>
                    <div class="ppt-chart-stack">
                        <div class="ppt-chart-box">
                            ${charts.languages ? `<img src="${charts.languages}" alt="Languages chart">` : '<span>Languages chart</span>'}
                        </div>
                        <div class="ppt-chart-box">
                            ${charts.types ? `<img src="${charts.types}" alt="File types chart">` : '<span>File types chart</span>'}
                        </div>
                    </div>
                </div>
                ${renderPreviewFooter(idx, totalSlides)}
            </div>
        `;
    }

    if (idx === 5) {
        const impact = callout || { title: 'Impact', items: snapshot };
        return `
            <div class="ppt-slide">
                <div class="ppt-topbar"></div>
                <div class="ppt-title">${escapeHtml(title)}</div>
                <div class="ppt-grid-2">
                    <ul class="ppt-bullets">
                        ${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
                    </ul>
                    <div class="ppt-callout">
                        <div class="ppt-callout-title">${escapeHtml(impact.title)}</div>
                        ${impact.items.map((s) => `<div>${escapeHtml(s)}</div>`).join('')}
                    </div>
                </div>
                ${renderPreviewFooter(idx, totalSlides)}
            </div>
        `;
    }

    const calloutHtml = callout ? `
        <div class="ppt-callout">
            <div class="ppt-callout-title">${escapeHtml(callout.title)}</div>
            ${callout.items.map((item) => `<div>${escapeHtml(item)}</div>`).join('')}
        </div>
    ` : '';

    return `
        <div class="ppt-slide">
            <div class="ppt-topbar"></div>
            <div class="ppt-title">${escapeHtml(title)}</div>
            <div class="ppt-grid-2">
                <ul class="ppt-bullets">
                    ${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}
                </ul>
                ${calloutHtml}
            </div>
            ${renderPreviewFooter(idx, totalSlides)}
        </div>
    `;
}

function renderPreviewFooter(idx, total) {
    return `
        <div class="ppt-footer">
            <span>uncode</span>
            <span>${idx + 1}/${total}</span>
        </div>
    `;
}

function updatePreviewFooter(idx, total) {
    const footer = document.querySelector('.ppt-footer');
    if (!footer) return;
    const parts = footer.querySelectorAll('span');
    if (parts && parts.length > 1) parts[1].innerText = `${idx + 1}/${total}`;
}

function getStatCards(stats) {
    if (!stats) return [];
    const totalFiles = stats.total || 0;
    const topLang = stats.languages ? Object.entries(stats.languages).sort((a, b) => b[1] - a[1])[0] : null;
    const topLangLabel = topLang ? topLang[0] : 'N/A';
    const topLangPercent = topLang ? Math.round((topLang[1] / Math.max(totalFiles, 1)) * 100) : 0;
    const topType = stats.types ? Object.entries(stats.types).sort((a, b) => b[1] - a[1])[0] : null;
    const topTypeLabel = topType ? topType[0] : 'N/A';

    return [
        { label: 'Total Files', value: `${totalFiles}` },
        { label: 'Top Language', value: `${topLangLabel} (${topLangPercent}%)` },
        { label: 'Top File Type', value: `${topTypeLabel}` }
    ];
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getChipClass(seed) {
    const chips = ['chip-mint', 'chip-yellow', 'chip-pink', 'chip-purple'];
    const text = ensureText(seed);
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
        hash = (hash + text.charCodeAt(i) * (i + 1)) % chips.length;
    }
    return chips[hash];
}

function trimChatResponse(text) {
    const plain = ensureText(text).replace(/\s+/g, ' ').trim();
    const words = plain.split(' ').filter(Boolean);
    if (words.length <= 120) return text;
    return `${words.slice(0, 120).join(' ')}...`;
}

function normalizeSlides(rawSlides) {
    if (!Array.isArray(rawSlides)) return [];
    return rawSlides.map((slide) => {
        const title = ensureText(slide && slide.title);
        const body = ensureText(slide && slide.body);
        return { title, body };
    });
}

function ensureText(value) {
    if (Array.isArray(value)) {
        return value.map((v) => ensureText(v)).join('\n');
    }
    if (value && typeof value === 'object') {
        if (typeof value.text === 'string') return value.text;
        return JSON.stringify(value);
    }
    if (typeof value === 'number') return String(value);
    return typeof value === 'string' ? value : '';
}

function renderSummary(aiResponse) {
    const html = marked.parse(aiResponse);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;

    const blocks = [];
    let current = null;

    Array.from(tmp.childNodes).forEach((node) => {
        if (node.nodeType === Node.ELEMENT_NODE && /^H[1-3]$/.test(node.tagName)) {
            if (current) blocks.push(current);
            current = { title: node.textContent.trim(), nodes: [] };
            return;
        }

        if (!current) {
            current = { title: 'Overview', nodes: [] };
        }
        current.nodes.push(node);
    });

    if (current) blocks.push(current);

    if (!blocks.length) {
        storyContent.innerHTML = html;
        return;
    }

    storyContent.innerHTML = '';
    blocks.forEach((block) => {
        const wrap = document.createElement('div');
        wrap.className = 'summary-block';

        const title = document.createElement('h3');
        title.innerText = block.title;
        wrap.appendChild(title);

        block.nodes.forEach((n) => wrap.appendChild(n));
        storyContent.appendChild(wrap);
    });
}

function parseSummaryExtras(text) {
    try {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}') + 1;
        if (start === -1 || end === -1) throw new Error('Invalid JSON');
        const jsonStr = text.substring(start, end);
        const parsed = JSON.parse(jsonStr);
        return {
            faq: Array.isArray(parsed.faq) ? parsed.faq : [],
            nextSteps: Array.isArray(parsed.nextSteps) ? parsed.nextSteps : []
        };
    } catch (e) {
        console.error(e);
        return { faq: [], nextSteps: [] };
    }
}

function renderSummaryExtras(data) {
    if (!data) return;
    if (faqContainer) {
        faqContainer.innerHTML = '';
        if (!data.faq.length) {
            faqContainer.innerText = 'No FAQ available.';
        } else {
            data.faq.forEach((item) => {
                const block = document.createElement('div');
                block.className = 'summary-block';

                const q = document.createElement('h3');
                q.className = 'faq-question';
                q.innerHTML = `<span class="color-chip ${getChipClass(item.q)}">${escapeHtml(item.q || 'Question')}</span>`;
                block.appendChild(q);

                const a = document.createElement('p');
                a.innerText = item.a || '';
                block.appendChild(a);

                faqContainer.appendChild(block);
            });
        }
    }

    if (nextStepsContainer) {
        nextStepsContainer.innerHTML = '';
        if (!data.nextSteps.length) {
            nextStepsContainer.innerText = 'No next steps available.';
        } else {
            const list = document.createElement('ul');
            data.nextSteps.forEach((step) => {
                const li = document.createElement('li');
                li.innerText = step;
                list.appendChild(li);
            });
            nextStepsContainer.appendChild(list);
        }
    }
}

function buildSummaryMarkdown(data) {
    const summaryText = storyText || '';
    const summaryBlocks = summaryText.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    const faq = data.faq || [];
    const nextSteps = data.nextSteps || [];

    const lines = [
        `# ${getRepoNameFromContext()} Summary`,
        '',
        '## Summary',
        ...summaryBlocks,
        '',
        '## FAQ',
        ...faq.map((item) => `- **${item.q || 'Question'}**: ${item.a || ''}`),
        '',
        '## Next Steps',
        ...nextSteps.map((step) => `- ${step}`)
    ];
    return lines.join('\n');
}

function buildSummaryJson(data) {
    const summaryText = storyText || '';
    const summaryBlocks = summaryText.split(/\n+/).map((line) => line.trim()).filter(Boolean);
    return JSON.stringify({
        repo: getRepoNameFromContext(),
        summary: summaryBlocks,
        faq: data.faq || [],
        nextSteps: data.nextSteps || []
    }, null, 2);
}

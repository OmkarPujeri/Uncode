# Uncode

AI-powered GitHub repo explainer with file intelligence, dependency mapping, and one-click PPTX summaries.

Live Demo: https://uncode-7801.onrender.com/

## Overview
Uncode turns any public GitHub repo into a fast, shareable understanding. Paste a repo URL and get a human-friendly summary, file tree + hotspots, dependency list/graph, and a clean corporate deck preview with exportable PPTX.

## Features
- Repo summary in plain language with FAQ + Next Steps
- File Intelligence: file tree, hotspots, and language breakdown
- Dependency Map: list view + lightweight graph view
- Full-screen deck preview with one-click PPTX export
- Summary export: Markdown + JSON
- Client-only flow (no backend)

## How It Works
1) Paste a GitHub repo URL and click Analyze
2) Uncode pulls file metadata and samples, then generates a story summary
3) It builds a dependency map + graph view and highlights hotspots
4) It generates a deck preview and exports a PPTX

## Setup
1) Clone the repo
2) Create a `config.js` in the root with your Groq API key:

```js
const CONFIG = {
  GROQ_API_KEY: "YOUR_GROQ_API_KEY"
};
```

3) Start a local server (recommended to avoid `file://` restrictions):

```bash
python3 -m http.server
```

4) Open `http://localhost:8000`

## Usage
1) Paste a GitHub URL (e.g. `facebook/react`)
2) Click Analyze
3) Explore Summary, File Intelligence, Dependency Map, and Deck Preview
4) Export PPTX, Markdown, or JSON

## Tech Stack
- Vanilla HTML/CSS/JS
- [Chart.js](https://www.chartjs.org/) for analytics charts
- [Marked](https://marked.js.org/) for Markdown rendering
- [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) for PPTX generation
- [Groq API](https://groq.com/) for AI responses

## Notes
- Works with public GitHub repos
- Dependency parsing is regex-based (fast, lightweight)
- Graph view is optimized for readability, not full graph analytics

## Troubleshooting
- If the page does not load data, run via a local server (not `file://`)
- Ensure `config.js` exists and `GROQ_API_KEY` is set
- GitHub rate limits can affect large repo scans

## Roadmap (Optional)
- Dependency graph filters (file types, depth)
- Graph interactions (drag, pin, export)
- Custom deck themes and branding

## Contributing
Pull requests are welcome. Please open an issue to discuss major changes before submitting.

## Author
Built by [Omkar Pujeri](https://www.linkedin.com/in/omkar-pujeri/)

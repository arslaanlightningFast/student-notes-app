# Student Notes App

## Gulp automation (workflow + performance)

This project uses **Gulp** to automate common frontend optimizations:

- **CSS minification**: reduces `client/css/**/*.css` size for faster page loads.
- **JavaScript minification**: reduces `client/js/**/*.js` size for faster downloads/parsing.
- **Image compression**: optimizes `.png/.jpg/.svg/.webp/...` under `client/` (excluding `client/dist`).
- **Live reload (development)**: runs the Express server and automatically reloads the browser when you change files.

### Install

```bash
npm install
```

### Development (auto reload)

```bash
npm run dev
```

- Starts a BrowserSync static server at `http://localhost:3000` serving `client/`
- Watches CSS/JS/HTML/images and reloads automatically

### Development with backend proxy (auto reload + APIs)

```bash
npm run dev:proxy
```

- Starts the Express server via `gulp-nodemon`
- Opens BrowserSync at `http://localhost:3000` (proxying `http://localhost:5000`)
- Best when you need `/api/*` endpoints during frontend development

### Build (minify + compress)

```bash
npm run build
```

Outputs optimized assets into `client/dist/`:

- `client/dist/css/*` (minified CSS + sourcemaps)
- `client/dist/js/*` (minified JS + sourcemaps)
- `client/dist/**` (compressed images + copied HTML)

### Why this helps

- **Faster iteration**: save a file → the browser refreshes automatically.
- **Smaller assets**: minified CSS/JS and compressed images improve load time and bandwidth usage.
- **Repeatable builds**: a single command produces consistent optimized output.


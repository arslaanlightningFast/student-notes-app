const path = require('path');
const gulp = require('gulp');
const cleanCSS = require('gulp-clean-css');
const terser = require('gulp-terser');
const sourcemaps = require('gulp-sourcemaps');
const plumber = require('gulp-plumber');
const browserSync = require('browser-sync').create();
const nodemon = require('gulp-nodemon');

const paths = {
  css: {
    src: 'client/css/**/*.css',
    dest: 'client/dist/css',
  },
  js: {
    src: 'client/js/**/*.js',
    dest: 'client/dist/js',
  },
  images: {
    src: [
      'client/**/*.{png,jpg,jpeg,gif,svg,webp,ico}',
      '!client/dist/**',
    ],
    dest: 'client/dist',
  },
  html: {
    src: ['client/**/*.html', '!client/dist/**'],
    dest: 'client/dist',
  },
  server: {
    entry: 'server.js',
  },
};

async function clean() {
  // del is ESM in newer versions; load dynamically for CJS gulpfiles.
  const mod = await import('del');
  const deleteAsync = mod.deleteAsync || mod.default;
  return deleteAsync(['client/dist/**', '!client/dist']);
}

function styles() {
  return gulp
    .src(paths.css.src, { allowEmpty: true })
    .pipe(plumber())
    .pipe(sourcemaps.init())
    .pipe(
      cleanCSS({
        level: 2,
      })
    )
    .pipe(sourcemaps.write('.'))
    .pipe(gulp.dest(paths.css.dest))
    .pipe(browserSync.stream({ match: '**/*.css' }));
}

function scripts() {
  return gulp
    .src(paths.js.src, { allowEmpty: true })
    .pipe(plumber())
    .pipe(sourcemaps.init())
    .pipe(
      terser({
        compress: true,
        mangle: true,
      })
    )
    .pipe(sourcemaps.write('.'))
    .pipe(gulp.dest(paths.js.dest))
    .pipe(browserSync.stream());
}

async function images() {
  // gulp-imagemin is ESM in newer versions; load it dynamically for CJS gulpfiles.
  const mod = await import('gulp-imagemin');
  const imagemin = mod.default;
  const { gifsicle, mozjpeg, optipng, svgo } = mod;

  return gulp
    .src(paths.images.src, { allowEmpty: true })
    .pipe(plumber())
    .pipe(
      imagemin([
        gifsicle({ interlaced: true }),
        mozjpeg({ quality: 75, progressive: true }),
        optipng({ optimizationLevel: 5 }),
        svgo({
          plugins: [
            { name: 'removeViewBox', active: false },
            { name: 'cleanupIDs', active: true },
          ],
        }),
      ])
    )
    .pipe(gulp.dest(paths.images.dest));
}

function copyHtml() {
  return gulp.src(paths.html.src, { allowEmpty: true }).pipe(gulp.dest(paths.html.dest));
}

function serveStatic(done) {
  browserSync.init({
    server: {
      baseDir: 'client',
    },
    port: 3000,
    open: true,
    notify: false,
  });
  done();
}

function serveProxy(done) {
  let started = false;
  return nodemon({
    script: paths.server.entry,
    watch: ['server.js', 'routes/**/*.js', 'models/**/*.js', 'middleware/**/*.js'],
    env: { NODE_ENV: 'development' },
  })
    .on('start', function () {
      if (started) return;
      started = true;
      setTimeout(() => {
        browserSync.init({
          proxy: 'http://localhost:5000',
          port: 3000,
          open: true,
          notify: false,
        });
        done();
      }, 1200);
    })
    .on('restart', function () {
      setTimeout(() => {
        browserSync.reload();
      }, 500);
    });
}

function watchFiles() {
  gulp.watch(paths.css.src, styles);
  gulp.watch(paths.js.src, scripts);
  gulp.watch(paths.images.src, gulp.series(images, (cb) => { browserSync.reload(); cb(); }));
  gulp.watch(paths.html.src, (cb) => { browserSync.reload(); cb(); });
}

const build = gulp.series(clean, gulp.parallel(styles, scripts, images, copyHtml));
const dev = gulp.series(gulp.parallel(build, serveStatic), watchFiles);
const devProxy = gulp.series(gulp.parallel(build, serveProxy), watchFiles);

exports.clean = clean;
exports.styles = styles;
exports.scripts = scripts;
exports.images = images;
exports.copyHtml = copyHtml;
exports.build = build;
exports.dev = dev;
exports['dev:proxy'] = devProxy;
exports.default = dev;


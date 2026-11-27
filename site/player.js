const player = document.querySelector('#player');
const playCover = document.querySelector('.cover-button');
const chapterList = document.querySelector('#chapter-list');
const languageSwitch = document.querySelector('.language-switch');
let pendingSeek = null;
let language = 'en';

// English is served directly in the HTML, including the film and chapter links.
const translations = [];
for (const [key, attribute] of Object.entries({
  zh: null, 'zh-label': 'aria-label', 'zh-href': 'href', 'zh-src': 'src',
  'zh-poster': 'poster', 'zh-content': 'content', 'zh-title': 'title',
})) {
  for (const element of document.querySelectorAll(`[data-${key}]`)) {
    translations.push({ element, attribute,
      en: attribute ? element.getAttribute(attribute) : element.textContent,
      zh: element.getAttribute(`data-${key}`),
    });
  }
}

const tracks = {
  zh: { src: 'media/chapters.vtt', lang: 'zh-CN', label: '中文章节' },
  en: { src: 'media/chapters-en.vtt', lang: 'en', label: 'English chapters' },
};

function languageFromUrl() {
  return new URL(location.href).searchParams.get('lang') === 'zh' ? 'zh' : 'en';
}

function selectLanguage(next) {
  if (language === next) return;
  const started = playCover.hidden && !player.ended;
  const resume = started && !player.paused;
  const position = pendingSeek ?? player.currentTime;
  player.dispatchEvent(new Event('film-source-change'));
  player.pause();
  language = next;
  document.documentElement.lang = tracks[next].lang;
  for (const t of translations) {
    if (t.attribute) t.element.setAttribute(t.attribute, t[next]);
    else t.element.textContent = t[next];
  }
  for (const button of languageSwitch.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.language === next));
  }
  const track = document.createElement('track');
  track.kind = 'chapters';
  track.src = tracks[next].src;
  track.srclang = tracks[next].lang;
  track.label = tracks[next].label;
  player.querySelector('track').replaceWith(track);
  player.querySelector('source').src = `media/thin-section-lib-${next}.mp4`;
  pendingSeek = started ? position : null;
  playCover.hidden = started;
  player.controls = started;
  player.preload = started ? 'metadata' : 'none';
  player.load();
  if (resume) player.play().catch(() => { /* Native controls remain available. */ });
}

function seekWhenReady() {
  if (pendingSeek !== null && player.readyState >= HTMLMediaElement.HAVE_METADATA) {
    player.currentTime = pendingSeek;
    pendingSeek = null;
  }
}

function startFilm(seconds, fromChapters) {
  player.dispatchEvent(new CustomEvent('film-intent', { detail: { seconds, fromChapters } }));
  playCover.hidden = true;
  player.controls = true;
  pendingSeek = seconds;
  seekWhenReady();
  // Start inside the click/change event so mobile browsers retain the user gesture.
  player.play().catch(() => { player.controls = true; });
  if (fromChapters) {
    player.focus({ preventScroll: true });
    document.querySelector('#film').scrollIntoView({ block: 'center' });
  }
}

player.addEventListener('loadedmetadata', seekWhenReady);
player.controls = false;
player.tabIndex = 0;
playCover.hidden = false;
playCover.addEventListener('click', () => startFilm(null, false));

languageSwitch.hidden = false;
languageSwitch.addEventListener('click', event => {
  const button = event.target.closest('button[data-language]');
  if (!button || button.dataset.language === language) return;
  const next = button.dataset.language;
  const url = new URL(location.href);
  if (next === 'zh') url.searchParams.set('lang', 'zh');
  else url.searchParams.delete('lang');
  history.pushState(null, '', url);
  selectLanguage(next);
});
window.addEventListener('popstate', () => selectLanguage(languageFromUrl()));
selectLanguage(languageFromUrl());

document.querySelectorAll('.chapter').forEach(link => {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    startFilm(Number(link.dataset.time), true);
  });
});

chapterList.closest('label').hidden = false;
chapterList.addEventListener('change', () => {
  if (chapterList.value === '') return;
  startFilm(Number(chapterList.value), true);
  chapterList.selectedIndex = 0;
});

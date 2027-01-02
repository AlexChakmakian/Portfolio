const THEME_STORAGE_KEY = 'theme-preference';

const applyTheme = (isDarkMode) => {
  document.body.classList.toggle('dark-mode', isDarkMode);

  const toggleButton = document.getElementById('theme-toggle');
  const themeIcon = document.getElementById('theme-toggle-icon');
  const amazonLogo = document.getElementById('amazon-logo');
  if (themeIcon) {
    themeIcon.textContent = isDarkMode ? '☀️' : '🌙';
  }

  if (amazonLogo) {
    const lightSrc = amazonLogo.getAttribute('data-light-src');
    const darkSrc = amazonLogo.getAttribute('data-dark-src');
    amazonLogo.src = isDarkMode ? (darkSrc || amazonLogo.src) : (lightSrc || amazonLogo.src);
  }

  if (toggleButton) {
    const label = isDarkMode ? 'Switch to light mode' : 'Switch to dark mode';
    toggleButton.setAttribute('aria-label', label);
    toggleButton.setAttribute('title', label);
  }
};

const initHeroNav = () => {
  const nav = document.querySelector('.hero-nav');
  const pill = nav && nav.querySelector('.hero-nav-pill');
  if (!nav || !pill) return;

  const links = [...nav.querySelectorAll('a')];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let index = 0;
  let timer = null;

  const moveTo = (next) => {
    index = next;
    links.forEach((link, i) => link.classList.toggle('is-active', i === index));
    const link = links[index];
    pill.style.width = `${link.offsetWidth}px`;
    pill.style.transform = `translateX(${link.offsetLeft}px)`;
  };

  const stop = () => {
    clearInterval(timer);
    timer = null;
  };

  const start = () => {
    if (reduceMotion || timer || document.hidden) return;
    timer = setInterval(() => moveTo((index + 1) % links.length), 3000);
  };

  links.forEach((link, i) => {
    link.addEventListener('mouseenter', () => {
      stop();
      moveTo(i);
    });
    link.addEventListener('focus', () => {
      stop();
      moveTo(i);
    });
  });

  nav.addEventListener('mouseleave', start);
  nav.addEventListener('focusout', (event) => {
    if (!nav.contains(event.relatedTarget)) start();
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  window.addEventListener('resize', () => moveTo(index));

  moveTo(0);
  start();
  window.addEventListener('load', () => moveTo(index));
};

const initPage = () => {
  const toggleButton = document.getElementById('theme-toggle');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  const isDarkMode = savedTheme ? savedTheme === 'dark' : prefersDark;

  applyTheme(isDarkMode);
  initHeroNav();

  // Show the chess invite on roughly half of page loads
  const chessInvite = document.querySelector('.hero-chess');
  if (chessInvite) chessInvite.hidden = Math.random() < 0.5;

  if (toggleButton) {
    toggleButton.addEventListener('click', () => {
      const nextIsDarkMode = !document.body.classList.contains('dark-mode');
      applyTheme(nextIsDarkMode);
      localStorage.setItem(THEME_STORAGE_KEY, nextIsDarkMode ? 'dark' : 'light');
    });
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPage);
} else {
  initPage();
}

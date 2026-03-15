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

const initPage = () => {
  const toggleButton = document.getElementById('theme-toggle');
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  const isDarkMode = savedTheme ? savedTheme === 'dark' : prefersDark;

  applyTheme(isDarkMode);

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

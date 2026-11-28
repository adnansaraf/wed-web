/**
 * Terms & Refund page (/terms/)
 */
(function () {
  async function init() {
    window.SITE_HELPERS.initLiquidGlass();
    const container = document.getElementById('termsContainer');
    const settings = await window.SITE_HELPERS.loadSettings();
    window.SITE_HELPERS.applyBrandName(settings);
    const rawText = settings.terms_text || window.SITE_HELPERS.DEFAULT_TERMS;

    container.textContent = '';
    const paragraphs = rawText.split(/\n\s*\n/).filter((p) => p.trim().length > 0);
    for (const block of paragraphs) {
      const colonIdx = block.indexOf(':');
      if (colonIdx > 0 && colonIdx < 45) {
        const heading = document.createElement('h2');
        heading.textContent = block.slice(0, colonIdx).trim();
        const p = document.createElement('p');
        p.textContent = block.slice(colonIdx + 1).trim();
        container.appendChild(heading);
        container.appendChild(p);
      } else {
        const p = document.createElement('p');
        p.textContent = block.trim();
        container.appendChild(p);
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();

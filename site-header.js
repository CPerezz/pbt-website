// Keep the full-screen explorer below the header, including when navigation wraps.
const header = document.querySelector('.site-header');
if (header) {
  const updateHeight = () => document.documentElement.style.setProperty(
    '--site-header-height', `${header.getBoundingClientRect().height}px`);
  updateHeight();
  new ResizeObserver(updateHeight).observe(header);
}

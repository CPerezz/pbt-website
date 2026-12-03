// Reserve space for the explorer's shared navigation when either bar wraps.
for (const [selector, property] of [
  ['.site-header', '--site-header-height'],
  ['.site-footer', '--site-footer-height'],
]) {
  const element = document.querySelector(selector);
  if (!element) continue;
  const updateHeight = () => document.documentElement.style.setProperty(
    property, `${element.getBoundingClientRect().height}px`);
  updateHeight();
  new ResizeObserver(updateHeight).observe(element);
}

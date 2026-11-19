(() => {
  // A project page can be reached with or without the final slash.
  const url = new URL(location.href);
  if (url.pathname.endsWith('/index.html')) url.pathname = url.pathname.slice(0, -'index.html'.length);
  else if (!url.pathname.endsWith('/')) url.pathname += '/';
  url.search = '';
  url.hash = '';
  const base = document.createElement('base');
  base.href = url.href;
  document.head.appendChild(base);
})();

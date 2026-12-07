(() => {
  const html = document.documentElement;
  const themeBtn = document.getElementById("theme-toggle");

  function setTheme(next) {
    html.setAttribute("data-theme", next);
    try {
      localStorage.setItem("blog-theme", next);
    } catch {}
    if (themeBtn) {
      themeBtn.textContent = next === "dark" ? "浅色" : "深色";
      themeBtn.setAttribute("aria-label", next === "dark" ? "切换浅色模式" : "切换深色模式");
    }
  }

  if (themeBtn) {
    setTheme(html.getAttribute("data-theme") || "light");
    themeBtn.addEventListener("click", () => {
      const cur = html.getAttribute("data-theme") === "dark" ? "dark" : "light";
      setTheme(cur === "dark" ? "light" : "dark");
    });
  }

  // Reading progress bar
  const progressBar = document.getElementById("reading-progress-bar");
  if (progressBar) {
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 0;
      progressBar.style.width = pct.toFixed(1) + "%";
    };
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          ticking = true;
          requestAnimationFrame(updateProgress);
        }
      },
      { passive: true }
    );
    updateProgress();
  }

  // Sticky TOC active heading tracking
  const tocLinks = Array.from(document.querySelectorAll(".toc-link"));
  if (tocLinks.length > 0 && "IntersectionObserver" in window) {
    const headingEls = tocLinks
      .map((el) => document.getElementById((el.getAttribute("href") || "").slice(1)))
      .filter(Boolean);
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            tocLinks.forEach((l) => {
              l.classList.toggle("active", l.getAttribute("href") === "#" + id);
            });
          }
        }
      },
      { rootMargin: "-80px 0px -70% 0px", threshold: 0 }
    );
    headingEls.forEach((el) => observer.observe(el));
  }

  // Code block copy button
  document.addEventListener("click", async (e) => {
    const btn = e.target instanceof Element ? e.target.closest(".copy-btn") : null;
    if (!btn) return;
    const block = btn.closest(".code-block");
    const code = block ? block.querySelector("pre code") : null;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent || "");
      btn.textContent = "已复制";
      setTimeout(() => {
        btn.textContent = "复制";
      }, 1500);
    } catch {
      btn.textContent = "失败";
    }
  });

  // Lazy Search Modal (fetches /search-index.json only on first open)
  const searchOpenBtn = document.getElementById("search-open");
  const searchBackdrop = document.getElementById("search-backdrop");
  const searchInput = document.getElementById("search-input");
  const searchResults = document.getElementById("search-results");
  const searchCloseBtn = document.getElementById("search-close");
  let searchIndex = null;

  async function ensureIndex() {
    if (searchIndex) return searchIndex;
    const resp = await fetch("/search-index.json");
    searchIndex = await resp.json();
    return searchIndex;
  }

  function renderResults(query) {
    if (!searchResults || !searchIndex) return;
    const q = query.trim().toLowerCase();
    const list = q
      ? searchIndex
          .filter(
            (item) =>
              item.title.toLowerCase().includes(q) ||
              item.description.toLowerCase().includes(q) ||
              item.tags.some((t) => t.toLowerCase().includes(q))
          )
          .slice(0, 12)
      : searchIndex.slice(0, 8);

    if (list.length === 0) {
      searchResults.innerHTML = '<li class="search-empty">未找到匹配文章</li>';
      return;
    }

    searchResults.innerHTML = list
      .map(
        (item) =>
          `<li class="search-item"><a href="${item.url}"><div class="search-item-title">${escapeHtmlText(
            item.title
          )}</div><div class="search-item-meta">${item.date} · ${escapeHtmlText(
            item.tags.join(" / ")
          )}</div></a></li>`
      )
      .join("");
  }

  function escapeHtmlText(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function openSearch() {
    if (!searchBackdrop || !searchInput) return;
    searchBackdrop.classList.add("open");
    searchBackdrop.setAttribute("aria-hidden", "false");
    searchInput.focus();
    await ensureIndex();
    renderResults(searchInput.value);
  }

  function closeSearch() {
    if (!searchBackdrop) return;
    searchBackdrop.classList.remove("open");
    searchBackdrop.setAttribute("aria-hidden", "true");
  }

  if (searchOpenBtn) searchOpenBtn.addEventListener("click", openSearch);
  if (searchCloseBtn) searchCloseBtn.addEventListener("click", closeSearch);
  if (searchBackdrop) {
    searchBackdrop.addEventListener("click", (e) => {
      if (e.target === searchBackdrop) closeSearch();
    });
  }
  if (searchInput) {
    searchInput.addEventListener("input", () => renderResults(searchInput.value));
  }

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      if (searchBackdrop?.classList.contains("open")) closeSearch();
      else openSearch();
    } else if (
      e.key === "/" &&
      !["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName || "")
    ) {
      e.preventDefault();
      openSearch();
    } else if (e.key === "Escape" && searchBackdrop?.classList.contains("open")) {
      closeSearch();
    }
  });

  // Support WebSite SearchAction (/?q=...)
  const qParam = new URLSearchParams(window.location.search).get("q");
  if (qParam && searchInput) {
    searchInput.value = qParam;
    openSearch();
  }

  // Defer Google Analytics until browser is idle
  const gaId = document.documentElement.dataset.ga;
  if (gaId) {
    const loadGa = () => {
      const s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(gaId);
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      function gtag() {
        window.dataLayer.push(arguments);
      }
      gtag("js", new Date());
      gtag("config", gaId);
    };
    window.addEventListener("load", () => {
      if ("requestIdleCallback" in window) requestIdleCallback(loadGa, { timeout: 2500 });
      else setTimeout(loadGa, 1500);
    });
  }
})();

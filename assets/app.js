/* ableton-dl — static Material 3 link builder. No framework, no backend. */
(() => {
  "use strict";

  const data = window.ABLETON_BUILDS || {};
  const editions = Array.isArray(data.e) ? data.e : ["suite", "standard", "intro", "lite"];
  const cdn = data.c || "https://cdn-downloads.ableton.com/channels";
  // Compact rows: [version, date, bytesForEachEdition...]
  const versions = (Array.isArray(data.v) ? data.v : []).map(([version, date, ...sizes]) => ({ version, date, sizes }));
  const byVersion = new Map(versions.map((v) => [v.version, v]));

  const $ = (id) => document.getElementById(id);
  const el = {
    forge: $("forge"), grid: $("versionGrid"), edition: $("forgeEdition"),
    url: $("forgeUrl"), status: $("forgeStatus"), copy: $("forgeCopy"), open: $("forgeOpen"),
    toast: $("toast"), toastText: $("toastText"), toastAction: $("toastAction"),
  };
  const brand = document.querySelector(".brand");
  const help = document.querySelector(".help");
  const helpBtn = $("betaHelp");
  const popover = $("betaPopover");
  let current = versions[0] || null;
  let toastTimer;
  let suppressFocusOpen = false;

  const formatBytes = (bytes) => {
    if (!bytes || !Number.isFinite(bytes)) return "size unknown";
    const gb = bytes / 1_000_000_000;
    return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / 1_000_000).toFixed(0)} MB`;
  };
  const formatDate = (iso) => {
    if (!iso) return "date unknown";
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en", {
      year: "numeric", month: "short", day: "numeric", timeZone: "UTC",
    });
  };
  const linkFor = (version, edition) => `${cdn}/${version}/ableton_live_${edition}_${version}_64.zip`;

  function toast(message) {
    el.toastText.textContent = message;
    el.toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("is-visible"), 5000);
  }

  async function copy(text) {
    try {
      if (navigator.clipboard?.writeText && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const field = document.createElement("textarea");
        field.value = text;
        field.style.cssText = "position:fixed;top:-9999px;opacity:0";
        document.body.appendChild(field);
        field.select();
        document.execCommand("copy");
        field.remove();
      }
      toast("Download link copied to clipboard");
    } catch {
      toast("Copy failed — select the URL and copy manually");
    }
  }

  /* ── Render version buttons once ─────────────────────────────── */
  function renderVersions() {
    const frag = document.createDocumentFragment();
    versions.forEach((v, i) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "version-btn";
      button.dataset.version = v.version;
      button.textContent = v.version;
      button.style.setProperty("--i", i);
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(v === current));
      button.setAttribute("aria-label", `Ableton Live ${v.version}${v.date ? `, released ${formatDate(v.date)}` : ""}`);
      if (i === 0) button.classList.add("is-latest");
      frag.appendChild(button);
    });
    el.grid.replaceChildren(frag);
  }

  function syncSelection() {
    for (const button of el.grid.children) {
      const selected = button.dataset.version === current?.version;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
    }
  }

  /* ── Build the selected link ─────────────────────────────────── */
  function update() {
    const edition = el.edition.value;
    const index = editions.indexOf(edition);
    const bytes = current?.sizes[index];
    const url = bytes ? linkFor(current.version, edition) : "";

    el.url.value = url;
    el.copy.disabled = !url;
    el.open.href = url || "#";
    el.open.setAttribute("aria-disabled", String(!url));
    brand?.classList.toggle("is-armed", Boolean(url));

    if (!current) {
      el.status.textContent = "No builds available.";
      el.status.className = "forge__status is-warn";
    } else {
      el.status.textContent = `✓ Verified build · ${formatDate(current.date)} · ${formatBytes(bytes)}`;
      el.status.className = "forge__status is-ok";
    }
  }

  /* ── Beta info popover (hover, focus, click, Escape) ─────────── */
  const showBeta = () => {
    popover.hidden = false;
    helpBtn.setAttribute("aria-expanded", "true");
  };
  const hideBeta = () => {
    popover.hidden = true;
    helpBtn.setAttribute("aria-expanded", "false");
  };
  help.addEventListener("mouseenter", showBeta);
  help.addEventListener("mouseleave", () => {
    if (!help.contains(document.activeElement)) hideBeta();
  });
  help.addEventListener("focusin", () => {
    if (!suppressFocusOpen) showBeta();
  });
  help.addEventListener("focusout", (event) => {
    if (!help.contains(event.relatedTarget)) hideBeta();
  });
  helpBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    popover.hidden ? showBeta() : hideBeta();
  });
  document.addEventListener("click", (event) => {
    if (!help.contains(event.target)) hideBeta();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !popover.hidden) {
      hideBeta();
      suppressFocusOpen = true;
      helpBtn.focus();
      suppressFocusOpen = false;
    }
  });

  /* ── Events: one listener for ripples, one per component ─────── */
  document.addEventListener("click", (event) => {
    const control = event.target.closest?.(".btn, .snackbar__action, .version-btn");
    if (!control || control.disabled || control.getAttribute("aria-disabled") === "true") return;
    const rect = control.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 2;
    const ripple = document.createElement("span");
    ripple.className = "ripple";
    ripple.style.cssText = `width:${size}px;height:${size}px;left:${(event.clientX || rect.left + rect.width / 2) - rect.left - size / 2}px;top:${(event.clientY || rect.top + rect.height / 2) - rect.top - size / 2}px`;
    control.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
  });

  el.grid.addEventListener("click", (event) => {
    const button = event.target.closest("[data-version]");
    if (!button) return;
    current = byVersion.get(button.dataset.version);
    syncSelection();
    update();
  });

  el.edition.addEventListener("change", update);
  el.copy.addEventListener("click", () => copy(el.url.value));
  el.toastAction.addEventListener("click", () => el.toast.classList.remove("is-visible"));
  el.forge.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!el.copy.disabled) copy(el.url.value);
  });

  renderVersions();
  if (current) syncSelection();
  update();
})();

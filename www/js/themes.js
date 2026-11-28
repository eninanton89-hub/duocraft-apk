/* =========================================================================
   DUOCRAFT 2.0 — ДВИЖОК ТЕМ (МИНИМАЛИЗМ / 5 СТИЛЕЙ «ПЕРЕЛИВОВ» / МУР-КОТИКИ)
   ========================================================================= */
(function () {
  const DC = window.DC;

  DC.loadThemeForRole = function (role) {
    const defaults = role === "kristina"
      ? { preset: "cats", color: "#e85d9e", rainbow: false, rainbowStyle: "sunset" }
      : { preset: "minimal", color: "#7c5cff", rainbow: false, rainbowStyle: "classic" };

    const saved = DC.readLS(`duocraft_theme_${role}`, null) || defaults;
    DC.applyTheme(saved, false);
  };

  DC.applyTheme = function ({ preset, color, rainbow, rainbowStyle }, persist = true) {
    if (preset) DC.state.themePreset = preset;
    if (color) DC.state.accentColor = color;
    if (typeof rainbow === "boolean") DC.state.rainbowMode = rainbow;
    if (rainbowStyle && DC.RAINBOW_STYLES[rainbowStyle]) {
      DC.state.rainbowStyle = rainbowStyle;
    }

    document.body.classList.toggle("theme-cats", DC.state.themePreset === "cats");
    document.body.classList.toggle("rainbow-mode", DC.state.rainbowMode);
    document.body.dataset.rainbowStyle = DC.state.rainbowStyle || "classic";
    document.documentElement.style.setProperty("--accent", DC.state.accentColor);

    const picker = document.getElementById("accentColorPicker");
    if (picker) picker.value = DC.state.accentColor;

    const rToggle = document.getElementById("rainbowToggle");
    if (rToggle) rToggle.checked = DC.state.rainbowMode;

    const subtitle = document.getElementById("themeRoleSubtitle");
    if (subtitle) {
      subtitle.textContent = `Личная тема для профиля «${DC.ROLE_META[DC.state.role].name}»`;
    }

    // Подсветка активного пресета
    document.querySelectorAll(".theme-preset-btn").forEach((btn) => {
      const active = btn.dataset.preset === DC.state.themePreset;
      btn.style.borderColor = active ? "var(--accent)" : "var(--border)";
      btn.style.transform = active ? "translateY(-1px)" : "";
    });

    // Подсветка активной палитры «Переливов»
    document.querySelectorAll(".rainbow-style-btn").forEach((btn) => {
      const isActive = DC.state.rainbowMode && btn.dataset.rstyle === DC.state.rainbowStyle;
      btn.classList.toggle("active", isActive);
    });

    // Подсветка кружков цвета акцента
    document.querySelectorAll(".swatch").forEach((sw) => {
      const isActive =
        !DC.state.rainbowMode &&
        sw.dataset.color.toLowerCase() === DC.state.accentColor.toLowerCase();
      sw.classList.toggle("active", isActive);
    });

    // Обновляем иконки рейтинга (⭐ vs 🐾) если модуль partner.js уже загружен
    if (typeof DC.renderRatingPicker === "function") DC.renderRatingPicker();
    if (typeof DC.renderReviewsUI === "function") DC.renderReviewsUI();

    if (persist) {
      DC.writeLS(`duocraft_theme_${DC.state.role}`, {
        preset: DC.state.themePreset,
        color: DC.state.accentColor,
        rainbow: DC.state.rainbowMode,
        rainbowStyle: DC.state.rainbowStyle
      });
    }
  };

  DC.initThemes = function () {
    // 3 базовых стиля
    document.querySelectorAll(".theme-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.preset;
        if (p === "minimal") {
          DC.applyTheme({
            preset: "minimal",
            rainbow: false,
            color: DC.state.accentColor === "#e85d9e" ? "#7c5cff" : DC.state.accentColor
          });
          DC.showToast("Стиль: Минимализм 🖤");
        } else if (p === "rainbow") {
          DC.applyTheme({
            preset: "rainbow",
            rainbow: true,
            rainbowStyle: DC.state.rainbowStyle || "classic"
          });
          DC.showToast(`Переливы: ${DC.RAINBOW_STYLES[DC.state.rainbowStyle]} 🌈`);
        } else if (p === "cats") {
          DC.applyTheme({
            preset: "cats",
            color: "#e85d9e",
            rainbow: false
          });
          DC.showToast("Стиль: Мур-котики 🐾");
        }
      });
    });

    // 5 вариаций «Переливов» (клик сразу включает выбранный перелив)
    document.querySelectorAll(".rainbow-style-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const styleKey = btn.dataset.rstyle;
        DC.applyTheme({
          preset: DC.state.themePreset === "cats" ? "cats" : "rainbow",
          rainbow: true,
          rainbowStyle: styleKey
        });
        DC.showToast(`Перелив: ${DC.RAINBOW_STYLES[styleKey] || styleKey} ✨`);
      });
    });

    // Палитра акцентов
    document.querySelectorAll(".swatch").forEach((sw) => {
      sw.addEventListener("click", () => {
        DC.applyTheme({ color: sw.dataset.color, rainbow: false });
      });
    });

    const picker = document.getElementById("accentColorPicker");
    if (picker) {
      picker.addEventListener("input", (e) => {
        DC.applyTheme({ color: e.target.value, rainbow: false });
      });
    }

    const rToggle = document.getElementById("rainbowToggle");
    if (rToggle) {
      rToggle.addEventListener("change", (e) => {
        const on = e.target.checked;
        DC.applyTheme({
          rainbow: on,
          preset: on && DC.state.themePreset === "minimal" ? "rainbow" : DC.state.themePreset
        });
      });
    }

    document.getElementById("openThemeBtn").addEventListener("click", () => DC.openModal("themeModal"));
    document.getElementById("closeThemeModalBtn").addEventListener("click", () => DC.closeModal("themeModal"));
    document.getElementById("themeModal").addEventListener("click", (e) => {
      if (e.target.id === "themeModal") DC.closeModal("themeModal");
    });
  };
})();
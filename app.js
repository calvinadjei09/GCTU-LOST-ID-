(function () {
  "use strict";

  const STORAGE_KEY = "gctu_lost_id_reports_v1";
  const MASK_PREFIX = "*".repeat(8);

  const INITIAL_REPORTS = [
    {
      id_number: "2526202020",
      last_name: "Mensah",
      reported_at: "2026-12-09T07:30:00.000Z"
    },
    {
      id_number: "2526201145",
      last_name: "Owusu",
      reported_at: "2026-12-08T15:10:00.000Z"
    }
  ];

  // In-memory fallback for when localStorage is blocked (private mode, etc.)
  let memoryReports = INITIAL_REPORTS.slice();

  // Grab required elements safely
  const dom = {
    navButtons: Array.from(document.querySelectorAll(".nav-btn[data-view]")),
    reportView: document.getElementById("view-report"),
    boardView: document.getElementById("view-board"),
    goToBoardBtn: document.getElementById("go-to-board-btn"),
    form: document.getElementById("report-form"),
    idInput: document.getElementById("id-number"),
    lastNameInput: document.getElementById("last-name"),
    feedback: document.getElementById("form-feedback"),
    reportsGrid: document.getElementById("reports-grid"),
    emptyState: document.getElementById("empty-state"),
    searchInput: document.getElementById("search-input"),
    boardCount: document.getElementById("board-count")
  };

  // Storage helpers
  function writeReports(reports) {
    memoryReports = reports.slice();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    } catch (_err) {
      // Storage blocked or full: the in-memory copy still works this session
    }
  }

  function readReports() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === null) {
        writeReports(INITIAL_REPORTS);
        return INITIAL_REPORTS.slice();
      }
      const data = JSON.parse(saved);
      if (!Array.isArray(data)) {
        return [];
      }
      return data.filter(
        (item) =>
          item &&
          typeof item.id_number === "string" &&
          typeof item.last_name === "string"
      );
    } catch (_err) {
      return memoryReports.slice();
    }
  }

  // Masking logic: 8 stars + last 2 digits, plus last 3 letters of surname
  function createMaskedEntry(report) {
    const idStr = String(report.id_number).trim();
    const lettersOnly = String(report.last_name)
      .trim()
      .replace(/[^A-Za-z]/g, "");

    return {
      maskedId: MASK_PREFIX + idStr.slice(-2),
      surnameHint: lettersOnly.slice(-3),
      reportedAt: report.reported_at || new Date().toISOString()
    };
  }

  // Validation logic
  function validateReport(rawId, rawLastName, currentReports) {
    const idNumber = String(rawId || "").trim();
    const lastName = String(rawLastName || "").trim().replace(/\s+/g, " ");

    if (!/^\d{10}$/.test(idNumber)) {
      return {
        valid: false,
        message: "Student ID must be exactly 10 digits (0–9 only, no letters or spaces)."
      };
    }

    const letterCount = lastName.replace(/[^A-Za-z]/g, "").length;
    if (!/^[A-Za-z][A-Za-z'’\- ]*$/.test(lastName) || letterCount < 3) {
      return {
        valid: false,
        message:
          "Holder's last name must contain letters only (hyphens, apostrophes and spaces allowed) and at least 3 letters."
      };
    }

    const alreadyExists = currentReports.some(
      (entry) => entry.id_number === idNumber
    );

    if (alreadyExists) {
      return {
        valid: false,
        message: `This ID (${MASK_PREFIX}${idNumber.slice(-2)}) is already listed on the Lost But Found page.`
      };
    }

    return {
      valid: true,
      record: {
        id_number: idNumber,
        last_name: lastName,
        reported_at: new Date().toISOString()
      }
    };
  }

  // UI feedback helpers
  function setFeedback(type, text) {
    if (!dom.feedback) return;
    dom.feedback.textContent = text;
    dom.feedback.className = "feedback " + type;
  }

  function clearFeedback() {
    if (!dom.feedback) return;
    dom.feedback.textContent = "";
    dom.feedback.className = "feedback hidden";
  }

  function formatTimestamp(isoString) {
    const parsed = new Date(isoString);
    if (Number.isNaN(parsed.getTime())) {
      return "Recently reported";
    }
    return parsed.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function updateCounter(total) {
    if (dom.boardCount) {
      dom.boardCount.textContent = String(total);
    }
  }

  // Navigation between tabs
  function showView(targetView) {
    const isBoard = targetView === "board";

    if (dom.reportView) {
      dom.reportView.classList.toggle("active", !isBoard);
    }
    if (dom.boardView) {
      dom.boardView.classList.toggle("active", isBoard);
    }

    dom.navButtons.forEach((btn) => {
      const active = btn.dataset.view === targetView;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });

    if (isBoard) {
      renderBoard();
    }
  }

  // Build one card element without using innerHTML on user data
  function buildReportCard(maskedItem) {
    const card = document.createElement("article");
    card.className = "report-card";

    const topRow = document.createElement("div");
    topRow.className = "report-top";

    const idText = document.createElement("div");
    idText.className = "masked-id";
    idText.textContent = maskedItem.maskedId;

    const badge = document.createElement("span");
    badge.className = "lost-badge";
    badge.textContent = "Lost But Found";

    topRow.appendChild(idText);
    topRow.appendChild(badge);

    const hintRow = document.createElement("div");
    hintRow.className = "name-hint";
    hintRow.appendChild(document.createTextNode("Surname ends: "));

    const hintStrong = document.createElement("strong");
    hintStrong.textContent = maskedItem.surnameHint;
    hintRow.appendChild(hintStrong);

    const timeRow = document.createElement("div");
    timeRow.className = "reported-time";
    timeRow.textContent = "Reported: " + formatTimestamp(maskedItem.reportedAt);

    card.appendChild(topRow);
    card.appendChild(hintRow);
    card.appendChild(timeRow);

    return card;
  }

  // Render Lost But Found board (newest first)
  function renderBoard() {
    if (!dom.reportsGrid) return;

    const reports = readReports();
    updateCounter(reports.length);

    const filterText = dom.searchInput
      ? dom.searchInput.value.trim().toLowerCase()
      : "";

    const sortedNewestFirst = reports.slice().sort((a, b) => {
      const timeA = new Date(a.reported_at).getTime() || 0;
      const timeB = new Date(b.reported_at).getTime() || 0;
      return timeB - timeA;
    });

    const filteredItems = sortedNewestFirst
      .map(createMaskedEntry)
      .filter((item) => {
        if (!filterText) return true;
        return (
          item.maskedId.toLowerCase().includes(filterText) ||
          item.surnameHint.toLowerCase().includes(filterText)
        );
      });

    dom.reportsGrid.replaceChildren();

    if (filteredItems.length === 0) {
      if (dom.emptyState) {
        dom.emptyState.classList.remove("hidden");
      }
      return;
    }

    if (dom.emptyState) {
      dom.emptyState.classList.add("hidden");
    }

    const fragment = document.createDocumentFragment();
    filteredItems.forEach((item) => {
      fragment.appendChild(buildReportCard(item));
    });
    dom.reportsGrid.appendChild(fragment);
  }

  // Attach listeners safely
  dom.navButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      showView(btn.dataset.view);
    });
  });

  if (dom.goToBoardBtn) {
    dom.goToBoardBtn.addEventListener("click", () => {
      showView("board");
    });
  }

  if (dom.idInput) {
    dom.idInput.addEventListener("input", () => {
      const digitsOnly = dom.idInput.value.replace(/[^0-9]/g, "").slice(0, 10);
      if (dom.idInput.value !== digitsOnly) {
        dom.idInput.value = digitsOnly;
      }
    });
  }

  if (dom.form) {
    dom.form.addEventListener("submit", (event) => {
      event.preventDefault();
      clearFeedback();

      const idVal = dom.idInput ? dom.idInput.value : "";
      const nameVal = dom.lastNameInput ? dom.lastNameInput.value : "";
      const currentReports = readReports();

      const check = validateReport(idVal, nameVal, currentReports);
      if (!check.valid) {
        setFeedback("error", check.message);
        return;
      }

      const nextReports = [check.record].concat(currentReports);
      writeReports(nextReports);
      updateCounter(nextReports.length);

      const preview = createMaskedEntry(check.record);
      dom.form.reset();
      setFeedback(
        "success",
        `Report submitted! Listed as ${preview.maskedId} (Surname ends: ${preview.surnameHint}).`
      );
    });
  }

  if (dom.searchInput) {
    dom.searchInput.addEventListener("input", renderBoard);
  }

  // Initialize on load
  const initial = readReports();
  updateCounter(initial.length);
  renderBoard();
})();

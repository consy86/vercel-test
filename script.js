const SHEET_ID = "1blSWyRiY7Pc4A38Qp4vsmqG1B5-unrEE";
const SHEET_GID = "0";
const SHEET_QUERY_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?headers=1&gid=${SHEET_GID}`;
const fallbackEvents = [
  { start: "2026-06-09", end: "2026-06-15", title: "기말고사" },
  { start: "2026-06-16", end: "2026-06-22", title: "보강기간" },
  { start: "2026-06-22", end: "2026-07-03", title: "재입학 신청기간" },
  { start: "2026-06-23", end: "2026-07-06", title: "하계 계절학기" },
  { start: "2026-06-23", end: "2026-08-31", title: "미등록 휴학기간" },
  { start: "2026-06-23", end: "2026-06-23", title: "하계방학" },
  { start: "2026-06-25", end: "2026-06-30", title: "성적공시 및 정정" },
  { start: "2026-07-06", end: "2026-07-10", title: "교원 대상 AI 교육" },
  { start: "2026-07-13", end: "2026-08-31", title: "휴학연기 신청기간" },
  { start: "2026-07-13", end: "2026-07-17", title: "복학기간" },
  { start: "2026-07-29", end: "2026-07-31", title: "예비수강 신청기간" },
];

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const today = startOfDay(new Date());
let enrichedEvents = [];
let sourceMessage = "스프레드시트 연결 중";

const els = {
  todayDate: document.querySelector("#todayDate"),
  todayStatus: document.querySelector("#todayStatus"),
  sourceStatus: document.querySelector("#sourceStatus"),
  statsGrid: document.querySelector("#statsGrid"),
  activeEvents: document.querySelector("#activeEvents"),
  upcomingList: document.querySelector("#upcomingList"),
  upcomingCount: document.querySelector("#upcomingCount"),
  eventTimeline: document.querySelector("#eventTimeline"),
  calendarGrid: document.querySelector("#calendarGrid"),
  searchInput: document.querySelector("#searchInput"),
  statusFilter: document.querySelector("#statusFilter"),
};

loadEvents();
els.searchInput.addEventListener("input", renderTimeline);
els.statusFilter.addEventListener("change", renderTimeline);

async function loadEvents() {
  setLoadingState();

  try {
    const sheetEvents = await fetchEventsFromSheet();
    enrichedEvents = enrichEvents(sheetEvents);
    sourceMessage = `스프레드시트에서 ${enrichedEvents.length}건을 불러왔습니다 · ${formatClock(new Date())}`;
  } catch (error) {
    console.error("Failed to load Google Sheet data:", error);
    enrichedEvents = enrichEvents(fallbackEvents);
    sourceMessage = "스프레드시트 연결 실패 · 내장 데이터로 표시 중";
  }

  renderDashboard();
}

function setLoadingState() {
  els.todayDate.textContent = formatFullDate(today);
  els.todayStatus.textContent = "최신 일정을 불러오는 중입니다";
  els.sourceStatus.textContent = sourceMessage;
  els.statsGrid.innerHTML = `<article class="stat-card"><span>데이터</span><strong>로딩 중</strong><small>Google Sheets 연결 중</small></article>`;
  els.activeEvents.innerHTML = `<div class="empty-state">일정을 불러오는 중입니다.</div>`;
  els.upcomingList.innerHTML = `<div class="empty-state">일정을 불러오는 중입니다.</div>`;
  els.eventTimeline.innerHTML = `<div class="empty-state">일정을 불러오는 중입니다.</div>`;
  els.calendarGrid.innerHTML = `<div class="empty-state">캘린더를 준비 중입니다.</div>`;
}

async function fetchEventsFromSheet() {
  const payload = await loadSheetPayload();
  if (payload.status === "error") {
    throw new Error(payload.errors?.[0]?.detailed_message || "Google Sheets query failed");
  }

  const rows = payload.table?.rows || [];
  const events = rows
    .map((row) => {
      const cells = row.c || [];
      return {
        start: getCellValue(cells[0]),
        end: getCellValue(cells[1]),
        title: getCellValue(cells[2]),
      };
    })
    .filter((event) => event.start && event.end && event.title);

  if (!events.length) {
    throw new Error("No schedule rows found in Google Sheet");
  }

  return events;
}

function loadSheetPayload() {
  return new Promise((resolve, reject) => {
    const callbackName = `handleSheetResponse_${Date.now()}`;
    const script = document.createElement("script");
    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error("Google Sheets request timed out"));
    }, 10000);

    window[callbackName] = (payload) => {
      cleanup();
      resolve(payload);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error("Google Sheets script request failed"));
    };

    script.src = `${SHEET_QUERY_URL}&tqx=out:json;responseHandler:${callbackName}&cacheBust=${Date.now()}`;
    document.body.appendChild(script);

    function cleanup() {
      window.clearTimeout(timeoutId);
      delete window[callbackName];
      script.remove();
    }
  });
}

function getCellValue(cell) {
  return String(cell?.v ?? cell?.f ?? "").trim();
}

function enrichEvents(events) {
  return events
    .map((event) => {
      const start = parseDate(event.start);
      const end = parseDate(event.end);
      if (!start || !end || !event.title.trim()) return null;

      return {
        ...event,
        title: event.title.trim(),
        startDate: start,
        endDate: end,
        days: diffDays(start, end) + 1,
        status: getStatus(start, end),
        progress: getProgress(start, end),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.startDate - b.startDate);
}

function renderDashboard() {
  const active = enrichedEvents.filter((event) => event.status === "active");
  const upcoming = enrichedEvents.filter((event) => event.status === "upcoming");
  const nextEvent = upcoming[0];

  els.todayDate.textContent = formatFullDate(today);
  els.sourceStatus.textContent = sourceMessage;
  els.todayStatus.textContent = active.length
    ? `${active.map((event) => event.title).join(", ")} 진행 중`
    : nextEvent
      ? `${diffDays(today, nextEvent.startDate)}일 뒤 ${nextEvent.title}`
      : "모든 일정이 종료되었습니다";

  renderStats(active, upcoming);
  renderActiveEvents(active);
  renderUpcoming(upcoming);
  renderTimeline();
  renderCalendar();
}

function renderStats(active, upcoming) {
  if (!enrichedEvents.length) {
    els.statsGrid.innerHTML = `
      <article class="stat-card">
        <span>전체 일정</span>
        <strong>0건</strong>
        <small>스프레드시트에서 일정을 찾지 못했습니다</small>
      </article>
    `;
    return;
  }

  const longest = enrichedEvents.reduce((max, event) => (event.days > max.days ? event : max));
  const stats = [
    ["전체 일정", `${enrichedEvents.length}건`, sourceMessage],
    ["진행 중", `${active.length}건`, active.length ? "오늘 포함 일정" : "현재 진행 일정 없음"],
    ["예정 일정", `${upcoming.length}건`, upcoming[0] ? `${upcoming[0].title}부터 시작` : "예정 없음"],
    ["가장 긴 일정", `${longest.days}일`, longest.title],
  ];

  els.statsGrid.innerHTML = stats
    .map(
      ([label, value, hint]) => `
        <article class="stat-card">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(value)}</strong>
          <small>${escapeHtml(hint)}</small>
        </article>
      `,
    )
    .join("");
}

function renderActiveEvents(active) {
  if (!active.length) {
    els.activeEvents.innerHTML = `<div class="empty-state">오늘 진행 중인 일정이 없습니다.</div>`;
    return;
  }

  els.activeEvents.innerHTML = active
    .map(
      (event) => `
        <article class="event-card">
          <div class="event-meta">
            <span class="pill active">${getStatusLabel(event.status)}</span>
            <span class="pill">${event.days}일 일정</span>
          </div>
          <h3>${escapeHtml(event.title)}</h3>
          <p>${formatRange(event)} · ${getRemainingText(event)}</p>
          <div class="progress-track" aria-label="${escapeHtml(event.title)} 진행률">
            <div class="progress-bar" style="width: ${event.progress}%"></div>
          </div>
          <div class="progress-label">
            <span>진행률 ${event.progress}%</span>
            <span>${formatShortDate(event.endDate)} 종료</span>
          </div>
        </article>
      `,
    )
    .join("");
}

function renderUpcoming(upcoming) {
  els.upcomingCount.textContent = `${upcoming.length}건`;
  const soon = upcoming.slice(0, 4);

  if (!soon.length) {
    els.upcomingList.innerHTML = `<div class="empty-state">다가오는 일정이 없습니다.</div>`;
    return;
  }

  els.upcomingList.innerHTML = soon
    .map(
      (event) => `
        <article class="compact-item">
          <div class="date-badge">
            <span>${event.startDate.getDate()}</span>
            <small>${event.startDate.getMonth() + 1}월</small>
          </div>
          <div>
            <h3>${escapeHtml(event.title)}</h3>
            <p>${formatRange(event)} · D-${diffDays(today, event.startDate)}</p>
          </div>
        </article>
      `,
    )
    .join("");
}

function renderTimeline() {
  const keyword = els.searchInput.value.trim().toLowerCase();
  const status = els.statusFilter.value;
  const filtered = enrichedEvents.filter((event) => {
    const matchesKeyword = event.title.toLowerCase().includes(keyword);
    const matchesStatus = status === "all" || event.status === status;
    return matchesKeyword && matchesStatus;
  });

  if (!filtered.length) {
    els.eventTimeline.innerHTML = `<div class="empty-state">조건에 맞는 일정이 없습니다.</div>`;
    return;
  }

  els.eventTimeline.innerHTML = filtered
    .map(
      (event) => `
        <article class="timeline-item">
          <div class="timeline-date">${formatRange(event)}</div>
          <div>
            <h3>${escapeHtml(event.title)}</h3>
            <p>${event.days}일간 · ${getTimelineHint(event)}</p>
          </div>
          <span class="pill ${event.status}">${getStatusLabel(event.status)}</span>
        </article>
      `,
    )
    .join("");
}

function renderCalendar() {
  if (!enrichedEvents.length) {
    els.calendarGrid.innerHTML = `<div class="empty-state">표시할 일정이 없습니다.</div>`;
    return;
  }

  const months = getMonthsInRange(enrichedEvents);
  els.calendarGrid.innerHTML = months.map(renderMonth).join("");
}

function renderMonth(monthDate) {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const leadingDays = firstDay.getDay();
  const days = [];

  for (let i = 0; i < leadingDays; i += 1) {
    days.push(`<span class="day is-muted"></span>`);
  }

  for (let day = 1; day <= lastDay.getDate(); day += 1) {
    const date = new Date(year, month, day);
    const matchingEvents = enrichedEvents.filter((event) => isDateInRange(date, event));
    const classNames = ["day"];
    if (matchingEvents.length) classNames.push("has-event");
    if (isSameDate(date, today)) classNames.push("today");

    days.push(
      `<span class="${classNames.join(" ")}" title="${escapeHtml(
        matchingEvents.map((event) => event.title).join(", "),
      )}">${day}</span>`,
    );
  }

  return `
    <article class="month-card">
      <h3>${year}년 ${month + 1}월</h3>
      <div class="weekdays" aria-hidden="true">
        <span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span>
      </div>
      <div class="days">${days.join("")}</div>
    </article>
  `;
}

function parseDate(value) {
  const normalized = String(value).trim();
  const dateMatch = normalized.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  const gvizDateMatch = normalized.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})\)$/);

  if (gvizDateMatch) {
    const [, year, monthIndex, day] = gvizDateMatch.map(Number);
    return new Date(year, monthIndex, day);
  }

  if (!dateMatch) return null;

  const [, year, month, day] = dateMatch.map(Number);
  return new Date(year, month - 1, day);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function diffDays(start, end) {
  return Math.round((startOfDay(end) - startOfDay(start)) / MS_PER_DAY);
}

function getStatus(start, end) {
  if (today < start) return "upcoming";
  if (today > end) return "done";
  return "active";
}

function getProgress(start, end) {
  if (today < start) return 0;
  if (today > end) return 100;
  const total = diffDays(start, end) + 1;
  const elapsed = diffDays(start, today) + 1;
  return Math.min(100, Math.max(0, Math.round((elapsed / total) * 100)));
}

function formatFullDate(date) {
  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

function formatClock(date) {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatShortDate(date) {
  return `${date.getMonth() + 1}.${date.getDate()}`;
}

function formatRange(event) {
  return event.start === event.end
    ? formatShortDate(event.startDate)
    : `${formatShortDate(event.startDate)} - ${formatShortDate(event.endDate)}`;
}

function getStatusLabel(status) {
  return {
    active: "진행 중",
    upcoming: "예정",
    done: "종료",
  }[status];
}

function getRemainingText(event) {
  const remaining = diffDays(today, event.endDate);
  if (remaining === 0) return "오늘 종료";
  return `${remaining}일 남음`;
}

function getTimelineHint(event) {
  if (event.status === "active") return getRemainingText(event);
  if (event.status === "upcoming") return `${diffDays(today, event.startDate)}일 뒤 시작`;
  return `${diffDays(event.endDate, today)}일 전 종료`;
}

function getMonthsInRange(items) {
  const start = new Date(Math.min(...items.map((event) => event.startDate)));
  const end = new Date(Math.max(...items.map((event) => event.endDate)));
  const months = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);

  while (cursor <= end) {
    months.push(new Date(cursor));
    cursor.setMonth(cursor.getMonth() + 1);
  }

  return months;
}

function isDateInRange(date, event) {
  return startOfDay(date) >= event.startDate && startOfDay(date) <= event.endDate;
}

function isSameDate(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char];
  });
}

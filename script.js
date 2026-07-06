const events = [
  { start: "2026-06-09", end: "2026-06-15", title: "기말고사" },
  { start: "2026-06-16", end: "2026-06-22", title: "보강기간" },
  { start: "2026-06-22", end: "2026-07-03", title: "재입학 신청기간" },
  { start: "2026-06-23", end: "2026-07-06", title: "하계 계절학기" },
  { start: "2026-06-23", end: "2026-08-31", title: "미등록 휴학기간" },
  { start: "2026-06-23", end: "2026-06-23", title: "하계방학" },
  { start: "2026-06-25", end: "2026-06-30", title: "성적공시 및 정정" },
  { start: "2026-07-13", end: "2026-08-31", title: "휴학연기 신청기간" },
  { start: "2026-07-13", end: "2026-07-17", title: "복학기간" },
  { start: "2026-07-29", end: "2026-07-31", title: "예비수강 신청기간" },
];

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const today = startOfDay(new Date());
const enrichedEvents = events
  .map((event) => {
    const start = parseDate(event.start);
    const end = parseDate(event.end);
    return {
      ...event,
      startDate: start,
      endDate: end,
      days: diffDays(start, end) + 1,
      status: getStatus(start, end),
      progress: getProgress(start, end),
    };
  })
  .sort((a, b) => a.startDate - b.startDate);

const els = {
  todayDate: document.querySelector("#todayDate"),
  todayStatus: document.querySelector("#todayStatus"),
  statsGrid: document.querySelector("#statsGrid"),
  activeEvents: document.querySelector("#activeEvents"),
  upcomingList: document.querySelector("#upcomingList"),
  upcomingCount: document.querySelector("#upcomingCount"),
  eventTimeline: document.querySelector("#eventTimeline"),
  calendarGrid: document.querySelector("#calendarGrid"),
  searchInput: document.querySelector("#searchInput"),
  statusFilter: document.querySelector("#statusFilter"),
};

renderDashboard();
els.searchInput.addEventListener("input", renderTimeline);
els.statusFilter.addEventListener("change", renderTimeline);

function renderDashboard() {
  const active = enrichedEvents.filter((event) => event.status === "active");
  const upcoming = enrichedEvents.filter((event) => event.status === "upcoming");
  const nextEvent = upcoming[0];

  els.todayDate.textContent = formatFullDate(today);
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
  const done = enrichedEvents.filter((event) => event.status === "done");
  const longest = enrichedEvents.reduce((max, event) => (event.days > max.days ? event : max));
  const stats = [
    ["전체 일정", `${enrichedEvents.length}건`, "스프레드시트 등록 기준"],
    ["진행 중", `${active.length}건`, active.length ? "오늘 포함 일정" : "현재 진행 일정 없음"],
    ["예정 일정", `${upcoming.length}건`, upcoming[0] ? `${upcoming[0].title}부터 시작` : "예정 없음"],
    ["가장 긴 일정", `${longest.days}일`, longest.title],
  ];

  els.statsGrid.innerHTML = stats
    .map(
      ([label, value, hint]) => `
        <article class="stat-card">
          <span>${label}</span>
          <strong>${value}</strong>
          <small>${hint}</small>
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
          <h3>${event.title}</h3>
          <p>${formatRange(event)} · ${getRemainingText(event)}</p>
          <div class="progress-track" aria-label="${event.title} 진행률">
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
            <h3>${event.title}</h3>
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
            <h3>${event.title}</h3>
            <p>${event.days}일간 · ${getTimelineHint(event)}</p>
          </div>
          <span class="pill ${event.status}">${getStatusLabel(event.status)}</span>
        </article>
      `,
    )
    .join("");
}

function renderCalendar() {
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
      `<span class="${classNames.join(" ")}" title="${matchingEvents
        .map((event) => event.title)
        .join(", ")}">${day}</span>`,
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
  const [year, month, day] = value.split("-").map(Number);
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

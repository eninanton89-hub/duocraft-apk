const MONTH_NAMES = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря"
];

function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

function getDaysInMonth(year, month) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function getTimePhase(timeMinutes) {
  const safeMin = Number.isFinite(timeMinutes) ? timeMinutes : 0;
  const hour = Math.floor((((safeMin % 1440) + 1440) % 1440) / 60);
  if (hour >= 5 && hour < 11) return "утро";
  if (hour >= 11 && hour < 17) return "день";
  if (hour >= 17 && hour < 22) return "вечер";
  return "ночь";
}

function getAtmosphereNote(phase) {
  const notes = {
    утро: "Холодный рассвет и утренний туман.",
    день: "Ясный дневной свет и слышны звуки вокруг.",
    вечер: "Сумерки сгущаются, тени становятся длиннее.",
    ночь: "Глубокая ночь, темно и тихо."
  };
  return notes[phase] || "";
}

function formatClock(timeMinutes) {
  const safeMin = Number.isFinite(timeMinutes) ? timeMinutes : 0;
  const norm = ((safeMin % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, "0");
  const mm = String(norm % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatFullDateTime(state) {
  if (!state) return "";
  const monthIdx = Math.min(Math.max((state.month || 1) - 1, 0), 11);
  const monthName = MONTH_NAMES[monthIdx];
  return `${state.day || 1} ${monthName} ${state.year || 1240} г., ${formatClock(state.timeMinutes)}`;
}

function advanceTime(state, addMinutes) {
  if (!state || !Number.isFinite(addMinutes) || addMinutes <= 0) return;
  let total = (Number.isFinite(state.timeMinutes) ? state.timeMinutes : 0) + Math.floor(addMinutes);

  while (total >= 1440) {
    total -= 1440;
    state.day = (state.day || 1) + 1;
    const maxDays = getDaysInMonth(state.year || 1240, state.month || 1);
    if (state.day > maxDays) {
      state.day = 1;
      state.month = (state.month || 1) + 1;
      if (state.month > 12) {
        state.month = 1;
        state.year = (state.year || 1240) + 1;
      }
    }
  }

  state.timeMinutes = total;
}

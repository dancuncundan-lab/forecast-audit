"use strict";

const $ = id => document.getElementById(id);
const sample = $("sample").textContent.trim() + "\n";
const pageSize = 10;
const maxBytes = 8 * 1024 * 1024;
let lang = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "ru";
let data = ForecastAudit.auditCsv(sample);
let source = null, problem = null, filter = "all", page = 0, expanded = 2;
let requestNumber = 0;

const words = {
  title: ["Проверка прогнозов", "Forecast review"],
  local: ["Данные остаются на устройстве", "Data stays on this device"],
  open: ["Открыть CSV", "Open CSV"],
  save: ["Отчёт JSON", "Export JSON"],
  demo: ["Вернуть пример", "Restore demo"],
  sample: ["Вымышленные данные", "Synthetic data"],
  template: ["Скачать пример CSV", "Download sample CSV"],
  coverage: ["Результаты проверки", "Audit summary"],
  total: ["всего", "total"],
  all: ["Все", "All"],
  scored: ["В расчёте", "Scored"],
  rejected: ["Исключены", "Rejected"],
  pending: ["Ждут факта", "Pending"],
  mae: ["Средняя абсолютная ошибка", "Mean absolute error"],
  rmse: ["Среднеквадратичная ошибка", "Root mean squared error"],
  bias: ["Среднее смещение", "Mean signed error"],
  model: ["Модель", "Model"],
  reference: ["База", "Baseline"],
  noBaseline: ["Нет базового прогноза для сравнения", "No baseline provided"],
  noScores: ["Нет завершённых прогнозов без ошибок", "No valid completed forecasts"],
  zero: ["У базового прогноза нулевая ошибка", "The baseline has zero error"],
  tie: ["Одинаковая средняя ошибка", "Equal mean absolute errors"],
  lower: ["Ошибка модели на {x} ниже базовой", "Model error is {x} lower than baseline"],
  higher: ["Ошибка модели на {x} выше базовой", "Model error is {x} higher than baseline"],
  journal: ["Журнал прогнозов", "Forecast log"],
  series: ["Ряд", "Series"],
  issued: ["Выпуск, UTC", "Issued, UTC"],
  prediction: ["Прогноз", "Forecast"],
  actual: ["Факт", "Actual"],
  error: ["Абс. ошибка", "Abs. error"],
  status: ["Результат", "Result"],
  details: ["Подробнее о прогнозе", "Forecast details"],
  next: ["Вперёд", "Next"],
  previous: ["Назад", "Previous"],
  of: ["из", "of"],
  format: ["Как подготовить свой CSV", "Prepare your CSV"],
  schema: [
    "Сохраните таблицу в UTF-8 до 8 МБ. Разделитель — запятая или точка с запятой. Дробные числа пишите через точку. Для каждой строки укажите ряд, момент доступности последних данных, время выпуска, срок прогноза, момент получения факта, прогноз и факт. Время записывайте в формате 2026-02-03T09:00:00Z или с явным смещением часового пояса. Если результата ещё нет, оставьте observed_at и actual пустыми. Столбец baseline можно удалить целиком.",
    "Use UTF-8 up to 8 MiB with comma or semicolon separators and a decimal point. Supply the series, latest input availability, issue time, target time, outcome availability, prediction and actual value. Use timestamps like 2026-02-03T09:00:00Z or include an explicit UTC offset. If the outcome is pending, leave observed_at and actual empty. You can omit the entire baseline column."
  ],
  caveat: [
    "Проверка опирается на указанные времена и не видит, как обучена модель. Сравнивайте ряды в одинаковых единицах. Отчёт JSON включает данные строк. Храните его так же бережно, как исходный файл.",
    "This checks declared timestamps only. It cannot inspect model training. Compare series measured in the same units. JSON exports include row data and should be handled with the same care as the input."
  ],
  privacy: ["Без сетевых запросов и сохранения данных в браузере", "No network requests or browser storage"],
  scoredLabel: ["Учтён", "Scored"],
  pendingLabel: ["Ждёт факта", "Pending"],
  valid: ["Времена согласованы. Прогноз участвует в расчёте ошибок.", "Timestamps are consistent. This forecast contributes to the metrics."],
  waiting: ["Пока нет фактического значения и времени его получения. Прогноз не влияет на метрики.", "Waiting for the outcome and its availability time. This forecast does not affect metrics."],
  known: ["Данные доступны", "Inputs available"],
  issue: ["Прогноз выпущен", "Forecast issued"],
  target: ["Срок прогноза", "Target time"],
  observed: ["Факт получен", "Outcome available"],
  late: ["Данные поступили на {x} мин позже выпуска прогноза. Строка исключена из расчёта.", "Inputs arrived {x} min after the forecast was issued. This row is excluded."],
  invalid: ["Ошибка ввода. На экране остался предыдущий отчёт.", "Input error. The previous report is still shown."],
  at: ["Запись CSV", "CSV record"],
  LARGE: ["Файл больше 8 МБ. Для больших таблиц используйте CLI.", "File exceeds 8 MiB. Use the CLI for larger files."],
  READ: ["Не удалось прочитать CSV в UTF-8.", "Unable to read this file as UTF-8 CSV."],
  BAD_HEADER: ["Проверьте названия и состав столбцов по образцу CSV.", "Check the header against the sample CSV."],
  BAD_QUOTES: ["Проверьте экранирование кавычек.", "Check the quoting of the fields."],
  WRONG_WIDTH: ["Неверное число полей.", "Unexpected number of fields."],
  EMPTY_FILE: ["Файл пуст.", "The file is empty."],
  NO_RECORDS: ["В таблице нет данных.", "The file has no data rows."]
};
const reasons = {
  LATE_INPUT: ["Поздние данные", "Late input", "На момент выпуска часть данных ещё не была доступна.", "Some inputs became available after the forecast was issued."],
  NON_FUTURE_TARGET: ["Неверный срок", "Invalid horizon", "Срок прогноза должен быть позже выпуска.", "The target must be later than the issue time."],
  EARLY_OUTCOME: ["Ранний факт", "Early outcome", "Фактическое значение записано раньше срока прогноза.", "The outcome was available before the target time."],
  DUPLICATE: ["Дубликат", "Duplicate", "У ряда несколько прогнозов с одинаковым временем выпуска и сроком. Исключены все копии.", "More than one forecast has the same series, issue and target time. All copies are excluded."],
  INCOMPLETE_OUTCOME: ["Неполный факт", "Partial outcome", "Заполните или очистите оба поля actual и observed_at.", "Supply or clear both actual and observed_at."]
};
for (const field of ["series", "known_at", "issued_at", "target_at", "observed_at", "prediction", "actual", "baseline"]) {
  reasons["BAD_" + field.toUpperCase()] = ["Ошибка поля", "Invalid field",
    "Проверьте поле " + field + " и формат значения.", "Check the value and format of " + field + "."];
}
function tr(key) { return words[key][lang === "ru" ? 0 : 1]; }
function fmt(n, places = 3) {
  if (n == null) return "—";
  const abs = Math.abs(n);
  const scientific = abs >= 1e6 || (abs !== 0 && abs < Math.pow(10, -places));
  return n.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
    maximumFractionDigits: places, notation: scientific ? "scientific" : "standard"
  });
}
function time(ms, full = false) {
  if (ms === null) return "—";
  const iso = new Date(ms).toISOString();
  if (full) return iso.replace("T", " ").replace(".000Z", "Z");
  return iso.slice(0, 10) + " · " + iso.slice(11, 16);
}
function el(tag, css, value) {
  const node = document.createElement(tag);
  if (css) node.className = css;
  if (value !== undefined) node.textContent = value;
  return node;
}
function paintSummary() {
  const { counts, metrics: m } = data;
  $("total").textContent = counts.total;
  $("legend").replaceChildren();
  $("ring").replaceChildren();
  let start = 0;
  const keys = ["scored", "rejected", "pending"];
  const colors = ["var(--teal)", "var(--coral)", "var(--gold)"];
  const multiple = keys.filter(k => counts[k]).length > 1;
  keys.forEach((key, i) => {
    const label = el("div", key);
    label.append(el("i"), el("span", "", tr(key)), el("b", "", counts[key]));
    $("legend").append(label);
    if (!counts[key]) return;
    const portion = 100 * counts[key] / counts.total;
    const arc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    const gap = multiple ? Math.min(0.9, portion / 3) : 0;
    const props = {cx: 50, cy: 50, r: 43, pathLength: 100, stroke: colors[i], "stroke-width": 11,
      "stroke-dasharray": (portion - gap) + " 100", "stroke-dashoffset": -start};
    for (const [name, value] of Object.entries(props)) arc.setAttribute(name, value);
    $("ring").append(arc);
    start += portion;
  });
  $("bars").replaceChildren();
  const values = [m?.mae, m?.baselineMae];
  const max = Math.max(...values.map(v => v || 0));
  values.forEach((v, i) => {
    const bar = el("div", "bar"), track = el("div", "track"), fill = el("div");
    fill.style.width = (max && v ? v / max * 100 : 0) + "%";
    track.append(fill);
    bar.append(el("span", "", tr(i ? "reference" : "model")), track, el("b", "", fmt(v)));
    $("bars").append(bar);
  });
  const skill = $("skill");
  skill.className = "";
  if (!m) skill.textContent = tr("noScores");
  else if (m.baselineMae === null) skill.textContent = tr("noBaseline");
  else if (m.baselineMae === 0) skill.textContent = tr("zero");
  else if (m.skill === null) skill.textContent = "—";
  else if (Math.abs(m.skill) < 1e-12) skill.textContent = tr("tie");
  else {
    const percentage = Math.abs(m.skill) * 100;
    const value = Number.isFinite(percentage) ? fmt(percentage, 1) + "%" : "> 10³⁰⁸%";
    skill.className = m.skill > 0 ? "good" : "worse";
    skill.textContent = tr(m.skill > 0 ? "lower" : "higher").replace("{x}", value);
  }
  $("rmse").textContent = fmt(m?.rmse);
  $("bias").textContent = (m?.bias > 0 ? "+" : "") + fmt(m?.bias);
}

function makeDetail(r) {
  const line = el("tr", "detail " + r.status);
  line.id = "detail-" + r.index;
  const cell = el("td"), box = el("div", "detail-box");
  cell.colSpan = 8;
  if (r.status !== "rejected") box.append(el("p", "", tr(r.status === "pending" ? "waiting" : "valid")));
  for (const code of r.issues) {
    const delay = (r.known - r.issued) / 60000;
    const message = code === "LATE_INPUT" && Number.isInteger(delay) ?
      tr("late").replace("{x}", fmt(delay)) : reasons[code][lang === "ru" ? 2 : 3];
    box.append(el("p", "", message));
  }
  const timeline = el("div", "timeline");
  const events = [
    ["known", r.known, ["LATE_INPUT", "BAD_KNOWN_AT"]],
    ["issue", r.issued, ["BAD_ISSUED_AT"]],
    ["target", r.target, ["NON_FUTURE_TARGET", "BAD_TARGET_AT"]],
    ["observed", r.observed, ["EARLY_OUTCOME", "BAD_OBSERVED_AT", "INCOMPLETE_OUTCOME"]]
  ];
  for (const [key, at, issues] of events) {
    const flag = issues.some(code => r.issues.includes(code));
    const event = el("div", flag ? "event flag" : "event");
    event.append(el("span", "", tr(key)), el("b", "", time(at, true)));
    timeline.append(event);
  }
  box.append(timeline);
  const values = [["prediction", r.prediction], ["actual", r.actual], ["error", r.absError], ["reference", r.baseline]];
  box.append(el("div", "raw", values.map(([k, v]) => tr(k) + " " + fmt(v, 6)).join("  ·  ")));
  cell.append(box);
  line.append(cell);
  return line;
}

function makeRow(r) {
  const line = el("tr", "record " + r.status + (r.index === expanded ? " active" : ""));
  const series = el("td");
  const name = el("bdi", "", r.series || "—");
  name.title = r.series;
  series.append(name);
  const issued = el("td", "", time(r.issued));
  issued.title = time(r.issued, true);
  line.append(el("td", "", r.index), series, issued);
  for (const v of [r.prediction, r.actual, r.absError]) {
    const cell = el("td", "num", fmt(v));
    if (v != null) cell.title = String(v);
    line.append(cell);
  }
  const status = el("td");
  const label = r.issues.length ? reasons[r.issues[0]][lang === "ru" ? 0 : 1] : tr(r.status + "Label");
  status.append(el("span", "pill", label + (r.issues.length > 1 ? " +" + (r.issues.length - 1) : "")));
  const cell = el("td", "arrow-cell"), button = el("button");
  button.id = "toggle-" + r.index;
  button.setAttribute("aria-label", tr("details") + " #" + r.index);
  button.setAttribute("aria-expanded", String(r.index === expanded));
  if (r.index === expanded) button.setAttribute("aria-controls", "detail-" + r.index);
  const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  icon.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(icon.namespaceURI, "use");
  use.setAttribute("href", "#chevron");
  icon.append(use);
  button.append(icon);
  cell.append(button);
  line.append(status, cell);
  line.addEventListener("click", event => {
    const keyboard = event.detail === 0;
    expanded = expanded === r.index ? null : r.index;
    paintRows();
    if (keyboard) $("toggle-" + r.index).focus();
  });
  return line;
}

function paintRows() {
  const rows = filter === "all" ? data.rows : data.rows.filter(r => r.status === filter);
  const from = page * pageSize, to = Math.min(from + pageSize, rows.length);
  const fragment = document.createDocumentFragment();
  for (const row of rows.slice(from, to)) {
    fragment.append(makeRow(row));
    if (expanded === row.index) fragment.append(makeDetail(row));
  }
  $("rows").replaceChildren(fragment);
  $("page-count").textContent = (rows.length ? from + 1 : 0) + "–" + to + " " + tr("of") + " " + rows.length;
  $("previous").disabled = page === 0;
  $("next").disabled = to >= rows.length;
  $("previous").parentElement.hidden = rows.length <= pageSize;
}

function paintFilters() {
  $("filters").replaceChildren();
  $("filters").setAttribute("aria-label", tr("status"));
  for (const key of ["all", "scored", "rejected", "pending"]) {
    const count = key === "all" ? data.counts.total : data.counts[key];
    const button = el("button", "", tr(key));
    button.append(el("span", "", count));
    button.disabled = !count;
    button.setAttribute("aria-pressed", String(key === filter));
    button.addEventListener("click", () => {
      filter = key;
      page = 0;
      expanded = key === "rejected" ? data.rows.find(r => r.status === key)?.index : null;
      for (const b of $("filters").children) b.setAttribute("aria-pressed", String(b === button));
      paintRows();
    });
    $("filters").append(button);
  }
}

function paintError() {
  $("error").hidden = !problem;
  if (!problem) return;
  const record = problem.record ? " " + tr("at") + " " + problem.record + "." : "";
  $("error").textContent = tr("invalid") + " " + tr(words[problem.code] ? problem.code : "READ") + record;
}
function paint() {
  document.documentElement.lang = lang;
  for (const n of document.querySelectorAll("[data-i18n]")) n.textContent = tr(n.dataset.i18n);
  for (const key of ["ru", "en"]) $(key).setAttribute("aria-pressed", String(key === lang));
  $("filename").textContent = source || "demo.csv · " + tr("sample");
  $("demo").textContent = tr(source || problem ? "demo" : "template");
  paintError();
  paintSummary();
  paintFilters();
  paintRows();
}
function loadCsv(csv, name) {
  data = ForecastAudit.auditCsv(csv);
  source = name;
  filter = "all";
  page = 0;
  problem = null;
  expanded = data.rows.slice(0, pageSize).find(r => r.status === "rejected")?.index ?? null;
  paint();
}
function download(name, type, content) {
  const a = document.createElement("a");
  const url = URL.createObjectURL(new Blob([content], {type}));
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("previous").onclick = () => { page--; expanded = null; paintRows(); };
$("next").onclick = () => { page++; expanded = null; paintRows(); };
for (const key of ["ru", "en"]) $(key).onclick = () => { lang = key; paint(); };
$("save").onclick = () => download("forecast-audit.json", "application/json", JSON.stringify(data, null, 2));
$("template").onclick = () => download("demo.csv", "text/csv;charset=utf-8", sample);
$("demo").onclick = () => {
  requestNumber++;
  if (source || problem) loadCsv(sample, null);
  else $("template").click();
};
$("open").onclick = () => $("upload-input").click();
$("upload-input").onchange = async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  const id = ++requestNumber;
  try {
    if (file.size > maxBytes) throw new ForecastAudit.InputError("LARGE");
    const bytes = await file.arrayBuffer();
    if (id !== requestNumber) return;
    loadCsv(new TextDecoder("utf-8", {fatal:true}).decode(bytes), file.name);
  } catch (error) {
    if (id !== requestNumber) return;
    problem = error instanceof ForecastAudit.InputError ? error : {code:"READ"};
    paintError();
    $("demo").textContent = tr("demo");
  }
};
paint();

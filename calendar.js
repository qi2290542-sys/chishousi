const calendar = document.querySelector('#calendar');
const calendarStatus = document.querySelector('#calendar-status');
const monthTitle = document.querySelector('#month-title');
const selectedDate = document.querySelector('#selected-date');
const offerList = document.querySelector('#offers');
const offerCount = document.querySelector('#offer-count');
const previous = document.querySelector('#previous');
const next = document.querySelector('#next');
const selectToday = document.querySelector('#today');

const shanghaiDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
const dateLabel = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric', weekday: 'long',
});
const priceLabel = new Intl.NumberFormat('zh-CN', {
  style: 'currency', currency: 'CNY', minimumFractionDigits: 0, maximumFractionDigits: 2,
});

let chosen = todayInShanghai();
let month = chosen.slice(0, 7);
let monthRequest;
let dayRequest;

function todayInShanghai() {
  const fields = Object.fromEntries(shanghaiDate.formatToParts().map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderCalendar() {
  const [year, number] = month.split('-').map(Number);
  const offset = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7;
  const dayCount = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const today = todayInShanghai();
  const cells = document.createDocumentFragment();

  monthTitle.textContent = `${year}年${number}月`;
  selectToday.disabled = chosen === today;
  previous.disabled = month === '1000-01';
  next.disabled = month === '9999-12';

  for (let i = 0; i < offset; i += 1) {
    const blank = element('span');
    blank.setAttribute('aria-hidden', 'true');
    cells.append(blank);
  }
  for (let day = 1; day <= dayCount; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const button = element('button', 'day', day);
    button.type = 'button';
    button.dataset.date = date;
    button.dataset.label = dateLabel.format(new Date(`${date}T00:00:00Z`));
    button.setAttribute('aria-label', button.dataset.label);
    button.setAttribute('aria-pressed', String(date === chosen));
    if (date === today) button.setAttribute('aria-current', 'date');
    cells.append(button);
  }
  calendar.replaceChildren(cells);
}

let snapshot;
async function getJson(path) {
  snapshot ??= fetch('./offers.json').then(response => {
    if (!response.ok) throw new Error('无法读取优惠数据');
    return response.json();
  }).catch(error => { snapshot = undefined; throw error; });
  const {brands, offers} = await snapshot;
  const params = new URL(path, location.origin).searchParams;
  const active = date => offers.filter(row => row.start_date <= date && date <= row.end_date);
  if (params.has('date')) return {brands, offers: active(params.get('date'))};
  const month = params.get('month');
  const days = {};
  for (let day = 1; day <= 31; day++) {
    const date = month + '-' + String(day).padStart(2, '0');
    days[date] = active(date).length;
  }
  return {days};
}

async function loadMonth() {
  monthRequest?.abort();
  const controller = new AbortController();
  monthRequest = controller;
  calendarStatus.textContent = '正在查询本月优惠日期…';

  try {
    const { days } = await getJson(`/api/calendar?month=${month}`, controller.signal);
    if (controller.signal.aborted) return;
    for (const button of calendar.querySelectorAll('button')) {
      const count = days[button.dataset.date] || 0;
      button.classList.toggle('has-offers', count > 0);
      button.setAttribute('aria-label', count ? `${button.dataset.label}，${count} 项优惠` : button.dataset.label);
    }
    const dot = element('span', 'legend-dot');
    dot.setAttribute('aria-hidden', 'true');
    calendarStatus.replaceChildren(dot, '有已收录优惠');
  } catch {
    if (controller.signal.aborted) return;
    const retry = element('button', 'retry', '重试');
    retry.type = 'button';
    retry.addEventListener('click', loadMonth);
    calendarStatus.replaceChildren('暂时无法读取优惠日期。', retry);
  }
}

function renderOffer(offer) {
  const card = element('li', 'offer-card');
  const top = element('div', 'item-top');
  const name = element('h4', 'item-name', offer.item_name);
  const prices = element('div', 'prices');
  const original = element('span', 'original-price');
  original.append('原价 ');
  if (offer.original_price_fen === null) {
    original.append('未公布');
  } else {
    original.append(element('s', '', priceLabel.format(offer.original_price_fen / 100)));
  }
  prices.append(original);
  if (offer.sale_price_fen !== null) prices.append(element('strong', '', priceLabel.format(offer.sale_price_fen / 100)));
  top.append(name, prices);
  card.append(top);

  const details = [
    offer.promotion,
    offer.category,
    offer.store_scope,
    offer.pricing_terms,
    offer.terms,
  ].filter(Boolean);
  if (details.length) card.append(element('p', 'item-details', [...new Set(details)].join(' · ')));

  if (/^https?:\/\//i.test(offer.source_url)) {
    const source = element('a', 'source-link', '查看原帖');
    source.href = offer.source_url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    card.append(source);
  }

  return card;
}

function renderOffers(brands, offers) {
  const sections = document.createDocumentFragment();
  for (const brand of brands) {
    const entries = offers.filter(offer => offer.brand === brand.name);
    const section = element('section', 'brand-section');
    section.append(element('h3', 'brand-title', brand.display_name));
    if (entries.length) {
      const list = element('ul', 'offer-list');
      list.append(...entries.map(renderOffer));
      section.append(list);
    } else {
      section.append(element('p', 'brand-empty', '这一天暂未收录优惠'));
    }
    sections.append(section);
  }
  if (!brands.length) sections.append(element('p', 'status-message', '暂无已核实的品牌来源'));
  offerList.replaceChildren(sections);
  offerCount.textContent = `${offers.length} 项优惠`;
  offerCount.hidden = offers.length === 0;
}

async function loadDay() {
  dayRequest?.abort();
  const controller = new AbortController();
  dayRequest = controller;
  selectedDate.textContent = dateLabel.format(new Date(`${chosen}T00:00:00Z`));
  offerList.setAttribute('aria-busy', 'true');
  offerList.replaceChildren(element('p', 'status-message', '正在读取当日优惠…'));
  offerCount.hidden = true;

  try {
    const { brands, offers } = await getJson(`/api/offers?date=${chosen}`, controller.signal);
    if (!controller.signal.aborted) renderOffers(brands, offers);
  } catch {
    if (controller.signal.aborted) return;
    const retry = element('button', 'retry', '重试');
    retry.type = 'button';
    retry.addEventListener('click', loadDay);
    offerList.replaceChildren(element('p', 'status-message', '优惠数据暂时无法读取。'), retry);
  } finally {
    if (!controller.signal.aborted) offerList.setAttribute('aria-busy', 'false');
  }
}

function choose(date) {
  const nextMonth = date.slice(0, 7);
  const changedMonth = nextMonth !== month;
  chosen = date;
  month = nextMonth;
  if (changedMonth) {
    renderCalendar();
    loadMonth();
  } else {
    for (const button of calendar.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.date === chosen));
    }
    selectToday.disabled = chosen === todayInShanghai();
  }
  loadDay();
}

function moveMonth(amount) {
  const [year, number] = month.split('-').map(Number);
  const newMonth = new Date(Date.UTC(year, number - 1 + amount, 1)).toISOString().slice(0, 7);
  choose(`${newMonth}-01`);
}

calendar.addEventListener('click', event => {
  const button = event.target.closest('button[data-date]');
  if (button) choose(button.dataset.date);
});
previous.addEventListener('click', () => moveMonth(-1));
next.addEventListener('click', () => moveMonth(1));
selectToday.addEventListener('click', () => choose(todayInShanghai()));

renderCalendar();
loadMonth();
loadDay();

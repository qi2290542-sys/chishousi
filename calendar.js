const calendar = document.querySelector('#calendar');
const calendarStatus = document.querySelector('#calendar-status');
const monthTitle = document.querySelector('#month-title');
const selectedDate = document.querySelector('#selected-date');
const offerList = document.querySelector('#offers');
const brandTabs = document.querySelector('#brand-tabs');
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
let activeBrand;
let dailyOffers;

const brandLabels = new Map([['金匠', '金匠寿司'], ['寿司郎', '寿司郎'], ['滨寿司', '滨寿司']]);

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

function appendStoreRow(stores, label, value, fallback) {
  const names = value?.split('、').map(name => name.replace(/（上海市[^）]*）/u, '').trim()).filter(Boolean) ?? [];
  const description = element('dd', '', names.length < 2 ? names[0] ?? fallback : '');
  if (names.length > 1) {
    const list = element('ul', 'store-list');
    list.setAttribute('role', 'list');
    list.append(...names.map(name => element('li', '', name)));
    description.append(list);
  }
  stores.append(element('dt', '', label), description);
}

function renderOffer(offer) {
  const card = element('li', 'offer-card');
  const top = element('div', 'item-top');
  const name = element('h3', 'item-name', offer.item_name);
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

  const details = [offer.promotion, offer.category, offer.pricing_terms, offer.terms]
    .map(value => value?.replace(/(?:数量有限[，,、\s]*)?售完即止[。；;，,]?/g, '').replace(/[；;，,、\s]+$/, '').trim())
    .filter(Boolean);
  if (details.length) card.append(element('p', 'item-details', [...new Set(details)].join(' · ')));

  const stores = element('dl', 'store-details');
  const participating = offer.participating_stores?.trim();
  const excluded = offer.excluded_stores?.trim();
  const unknown = (!participating && !excluded) || participating?.startsWith('上海门店适用情况待确认');
  if (unknown) {
    const legacyScope = offer.store_scope?.trim();
    appendStoreRow(stores, '门店范围', legacyScope?.startsWith('上海门店适用情况待确认') ? null : legacyScope,
      '上海门店待确认');
  } else {
    appendStoreRow(stores, '参与门店', participating, '待确认');
    appendStoreRow(stores, '不参与门店', excluded, '待确认');
  }
  card.append(stores);
  if (unknown || !participating || !excluded) {
    card.append(element('p', 'store-confirm', '到店前请向门店确认此优惠。'));
  }

  if (/^https?:\/\//i.test(offer.source_url)) {
    const source = element('a', 'source-link', '查看原帖');
    source.href = offer.source_url;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    card.append(source);
  }

  return card;
}

function selectBrand(tab, focus = false) {
  activeBrand = tab.dataset.brand;
  for (const button of brandTabs.children) {
    const selected = button === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
  }
  offerList.setAttribute('aria-labelledby', tab.id);
  if (focus) tab.focus();
  if (!dailyOffers) return;

  const entries = dailyOffers.filter(offer => offer.brand === activeBrand);
  if (entries.length) {
    const list = element('ul', 'offer-list');
    list.append(...entries.map(renderOffer));
    offerList.replaceChildren(list);
  } else {
    offerList.replaceChildren(element('p', 'brand-empty', '这一天暂未收录优惠'));
  }
  offerCount.textContent = `${entries.length} 项优惠`;
  offerCount.hidden = false;
}

function renderOffers(brands, offers) {
  dailyOffers = offers;
  if (!brands.length) {
    brandTabs.hidden = true;
    brandTabs.replaceChildren();
    offerList.removeAttribute('role');
    offerList.removeAttribute('aria-labelledby');
    offerList.replaceChildren(element('p', 'status-message', '暂无已核实的品牌来源'));
    return;
  }
  const names = brands.map(brand => brand.name);
  if (JSON.stringify(names) !== JSON.stringify([...brandTabs.children].map(tab => tab.dataset.brand))) {
    const buttons = brands.map((brand, index) => {
      const tab = element('button', 'brand-tab', brandLabels.get(brand.name) ?? brand.display_name);
      tab.type = 'button';
      tab.id = `brand-tab-${index}`;
      tab.dataset.brand = brand.name;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-controls', offerList.id);
      tab.addEventListener('click', () => selectBrand(tab));
      return tab;
    });
    brandTabs.replaceChildren(...buttons);
  }
  brandTabs.hidden = false;
  offerList.setAttribute('role', 'tabpanel');
  selectBrand([...brandTabs.children].find(tab => tab.dataset.brand === activeBrand) ?? brandTabs.firstElementChild);
}

brandTabs.addEventListener('keydown', event => {
  const tabs = [...brandTabs.children];
  const index = tabs.indexOf(event.target);
  if (index === -1) return;
  let nextIndex;
  switch (event.key) {
    case 'ArrowRight': nextIndex = (index + 1) % tabs.length; break;
    case 'ArrowLeft': nextIndex = (index + tabs.length - 1) % tabs.length; break;
    case 'Home': nextIndex = 0; break;
    case 'End': nextIndex = tabs.length - 1; break;
    default: return;
  }
  event.preventDefault();
  selectBrand(tabs[nextIndex], true);
});

async function loadDay() {
  dayRequest?.abort();
  dailyOffers = null;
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

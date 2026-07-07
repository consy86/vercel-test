const SERVICE_KEY =
  process.env.STOCK_API_KEY ||
  "97b17688ef877cfba0395a06a0898a5760f6e5579576605c7bdc51b5cd1fea2a";
const API_URL =
  "https://apis.data.go.kr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo";
const dailyCache = new Map();

function toNumber(value) {
  const number = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function normalizeItems(items) {
  if (!items) return [];
  return Array.isArray(items) ? items : [items];
}

function normalizeStock(item) {
  return {
    basDt: item.basDt,
    code: item.srtnCd,
    name: item.itmsNm,
    market: item.mrktCtg,
    close: toNumber(item.clpr),
    change: toNumber(item.vs),
    changeRate: toNumber(item.fltRt),
    open: toNumber(item.mkp),
    high: toNumber(item.hipr),
    low: toNumber(item.lopr),
    volume: toNumber(item.trqu),
    marketCap: toNumber(item.mrktTotAmt),
  };
}

async function callOpenApi(params = {}) {
  const searchParams = new URLSearchParams({
    serviceKey: SERVICE_KEY,
    pageNo: "1",
    numOfRows: "5000",
    resultType: "json",
    ...params,
  });

  const response = await fetch(`${API_URL}?${searchParams}`);
  if (!response.ok) {
    throw new Error(`OpenAPI HTTP ${response.status}`);
  }

  const data = await response.json();
  const header = data?.response?.header;
  if (header?.resultCode && header.resultCode !== "00") {
    throw new Error(`${header.resultCode}: ${header.resultMsg || "OpenAPI error"}`);
  }

  return normalizeItems(data?.response?.body?.items?.item);
}

async function fetchDailyStocks(basDt) {
  if (dailyCache.has(basDt)) {
    return dailyCache.get(basDt);
  }

  const items = await callOpenApi({ basDt });
  dailyCache.set(basDt, items);
  return items;
}

function dateToBasDt(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

function previousDate(basDt) {
  const date = new Date(
    Number(basDt.slice(0, 4)),
    Number(basDt.slice(4, 6)) - 1,
    Number(basDt.slice(6, 8))
  );
  date.setDate(date.getDate() - 1);
  return dateToBasDt(date);
}

async function fetchLatestDate() {
  const items = await callOpenApi();
  return items.reduce((latest, item) => {
    return String(item.basDt || "") > latest ? String(item.basDt || "") : latest;
  }, "");
}

module.exports = async function handler(req, res) {
  try {
    const code = String(req.query.code || "");
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ message: "종목 코드는 6자리 숫자여야 합니다." });
      return;
    }

    const latestDate = await fetchLatestDate();
    const history = [];
    let cursor = latestDate;
    let checkedDays = 0;

    while (history.length < 10 && checkedDays < 40) {
      const items = await fetchDailyStocks(cursor);
      const found = items.find((item) => item.srtnCd === code);

      if (found) {
        history.push(normalizeStock(found));
      }

      cursor = previousDate(cursor);
      checkedDays += 1;
    }

    history.reverse();

    res.status(200).json({
      code,
      name: history.at(-1)?.name || null,
      history,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

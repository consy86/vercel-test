const http = require("http");
const path = require("path");
const fs = require("fs");

const PORT = process.env.PORT || 3000;
const SERVICE_KEY =
  process.env.STOCK_API_KEY ||
  "97b17688ef877cfba0395a06a0898a5760f6e5579576605c7bdc51b5cd1fea2a";
const API_URL =
  "https://apis.data.go.kr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo";
const dailyCache = new Map();

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function toNumber(value) {
  const number = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(number) ? number : 0;
}

function normalizeItems(items) {
  if (!items) return [];
  return Array.isArray(items) ? items : [items];
}

async function callOpenApi(params) {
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

  return {
    totalCount: toNumber(data?.response?.body?.totalCount),
    items: normalizeItems(data?.response?.body?.items?.item),
  };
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

async function fetchDailyStocks(basDt) {
  if (dailyCache.has(basDt)) {
    return dailyCache.get(basDt);
  }

  const { items } = await callOpenApi({ basDt });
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

async function fetchTopStocks(sortBy = "price") {
  const sortKey = sortBy === "marketCap" ? "marketCap" : "close";
  const { items } = await callOpenApi();
  if (items.length === 0) {
    return { basDt: null, totalCount: 0, stocks: [] };
  }

  const latestDate = items.reduce((latest, item) => {
    return String(item.basDt || "") > latest ? String(item.basDt || "") : latest;
  }, "");

  const stocks = items
    .filter((item) => String(item.basDt || "") === latestDate)
    .map(normalizeStock)
    .filter((item) => item.close > 0)
    .sort((a, b) => b[sortKey] - a[sortKey])
    .slice(0, 50);

  return {
    basDt: latestDate,
    sortBy,
    totalCount: stocks.length,
    stocks,
  };
}

async function fetchStockHistory(code) {
  if (!/^\d{6}$/.test(code)) {
    throw new Error("종목 코드는 6자리 숫자여야 합니다.");
  }

  const latest = await fetchTopStocks();
  if (!latest.basDt) {
    return { code, name: null, history: [] };
  }

  const history = [];
  let cursor = latest.basDt;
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

  return {
    code,
    name: history.at(-1)?.name || null,
    history,
  };
}

function serveStatic(res, filePath, contentType) {
  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/stocks") {
    try {
      sendJson(res, 200, await fetchTopStocks(url.searchParams.get("sort") || "price"));
    } catch (error) {
      sendJson(res, 500, { message: error.message });
    }
    return;
  }

  if (url.pathname === "/api/stock-history") {
    try {
      sendJson(res, 200, await fetchStockHistory(url.searchParams.get("code") || ""));
    } catch (error) {
      sendJson(res, 500, { message: error.message });
    }
    return;
  }

  if (url.pathname === "/" || url.pathname === "/index.html") {
    serveStatic(res, path.join(__dirname, "index.html"), "text/html; charset=utf-8");
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`Dashboard running at http://localhost:${PORT}`);
});

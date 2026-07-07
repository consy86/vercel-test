const SERVICE_KEY =
  process.env.STOCK_API_KEY ||
  "97b17688ef877cfba0395a06a0898a5760f6e5579576605c7bdc51b5cd1fea2a";
const API_URL =
  "https://apis.data.go.kr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo";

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

module.exports = async function handler(req, res) {
  try {
    const sortBy = req.query.sort === "marketCap" ? "marketCap" : "price";
    const sortKey = sortBy === "marketCap" ? "marketCap" : "close";
    const items = await callOpenApi();

    if (items.length === 0) {
      res.status(200).json({ basDt: null, sortBy, totalCount: 0, stocks: [] });
      return;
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

    res.status(200).json({
      basDt: latestDate,
      sortBy,
      totalCount: stocks.length,
      stocks,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

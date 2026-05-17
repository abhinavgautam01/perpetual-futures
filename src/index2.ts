import express from "express";

const app = express();
app.use(express.json());

type Position = {
  market: string;
  type: "LONG" | "SHORT";
  qty: number;
  margin: number;
  liquidationPrice: number;
  averagePrice: number;
  pnL?: number;
};

type Order = {
  orderId: number;
  market: string;
  type: "LONG" | "SHORT";
  qty: number;
  margin: number;
  orderType: "limit" | "market";
  price: number;
  status: "open" | "filled" | "cancelled";
};

type User = {
  userId: number;
  username: string;
  password: number;
  collateral: {
    available: number;
    locked: number;
  };
  positions: Position[];
  orders: Order[];
};

type Fill = {
  maker: number;
  taker: number;
  market: string;
  qty: number;
  price: number;
  long: number;
  short: number;
};

type OpenOrder = {
  userId: number;
  qty: number;
  filledQty: number;
  orderId: number;
  createdAt: Date;
};

type Bid = {
  availableQty: number;
  openOrders: OpenOrder[];
};

type Orderbook = {
  bids: Record<string, Bid>;
  asks: Record<string, Bid>;
  lastTradedPrice: number;
  indexPrice: number;
};

type Orderbooks = Record<string, Orderbook>;

let globalOrderId = 0;

const fills: Fill[] = [];

const users: User[] = [
  {
    userId: 1,
    username: "harkirat",
    password: 123123,
    collateral: {
      available: 2000,
      locked: 1000,
    },
    positions: [
      {
        market: "SOL",
        type: "LONG",
        qty: 10,
        margin: 500,
        liquidationPrice: 80,
        averagePrice: 90,
      },
      {
        market: "ETH",
        type: "SHORT",
        qty: 1,
        margin: 500,
        liquidationPrice: 2000,
        averagePrice: 1900,
      },
    ] as Position[],
    orders: [
      {
        orderId: 1,
        market: "SOL",
        type: "LONG",
        qty: 10,
        margin: 500,
        orderType: "limit",
        price: 90,
        status: "filled",
      },
      {
        orderId: 2,
        market: "ETH",
        type: "SHORT",
        qty: 10,
        margin: 500,
        orderType: "limit",
        price: 1900,
        status: "filled",
      },
      {
        orderId: 3,
        market: "BTC",
        type: "LONG",
        qty: 10,
        margin: 500,
        orderType: "limit",
        price: 1900,
        status: "cancelled",
      },
    ] as Order[],
  },
  {
    userId: 2,
    username: "raman",
    password: 123123,
    collateral: {
      available: 2000,
      locked: 2000,
    },
    positions: [
      {
        market: "SOL",
        type: "SHORT",
        qty: 10,
        margin: 1000,
        liquidationPrice: 80,
        pnL: 200,
        averagePrice: 90,
      },
      {
        market: "ETH",
        type: "LONG",
        qty: 1,
        margin: 1000,
        liquidationPrice: 2000,
        pnL: -100,
        averagePrice: 1900,
      },
    ] as Position[],
    orders: [
      {
        orderId: 10,
        market: "SOL",
        type: "SHORT",
        qty: 10,
        margin: 500,
        orderType: "market",
        price: 90,
        status: "filled",
      },
      {
        orderId: 11,
        market: "ETH",
        type: "LONG",
        qty: 10,
        margin: 500,
        orderType: "market",
        price: 1900,
        status: "filled",
      },
      {
        orderId: 12,
        market: "ZEC",
        type: "LONG",
        qty: 10,
        margin: 500,
        orderType: "limit",
        price: 1900,
        status: "open",
      },
    ] as Order[],
  },
];

const orderbooks: Orderbooks = {
  SOL: { bids: {}, asks: {}, lastTradedPrice: 90, indexPrice: 90.01 },
  ETH: { bids: {}, asks: {}, lastTradedPrice: 1900, indexPrice: 1899.9 },
};

// formula: leverage = (qty * entryPrice) / margin
// LONG  liquidation = entryPrice * (1 - 1/leverage)
// SHORT liquidation = entryPrice * (1 + 1/leverage)
function calcLiquidationPrice(
  type: "LONG" | "SHORT",
  entryPrice: number,
  qty: number,
  margin: number,
): number {
  const leverage = (qty * entryPrice) / margin;
  return type === "LONG"
    ? entryPrice * (1 - 1 / leverage)
    : entryPrice * (1 + 1 / leverage);
}

function matchAgainstLevels(
  levels: Record<string, Bid>,
  sortedPrices: string[],
  takerUserId: number,
  takerQty: number,
  takerMarket: string,
  takerType: "LONG" | "SHORT",
  orderbook: Orderbook,
  priceFilter: (levelPrice: number) => boolean,
): { filledQty: number; avgPrice: number } {
  let remainingQty = takerQty;
  let weightedSum = 0;

  for (const priceKey of sortedPrices) {
    if (remainingQty <= 0) break;

    const levelPrice = parseFloat(priceKey);
    if (!priceFilter(levelPrice)) break;

    const level = levels[priceKey];
    if (!level || level.availableQty <= 0) continue;

    let matchedQty = Math.min(remainingQty, level.availableQty);
    level.availableQty -= matchedQty;
    remainingQty -= matchedQty;
    weightedSum += levelPrice * matchedQty;

    for (const openOrder of level.openOrders) {
      if (matchedQty <= 0) break;
      if (openOrder.filledQty >= openOrder.qty) continue;

      const fillableQty = openOrder.qty - openOrder.filledQty;
      const filledQty = Math.min(matchedQty, fillableQty);
      openOrder.filledQty += filledQty;
      matchedQty -= filledQty;

      if (openOrder.filledQty >= openOrder.qty) {
        const maker = users.find((u) => u.userId === openOrder.userId);
        const makerOrder = maker?.orders.find(
          (o) => o.orderId === openOrder.orderId,
        );

        if (maker && makerOrder) {
          makerOrder.status = "filled";
          maker.positions.push({
            market: takerMarket,
            type: makerOrder.type,
            qty: makerOrder.qty,
            margin: makerOrder.margin,
            liquidationPrice: calcLiquidationPrice(
              makerOrder.type,
              levelPrice,
              makerOrder.qty,
              makerOrder.margin,
            ),
            averagePrice: levelPrice,
          });
        }

        fills.push({
          maker: openOrder.userId,
          taker: takerUserId,
          market: takerMarket,
          qty: filledQty,
          price: levelPrice,
          long: takerType === "LONG" ? takerUserId : openOrder.userId,
          short: takerType === "SHORT" ? takerUserId : openOrder.userId,
        });

        orderbook.lastTradedPrice = levelPrice;
      }
    }
  }

  const totalFilled = takerQty - remainingQty;

  return {
    filledQty: totalFilled,
    avgPrice: totalFilled > 0 ? weightedSum / totalFilled : 0,
  };
}

app.post("/signup", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res
      .status(400)
      .json({ message: "username and password are required" });
  }
  const userExists = users.find((user) => user.username == username);
  if (userExists) {
    return res.status(400).json({ message: "username already exists" });
  }
  const newUser = {
    userId: users.length + 1,
    username: username,
    password: password,
    collateral: {
      available: 0,
      locked: 0,
    },
    positions: [],
    orders: [],
  };
  users.push(newUser);
  return res
    .status(201)
    .json({ message: "user created successfully", userId: newUser.userId });
});

app.post("/signin", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res
      .status(400)
      .json({ message: "username and password are required" });
  }
  const user = users.find(
    (user) => user.username == username && user.password == password,
  );
  if (!user) {
    return res.status(401).json({ message: "invalid username or password" });
  }
  return res
    .status(200)
    .json({ message: "signin successful", userId: user.userId });
});

app.post("/onramp", (req, res) => {
  const { userId, amount } = req.body;
  if (!userId || !amount) {
    return res.status(400).json({ message: "userId and amount are required" });
  }
  const user = users.find((user) => user.userId == userId);
  if (!user) {
    return res.status(404).json({ message: "user not found" });
  }
  user.collateral.available += amount;
  return res.status(200).json({
    message: "onramp successful",
    availableCollateral: user.collateral.available,
  });
});

app.post("/order", (req, res) => {
  const { userId, market, type, qty, margin, orderType, price } = req.body as {
    userId: number;
    market: string;
    type: "LONG" | "SHORT";
    qty: number;
    margin: number;
    orderType: "limit" | "market";
    price: number;
  };

  if (!userId || !market || !type || !qty || !margin || !orderType || !price) {
    return res.status(400).json({
      message:
        "userId, market, type, qty, margin, orderType and price are required",
    });
  }

  const user = users.find((u) => u.userId === userId);
  if (!user) {
    return res.status(404).json({ message: "user not found" });
  }

  if (user.collateral.available < margin) {
    return res.status(400).json({ message: "insufficient collateral" });
  }

  const orderbook = orderbooks[market];
  if (!orderbook) {
    return res.status(400).json({ message: "market not found" });
  }

  const newOrder: Order = {
    orderId: ++globalOrderId,
    market,
    type,
    qty,
    margin,
    orderType,
    price,
    status: "open",
  };

  user.orders.push(newOrder);

  user.collateral.available -= margin;
  user.collateral.locked += margin;

  if (orderType === "limit") {
    if (type === "LONG") {
      const asks = orderbook.asks;
      const sortedAskPrices = Object.keys(asks).sort(
        (a, b) => parseFloat(a) - parseFloat(b),
      );

      const { filledQty, avgPrice } = matchAgainstLevels(
        asks,
        sortedAskPrices,
        userId,
        qty,
        market,
        type,
        orderbook,
        (askPrice) => askPrice <= price,
      );

      const remainingQty = qty - filledQty;

      if (filledQty > 0) {
        const filledMargin = (filledQty / qty) * margin;
        user.positions.push({
          market,
          type: "LONG",
          qty: filledQty,
          margin: filledMargin,
          liquidationPrice: calcLiquidationPrice(
            "LONG",
            avgPrice,
            filledQty,
            filledMargin,
          ),
          averagePrice: avgPrice,
        });
      }

      if (remainingQty <= 0) {
        newOrder.status = "filled";
      } else {
        if (!orderbook.bids[price]) {
          orderbook.bids[price] = { availableQty: 0, openOrders: [] };
        }
        orderbook.bids[price]!.availableQty += remainingQty;
        orderbook.bids[price]!.openOrders.push({
          userId,
          qty: remainingQty,
          filledQty: 0,
          orderId: newOrder.orderId,
          createdAt: new Date(),
        });
      }
    } else {
      const bids = orderbook.bids;
      const sortedBidPrices = Object.keys(bids).sort(
        (a, b) => parseFloat(b) - parseFloat(a),
      );

      const { filledQty, avgPrice } = matchAgainstLevels(
        bids,
        sortedBidPrices,
        userId,
        qty,
        market,
        type,
        orderbook,
        (bidPrice) => bidPrice >= price,
      );

      const remainingQty = qty - filledQty;

      if (filledQty > 0) {
        const filledMargin = (filledQty / qty) * margin;
        user.positions.push({
          market,
          type: "SHORT",
          qty: filledQty,
          margin: filledMargin,
          liquidationPrice: calcLiquidationPrice(
            "SHORT",
            avgPrice,
            filledQty,
            filledMargin,
          ),
          averagePrice: avgPrice,
        });
      }

      if (remainingQty <= 0) {
        newOrder.status = "filled";
      } else {
        if (!orderbook.asks[price]) {
          orderbook.asks[price] = { availableQty: 0, openOrders: [] };
        }
        orderbook.asks[price]!.availableQty += remainingQty;
        orderbook.asks[price]!.openOrders.push({
          userId,
          qty: remainingQty,
          filledQty: 0,
          orderId: newOrder.orderId,
          createdAt: new Date(),
        });
      }
    }
  }

  if (orderType === "market") {
    if (type === "LONG") {
      const asks = orderbook.asks;
      const sortedAskPrices = Object.keys(asks).sort(
        (a, b) => parseFloat(a) - parseFloat(b),
      );

      const totalQty = sortedAskPrices.reduce(
        (sum, p) => sum + (asks[p]?.availableQty ?? 0),
        0,
      );
      if (totalQty < qty) {
        user.collateral.available += margin;
        user.collateral.locked -= margin;
        user.orders.pop();
        return res
          .status(400)
          .json({ message: "not enough liquidity in the orderbook" });
      }

      const { avgPrice } = matchAgainstLevels(
        asks,
        sortedAskPrices,
        userId,
        qty,
        market,
        type,
        orderbook,
        () => true,
      );

      newOrder.status = "filled";
      user.positions.push({
        market,
        type: "LONG",
        qty,
        margin,
        liquidationPrice: calcLiquidationPrice("LONG", avgPrice, qty, margin),
        averagePrice: avgPrice,
      });
    } else {
      const bids = orderbook.bids;
      const sortedBidPrices = Object.keys(bids).sort(
        (a, b) => parseFloat(b) - parseFloat(a),
      );

      const totalQty = sortedBidPrices.reduce(
        (sum, p) => sum + (bids[p]?.availableQty ?? 0),
        0,
      );
      if (totalQty < qty) {
        user.collateral.available += margin;
        user.collateral.locked -= margin;
        user.orders.pop();
        return res
          .status(400)
          .json({ message: "not enough liquidity in the orderbook" });
      }

      const { avgPrice } = matchAgainstLevels(
        bids,
        sortedBidPrices,
        userId,
        qty,
        market,
        type,
        orderbook,
        () => true,
      );

      newOrder.status = "filled";
      user.positions.push({
        market,
        type: "SHORT",
        qty,
        margin,
        liquidationPrice: calcLiquidationPrice("SHORT", avgPrice, qty, margin),
        averagePrice: avgPrice,
      });
    }
  }

  return res
    .status(201)
    .json({ message: "order placed successfully", orderId: newOrder.orderId });
});

app.listen(3000, () => {
  console.log("server running on http://localhost:3000");
});

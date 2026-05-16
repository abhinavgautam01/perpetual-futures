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
  return res
    .status(200)
    .json({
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
    return res
      .status(400)
      .json({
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

  if (orderType === "limit") {
    if (type === "LONG") {
      if (!orderbooks[market].bids[price]) {
        orderbooks[market].bids[price] = { availableQty: 0, openOrders: [] };
      }

      orderbooks[market].bids[price]!.availableQty += qty;
      orderbooks[market].bids[price]!.openOrders.push({
        userId,
        qty,
        filledQty: 0,
        orderId: newOrder.orderId,
        createdAt: new Date(),
      });
    } else {
      if (!orderbooks[market].asks[price]) {
        orderbooks[market].asks[price] = { availableQty: 0, openOrders: [] };
      }

      orderbooks[market].asks[price]!.availableQty += qty;
      orderbooks[market].asks[price]!.openOrders.push({
        userId,
        qty,
        filledQty: 0,
        orderId: newOrder.orderId,
        createdAt: new Date(),
      });
    }
  }

  if (orderType === "market") {
    if (type === "LONG") {
      const asks = orderbooks[market].asks;

      const sortedAskPrices = Object.keys(asks).sort(
        (a, b) => parseFloat(a) - parseFloat(b),
      );

      const totalAvailableQty = sortedAskPrices.reduce(
        (sum, p) => sum + (asks[p]?.availableQty ?? 0),
        0,
      );
      if (totalAvailableQty < qty) {
        return res
          .status(400)
          .json({ message: "not enough liquidity in the orderbook" });
      }

      let remainingQty = qty;

      for (const askPrice of sortedAskPrices) {
        if (remainingQty <= 0) break;

        const ask = asks[askPrice];
        if (!ask || ask.availableQty <= 0) continue;

        let matchedQty = Math.min(remainingQty, ask.availableQty);
        ask.availableQty -= matchedQty;
        remainingQty -= matchedQty;

        for (const openOrder of ask.openOrders) {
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

              const executionPrice = parseFloat(askPrice);

              maker.positions.push(
                makerOrder.type === "LONG"
                  ? {
                      market,
                      type: "LONG",
                      qty: makerOrder.qty,
                      margin: makerOrder.margin,
                      liquidationPrice: executionPrice * 0.8,
                      averagePrice: executionPrice,
                    }
                  : {
                      market,
                      type: "SHORT",
                      qty: makerOrder.qty,
                      margin: makerOrder.margin,
                      liquidationPrice: executionPrice * 1.2,
                      averagePrice: executionPrice,
                    },
              );
            }

            fills.push({
              maker: openOrder.userId,
              taker: userId,
              market,
              qty: filledQty,
              price: parseFloat(askPrice),
              long: userId,
              short: openOrder.userId,
            });

            orderbooks[market].lastTradedPrice = parseFloat(askPrice);
          }
        }
      }

      const bestAskPrice = parseFloat(sortedAskPrices[0] ?? "0");
      newOrder.status = "filled";
      user.positions.push({
        market,
        type: "LONG",
        qty,
        margin,
        liquidationPrice: bestAskPrice * 0.8,
        averagePrice: bestAskPrice,
      });
    } else {
      const bids = orderbooks[market].bids;

      const sortedBidPrices = Object.keys(bids).sort(
        (a, b) => parseFloat(b) - parseFloat(a),
      );

      const totalAvailableQty = sortedBidPrices.reduce(
        (sum, p) => sum + (bids[p]?.availableQty ?? 0),
        0,
      );
      if (totalAvailableQty < qty) {
        return res
          .status(400)
          .json({ message: "not enough liquidity in the orderbook" });
      }

      let remainingQty = qty;

      for (const bidPrice of sortedBidPrices) {
        if (remainingQty <= 0) break;

        const bid = bids[bidPrice];
        if (!bid || bid.availableQty <= 0) continue;

        let matchedQty = Math.min(remainingQty, bid.availableQty);
        bid.availableQty -= matchedQty;
        remainingQty -= matchedQty;

        for (const openOrder of bid.openOrders) {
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

              const executionPrice = parseFloat(bidPrice);

              maker.positions.push(
                makerOrder.type === "LONG"
                  ? {
                      market,
                      type: "LONG",
                      qty: makerOrder.qty,
                      margin: makerOrder.margin,
                      liquidationPrice: executionPrice * 0.8,
                      averagePrice: executionPrice,
                    }
                  : {
                      market,
                      type: "SHORT",
                      qty: makerOrder.qty,
                      margin: makerOrder.margin,
                      liquidationPrice: executionPrice * 1.2,
                      averagePrice: executionPrice,
                    },
              );
            }

            fills.push({
              maker: openOrder.userId,
              taker: userId,
              market,
              qty: filledQty,
              price: parseFloat(bidPrice),
              long: openOrder.userId,
              short: userId,
            });

            orderbooks[market].lastTradedPrice = parseFloat(bidPrice);
          }
        }
      }

      const bestBidPrice = parseFloat(sortedBidPrices[0] ?? "0");
      newOrder.status = "filled";
      user.positions.push({
        market,
        type: "SHORT",
        qty,
        margin,
        liquidationPrice: bestBidPrice * 1.2,
        averagePrice: bestBidPrice,
      });
    }
  }

  user.collateral.available -= margin;
  user.collateral.locked += margin;

  return res
    .status(201)
    .json({ message: "order placed successfully", orderId: newOrder.orderId });
});

app.listen(3000, () => {
  console.log("server running on http://localhost:3000");
});

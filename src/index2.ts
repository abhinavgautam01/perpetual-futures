import express from "express";

const app = express();
app.use(express.json());


const users = [{
    userId: 1,
    username: "harkirat",
    password: 123123,
    collateral: {
         available: 2000,
         locked: 1000
    },
     positions: [
        { market: "SOL", type: "LONG", qty: 10, margin: 500, liquidationPrice: 80, averagePrice: 90 },
        { market: "ETH", type: "SHORT", qty: 1, margin: 500, liquidationPrice: 2000, averagePrice: 1900 }
    ],
    orders: [
        { orderId: 1, market: "SOL", type: "LONG", qty: 10, margin: 500, orderType: "limit", price: 90, status: "filled" },
        { orderId: 2, market: "ETH", type: "SHORT", qty: 10, margin: 500, orderType: "limit", price: 1900, status: "filled" },
        { orderId: 3, market: "BTC", type: "LONG", qty: 10, margin: 500, orderType: "limit", price: 1900, status: "cancelled" },
    ]
}, {
    userId: 2,
    username: "raman",
    password: 123123,
    collateral: {
         available: 2000,
         locked: 2000
    },
    positions: [
        { market: "SOL", type: "SHORT", qty: 10,  margin: 1000, liquidationPrice: 80, pnL: 200, averagePrice: 90 },
        { market: "ETH", type: "LONG", qty: 1, margin: 1000, liquidationPrice: 2000, pnL: -100, averagePrice: 1900 }
    ],
    orders: [
        { orderId: 10, market: "SOL", type: "SHORT", qty: 10, margin: 500, orderType: "market", price: 90, status: "filled" },
        { orderId: 11, market: "ETH", type: "LONG", qty: 10, margin: 500, orderType: "market", price: 1900, status: "filled" },
        { orderId: 12, market: "ZEC", type: "LONG", qty: 10, margin: 500, orderType: "limit", price: 1900, status: "open" },
    ]
}];

type Bid = {
	availableQty: number,
	opeOrders: { userId: number, qty: number, filledQty: number, orderId: number, createdAt: Date }[]
}

type Orderbook = {
	bids: Record<string, Bid>,
	asks: Record<string, Bid>,
	lastTradedPrice: number,
	indexPrice: number
}

type Orderbooks = Record<string, Orderbook>

const orderbooks: Orderbooks = {
	SOL: { bids: {}, asks: {}, lastTradedPrice: 90, indexPrice: 90.01 },
	ETH: { bids: {}, asks: {}, lastTradedPrice: 1900, indexPrice: 1899.9 }
}

app.post("/signup", (req, res) => {
	const { username, password } = req.body;
	if (!username || !password) {
		return res.status(400).json({ message: "username and password are required" });
	}
	const userExists = users.find(user => user.username == username);
	if (userExists) {
		return res.status(400).json({ message: "username already exists" });
	}
	const newUser = {
		userId : users.length + 1,
		username: username,
		password: password,
		collateral: {
			available: 0,
			locked: 0
		},
		positions: [],
		orders:[]
	}
	users.push(newUser);
	return res.status(201).json({ message: "user created successfully", userId: newUser.userId });
}

app.post("/signin", (req, res) => {
	const { username, password } = req.body;
	if (!username || !password) {
		return res.status(400).json({ message: "username and password are required" });
	}
	const user = users.find(user => user.username == username && user.password == password);
	if(!user) {
		return res.status(401).json({ message: "invalid username or password" });
	}
	return res.status(200).json({ message: "signin successful", userId: user.userId });
}

app.listen(3000, () => {
	console.log("server running on http://localhost:3000");
});



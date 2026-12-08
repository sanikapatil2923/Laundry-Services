const bcrypt = require("bcrypt");
const session = require("express-session");
const express = require("express");
const mongoose = require("mongoose");
const path = require("path");

const app = express();
const PORT = 5000;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Connect public folder to Express
app.use(express.static(path.join(__dirname, "public")));
app.use(session({
    secret: process.env.SESSION_SECRET || "change-this-to-a-long-random-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: false,
        maxAge: 30 * 60 * 1000
    }
}));

// MongoDB connection
mongoose.connect("mongodb://127.0.0.1:27017/laundry_db")
    .then(async () => {
        console.log("MongoDB Connected Successfully!");

        await createAdmin();

        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
        });
    })
    .catch(error => {
        console.log("MongoDB Connection Error:", error.message);
    });
// Booking Schema
const bookingSchema = new mongoose.Schema({
    customerName: {
        type: String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        trim: true,
        lowercase: true
    },
    address: {
        type: String,
        required: true,
        trim: true
    },
    service: {
        type: String,
        required: true,
        enum: ["Wash & Fold", "Dry Cleaning", "Ironing"]
    },
    status: {
        type: String,
        enum: ["Pending", "In Progress", "Completed"],
        default: "Pending"
    },
    bookingDate: {
        type: Date,
        default: Date.now
    }
});

const Booking = mongoose.model("Booking", bookingSchema);

// Save booking

app.post("/api/bookings", async (req, res) => {
    try {
        const booking = new Booking(req.body);
        await booking.save();

        res.status(201).json({
            success: true,
            message: "Booking saved successfully!"
        });
    } catch (error) {
        res.status(400).json({
            success: false,
            message: error.message
        });
    }
});

// Get all bookings
app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "public", "index.html"));
});
app.get("/api/bookings",isAdmin, async (req, res) => {
    try {
        const bookings = await Booking.find().sort({ bookingDate: -1 });
        res.json(bookings);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Update booking status
app.put("/api/bookings/:id",isAdmin, async (req, res) => {
    try {
        const allowedStatuses = ["Pending", "In Progress", "Completed"];

        if (!allowedStatuses.includes(req.body.status)) {
            return res.status(400).json({ message: "Invalid status" });
        }

        const booking = await Booking.findByIdAndUpdate(
            req.params.id,
            { status: req.body.status },
            { new: true, runValidators: true }
        );

        if (!booking) {
            return res.status(404).json({ message: "Booking not found" });
        }

        res.json({
            success: true,
            message: "Booking status updated!"
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// Delete booking
app.delete("/api/bookings/:id", isAdmin, async (req, res) => {
    try {
        const booking = await Booking.findByIdAndDelete(req.params.id);

        if (!booking) {
            return res.status(404).json({ message: "Booking not found" });
        }

        res.json({
            success: true,
            message: "Booking deleted successfully!"
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});
const adminSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        unique: true
    },
    password: {
        type: String,
        required: true
    }
});

const Admin = mongoose.model("Admin", adminSchema);

// Admin login
app.post("/api/admin/login", async (req, res) => {
    try {
        const { username, password } = req.body;

        const admin = await Admin.findOne({ username });

        if (!admin) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password"
            });
        }

        const isMatch = await bcrypt.compare(
            password,
            admin.password
        );

        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: "Invalid username or password"
            });
        }

        req.session.adminId = admin._id.toString();

        res.json({
            success: true,
            message: "Login successful!"
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
});

// Check admin login
function isAdmin(req, res, next) {
    if (!req.session.adminId) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    next();
}

// Admin logout
app.post("/api/admin/logout", isAdmin, (req, res) => {
    req.session.destroy(() => {
        res.json({
            success: true,
            message: "Logged out successfully"
        });
    });
});
app.post("/api/admin/change-password", isAdmin, async (req, res) => {
    try {
        const { currentPassword, newPassword } = req.body;

        if (!currentPassword || !newPassword) {
            return res.status(400).json({
                success: false,
                message: "Please enter both passwords"
            });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "New password must be at least 8 characters"
            });
        }

        const admin = await Admin.findById(req.session.adminId);

        if (!admin) {
            return res.status(404).json({
                success: false,
                message: "Admin account not found"
            });
        }

        const isValid = await bcrypt.compare(
            currentPassword,
            admin.password
        );

        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: "Current password is incorrect"
            });
        }

        admin.password = await bcrypt.hash(newPassword, 12);
        await admin.save();

        res.json({
            success: true,
            message: "Password changed successfully"
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to change password"
        });
    }
});

async function createAdmin() {
    const username = "admin";
    const existingAdmin = await Admin.findOne({ username });

    if (!existingAdmin) {
        const hashedPassword = await bcrypt.hash("Admin@123", 12);

        await Admin.create({
            username,
            password: hashedPassword
        });

        console.log("Admin account created!");
    }
}

// JS
require('dotenv').config();
const express = require('express');
const app = express();
const expressLayouts = require('express-ejs-layouts');
const http = require('http');
const path = require('path');
const socketIo = require('socket.io');
const server = http.createServer(app);
const io = socketIo(server);
const bodyParser = require('body-parser');
const session = require('express-session');
const passport = require('passport');
const findOrCreate = require('mongoose-findorcreate');
const passportLocalMongoose = require('passport-local-mongoose');
const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const crypto = require('crypto');

// mongodb+srv://mesum357:pDliM118811@cluster0.h3knh.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
const GoogleStrategy = require('passport-google-oauth20').Strategy;

// Stripe setup
console.log('Stripe key:', process.env.STRIPE_SECRET_KEY);
const Stripe = require('stripe');
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

// Email setup
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  },
  tls: {
    rejectUnauthorized: false
  }
});

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'massux357@gmail.com';

app.use(express.json());

app.use(bodyParser.urlencoded({ extended: true }));
app.set('view engine', 'ejs');
app.use(express.static('public'));


// Session configuration
app.use(session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

// MONGOOSE
const mongooseOptions = {
    useNewUrlParser: true,
    useUnifiedTopology: true
};

if (process.env.NODE_ENV === 'production') {
    mongooseOptions.ssl = true;
    mongooseOptions.tls = true;
    mongooseOptions.tlsAllowInvalidCertificates = true;
    mongooseOptions.tlsAllowInvalidHostnames = true;
}

// Get MongoDB URI from environment or use default
const mongoURI = process.env.MONGODB_URI;
if (!mongoURI) {
    console.error("MONGODB_URI is not defined in environment variables");
    process.exit(1);
}

mongoose.connect(mongoURI, mongooseOptions)
    .then(() => {
        console.log("Connected to MongoDB ");
    })
    .catch((err) => {
        console.error("Error connecting to MongoDB Atlas:", err);
        process.exit(1);
    });

const userSchema = new mongoose.Schema({
    username: String,
    password: String,
    googleId: String,
    email: String,
    profileImage: String,
    createdAt: {
        type: Date,
        default: Date.now
    },
    verified: {
        type: Boolean,
        default: false
    },
    verificationToken: String
});

userSchema.plugin(passportLocalMongoose);
userSchema.plugin(findOrCreate);

const User = mongoose.model('User', userSchema);

// Passport configuration
passport.use(User.createStrategy());

passport.serializeUser(function(user, done) {
    done(null, user.id);
});

passport.deserializeUser(async function(id, done) {
    try {
        const user = await User.findById(id);
        done(null, user);
    } catch (err) {
        done(err, null);
    }
});

// Google Strategy
passport.use(new GoogleStrategy({
    clientID: process.env.CLIENT_ID,
    clientSecret: process.env.CLIENT_SECRET,
    callbackURL: process.env.NODE_ENV === 'production' 
        ? `${process.env.VERCEL_URL}/auth/google/homepage`
        : "http://localhost:3000/auth/google/homepage",
    passReqToCallback: true
},
async function(req, accessToken, refreshToken, profile, done) {
    try {
        let user = await User.findOne({ googleId: profile.id });
        
        if (!user) {
            user = await User.create({
                googleId: profile.id,
                username: profile.emails[0].value,
                email: profile.emails[0].value
            });
        }
        
        return done(null, user);
    } catch (err) {
        return done(err, null);
    }
}));

// Set up layout
app.set('view engine', 'ejs');

// Routes



function ensureAuthenticated(req, res, next) {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/login?error=Please login to access this page');
}

// Login page route
app.get('/login', function(req, res) {
    if (req.isAuthenticated()) {
        return res.redirect('/');
    }
    res.render('login', { 
        value: req.isAuthenticated() ? 1 : 0, 
        data: req.user,
        error: req.query.error,
        success: req.query.success
    });
});

// Register page route
app.get('/register', function(req, res) {
    if (req.isAuthenticated()) {
        return res.redirect('/');
    }
    res.render('register', { 
        value: req.isAuthenticated() ? 1 : 0, 
        data: req.user,
        error: req.query.error,
        success: req.query.success
    });
});

app.post("/register", function(req, res) {
    const { username, password, confirmPassword, email } = req.body;
    // Validation
    if (!username || !password || !confirmPassword) {
        return res.redirect('/register?error=All fields are required');
    }
    if (password !== confirmPassword) {
        return res.redirect('/register?error=Passwords do not match');
    }
    if (password.length < 6) {
        return res.redirect('/register?error=Password must be at least 6 characters long');
    }
    // Generate verification token
    const verificationToken = crypto.randomBytes(32).toString('hex');
    User.register({ username: username, email: email, verified: false, verificationToken }, password, async function(err, user) {
        if (err) {
            console.error(err);
            let errorMessage = 'Registration failed';
            if (err.name === 'UserExistsError') {
                errorMessage = 'User already exists with this email';
            }
            return res.redirect(`/register?error=${encodeURIComponent(errorMessage)}`);
        }
        // Send verification email
        const verifyUrl = `${req.protocol}://${req.get('host')}/verify-email?token=${verificationToken}`;
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: user.username,
            subject: 'Verify your email for Smart Travel',
            html: `<h2>Welcome, ${user.username}!</h2><p>Please verify your email by clicking the link below:</p><p><a href="${verifyUrl}">${verifyUrl}</a></p>`
        });
        // Send notification to admin
        await transporter.sendMail({
            from: process.env.EMAIL_USER,
            to: ADMIN_EMAIL,
            subject: 'New User Registration',
            html: `<p>User <b>${user.username}</b> just registered with email: <b>${user.email || 'N/A'}</b></p>`
        });
        res.redirect('/login?success=Registration successful! Please check your email to verify your account.');
    });
});

app.get('/verify-email', async (req, res) => {
    const { token } = req.query;
    if (!token) {
        return res.redirect('/login?error=Invalid or missing verification token.');
    }
    const user = await User.findOne({ verificationToken: token });
    if (!user) {
        return res.redirect('/login?error=Invalid or expired verification token.');
    }
    user.verified = true;
    user.verificationToken = undefined;
    await user.save();
    res.redirect('/login?success=Email verified! You can now log in.');
});

app.post("/login", function(req, res, next) {
    passport.authenticate("local", function(err, user, info) {
        if (err) {
            return next(err);
        }
        if (!user) {
            return res.redirect('/login?error=Invalid email or password');
        }
        if (!user.verified) {
            return res.redirect('/login?error=Please verify your email before logging in.');
        }
        req.logIn(user, function(err) {
            if (err) {
                return next(err);
            }
            return res.redirect('/?success=Welcome back');
        });
    })(req, res, next);
});

app.get('/auth/google',
    passport.authenticate('google', { scope: ['profile', 'email'] }));

app.get('/auth/google/homepage',
    passport.authenticate('google', { failureRedirect: '/' }),
    function(req, res) {
        res.redirect('/');
    });

app.get('/logout', function(req, res, next) {
    req.logout(function(err) {
        if (err) { return next(err); }
        res.redirect('/');
    });
});


// ROUTES:



app.get("/", async function(req, res) {
  try {
    const { location, checkin, checkout, guests } = req.query;
    let recommendedHotels, fivestarHotels, popularHotels;
    let search = { location, checkin, checkout, guests };
    if (location) {
      // Filter by location (case-insensitive, partial match)
      const locRegex = new RegExp(location, 'i');
      recommendedHotels = await Hotel.find({ category: 'recommended', location: locRegex }).sort({ createdAt: -1 });
      fivestarHotels = await Hotel.find({ category: 'fivestar', location: locRegex }).sort({ createdAt: -1 });
      popularHotels = await Hotel.find({ category: 'popular', location: locRegex }).sort({ createdAt: -1 });
    } else {
      recommendedHotels = await Hotel.find({ category: 'recommended' }).sort({ createdAt: -1 });
      fivestarHotels = await Hotel.find({ category: 'fivestar' }).sort({ createdAt: -1 });
      popularHotels = await Hotel.find({ category: 'popular' }).sort({ createdAt: -1 });
    }
    res.render('hotels', {
      recommendedHotels,
      fivestarHotels,
      popularHotels,
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user,
      search
    });
  } catch (err) {
    res.render('hotels', {
      recommendedHotels: [],
      fivestarHotels: [],
      popularHotels: [],
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user,
      search: {}
    });
  }
});




app.get("/shareRide", function(req, res) {
    if (req.isAuthenticated()) {
        User.findById(req.user._id)
        .then((data) => {
            res.render("shareride", { value: 1, data });
        })
        .catch((err) => {
            console.log(err);
            res.render("shareride", { value: 1, data: null });
        });
    } else {
        res.render("shareride", { value: 0 });
    }
});

// Route to render the chat page for a channel
app.get('/channel/:name', ensureAuthenticated, function(req, res) {
    const channelName = req.params.name;
    if (!channelName) return res.redirect('/shareRide');
    res.render('channel', { channelName, user: req.user });
});

// Socket.IO logic for real-time chat
io.on('connection', (socket) => {
    // Join a channel room
    socket.on('joinChannel', (channelName, username) => {
        socket.join(channelName);
        socket.to(channelName).emit('message', { user: 'system', text: `${username} joined the channel.` });
    });
    // Handle chat messages
    socket.on('chatMessage', (data) => {
        // data: { channelName, username, message }
        io.to(data.channelName).emit('message', { user: data.username, text: data.message });
    });
    // Handle disconnect
    socket.on('disconnecting', () => {
        // Optionally notify others
    });
});

// Change app.listen to server.listen
server.listen(3000, function(req, res) {
    console.log('Server Running In port 3000');
});

// Channel model
const channelSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  desc: String,
  createdAt: { type: Date, default: Date.now }
});
const Channel = mongoose.model('Channel', channelSchema);

// API: Get all channels (A-Z)
app.get('/api/channels', async (req, res) => {
  try {
    const channels = await Channel.find({}).sort({ name: 1 });
    res.json(channels);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch channels' });
  }
});

// API: Create a new channel
app.post('/api/channels', async (req, res) => {
  try {
    const { name, desc } = req.body;
    if (!name) return res.status(400).json({ error: 'Channel name required' });
    // Prevent duplicate channel names (case-insensitive)
    const exists = await Channel.findOne({ name: { $regex: `^${name}$`, $options: 'i' } });
    if (exists) return res.status(409).json({ error: 'Channel already exists' });
    const channel = new Channel({ name, desc });
    await channel.save();
    res.status(201).json(channel);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create channel' });
  }
});

// Payment page route for hotels
app.get('/hotel/:hotelName/payment', ensureAuthenticated, async function(req, res) {
  const hotelName = req.params.hotelName;
  // Find hotel by name (case-insensitive, ignoring spaces)
  const hotel = await Hotel.findOne({
    $expr: {
      $eq: [
        { $replaceAll: { input: { $toLower: "$name" }, find: " ", replacement: "" } },
        hotelName.replace(/\s+/g, '').toLowerCase()
      ]
    }
  });
  if (!hotel) return res.status(404).send('Hotel not found');
  res.render('payment', { hotel, value: req.isAuthenticated() ? 1 : 0, data: req.user });
});

// Car payment page route
app.get('/car/:carName/payment', ensureAuthenticated, async function(req, res) {
  const carName = req.params.carName;
  // Find car by name (case-insensitive, ignoring spaces)
  const car = await Car.findOne({
    $expr: {
      $eq: [
        { $replaceAll: { input: { $toLower: "$name" }, find: " ", replacement: "" } },
        carName.replace(/\s+/g, '').toLowerCase()
      ]
    }
  });
  if (!car) return res.status(404).send('Car not found');
  res.render('payment', { hotel: { name: car.name, location: 'Car Rental', price: car.price }, value: req.isAuthenticated() ? 1 : 0, data: req.user });
});

// Update Stripe Checkout session route to handle both hotels and cars
app.post('/create-checkout-session', ensureAuthenticated, async (req, res) => {
  const { hotelName, date, people, roomType } = req.body;
  let item = await Hotel.findOne({ name: hotelName });
  let isCar = false;
  if (!item) {
    item = await Car.findOne({ name: hotelName });
    isCar = !!item;
  }
  if (!item) return res.status(400).json({ error: 'Hotel or car not found' });
  // Prevent payment if car is unavailable
  if (isCar && item.carAvailable === false) {
    return res.status(400).json({ error: 'This car is currently unavailable for booking.' });
  }
  // Determine correct price for hotel room type
  let unitPrice = item.price;
  if (!isCar && roomType) {
    if (roomType === 'single') {
      unitPrice = item.singleBed != null ? item.singleBed : item.price;
    } else if (roomType === 'double') {
      unitPrice = item.doubleBed != null ? item.doubleBed : (item.price * 1.5);
    }
  }
  try {
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      line_items: [{
        price_data: {
          currency: 'pkr',
          product_data: {
            name: item.name + (isCar ? ' - Car Rental' : ' - ' + (item.location || '')),
            description: `Date: ${date}, People: ${people}`
          },
          unit_amount: unitPrice * 100,
        },
        quantity: people,
      }],
      mode: 'payment',
      success_url: req.protocol + '://' + req.get('host') + '/payment-success?amount=' + (unitPrice * people),
      cancel_url: req.protocol + '://' + req.get('host') + '/payment-cancel',
    });
    
    // Store order details in session for later creation
    req.session.pendingOrder = {
      itemName: item.name,
      itemType: isCar ? 'car' : 'hotel',
      amount: unitPrice * people,
      date: date,
      people: people
    };
    
    res.json({ id: session.id });
  } catch (err) {
    res.status(500).json({ error: 'Stripe error: ' + err.message });
  }
});

// Payment success/cancel pages
app.get('/payment-success', async (req, res) => {
  // Create order if there's a pending order in session
  if (req.session.pendingOrder && req.isAuthenticated()) {
    try {
      const { itemName, itemType, amount, date, people } = req.session.pendingOrder;
      
      // Generate unique booking ID
      const bookingId = 'BK' + Date.now() + Math.random().toString(36).substr(2, 5).toUpperCase();
      
      const order = new Order({
        userId: req.user._id,
        itemName,
        itemType,
        amount,
        date,
        people,
        bookingId,
        userEmail: req.user.email || ''
      });
      
      await order.save();
      
      // Send booking confirmation email to user
      if (req.user && req.user.email) {
        await transporter.sendMail({
          from: process.env.EMAIL_USER,
          to: req.user.email,
          subject: 'Booking Confirmation',
          html: `<h2>Thank you for your booking!</h2><p>Your booking for <b>${order.itemName}</b> (${order.itemType}) is confirmed.<br>Booking ID: <b>${order.bookingId}</b></p>`
        });
      }
      // Fetch availability status
      let availabilityText = '';
      if (itemType === 'hotel') {
        const hotel = await Hotel.findOne({ name: itemName });
        availabilityText = hotel && hotel.roomsAvailable ? 'Available' : 'Not Available';
      } else if (itemType === 'car') {
        const car = await Car.findOne({ name: itemName });
        availabilityText = car && car.carAvailable ? 'Available' : 'Not Available';
      }
      // Send notification to admin
      await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: ADMIN_EMAIL,
        subject: 'New Booking',
        html: `<p>User <b>${req.user.username}</b> booked <b>${order.itemName}</b> (${order.itemType})<br>Booking ID: <b>${order.bookingId}</b><br>Availability: <b>${availabilityText}</b></p>`
      });
      
      // Clear pending order from session
      delete req.session.pendingOrder;
    } catch (err) {
      console.error('Error creating order:', err);
    }
  }
  
  res.render('payment-success', { 
    value: req.isAuthenticated() ? 1 : 0, 
    data: req.user,
    amount: req.query.amount || '0'
  });
});
app.get('/payment-cancel', (req, res) => res.render('payment-cancel', { value: req.isAuthenticated() ? 1 : 0, data: req.user }));

// Search route for hotels
app.get('/search', (req, res) => {
  const { location, checkin, checkout, guests } = req.query;
  // Filter hotels by location (case-insensitive, partial match)
  let filteredHotels = hotels;
  if (location) {
    filteredHotels = filteredHotels.filter(h => h.location.toLowerCase().includes(location.toLowerCase()));
  }
  res.render('search', {
    hotels: filteredHotels,
    search: { location, checkin, checkout, guests },
    value: req.isAuthenticated() ? 1 : 0,
    data: req.user
  });
});

// Hotel schema and model
const hotelSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  location: { type: String, required: true },
  price: { type: Number, required: true },
  image: { type: String },
  category: { type: String, enum: ['recommended', 'fivestar', 'popular'], required: true },
  roomsAvailable: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now },
  singleBed: { type: Number },
  doubleBed: { type: Number },
  singleBedAvailable: { type: Boolean, default: true },
  doubleBedAvailable: { type: Boolean, default: true }
});
const Hotel = mongoose.model('Hotel', hotelSchema);

// API: Get all hotels
app.get('/api/hotels', async (req, res) => {
  try {
    const hotels = await Hotel.find({}).sort({ createdAt: -1 });
    res.json(hotels);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch hotels' });
  }
});

// API: Add a new hotel
app.post('/api/hotels', async (req, res) => {
  try {
    const { name, location, price, image, category, singleBed, doubleBed, singleBedAvailable, doubleBedAvailable } = req.body;
    if (!name || !location || !price || !category) {
      return res.status(400).json({ error: 'Name, location, price, and category are required.' });
    }
    // Prevent duplicate hotel names (case-insensitive)
    const exists = await Hotel.findOne({ name: { $regex: `^${name}$`, $options: 'i' } });
    if (exists) return res.status(409).json({ error: 'Hotel already exists.' });
    const newHotel = new Hotel({
      name,
      location,
      price: Number(price),
      image: image || "Rectangle 29.png",
      category,
      singleBed: singleBed ? Number(singleBed) : undefined,
      doubleBed: doubleBed ? Number(doubleBed) : undefined,
      singleBedAvailable: typeof singleBedAvailable === 'boolean' ? singleBedAvailable : true,
      doubleBedAvailable: typeof doubleBedAvailable === 'boolean' ? doubleBedAvailable : true
    });
    await newHotel.save();
    res.status(201).json(newHotel);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add hotel' });
  }
});

// API: Remove a hotel by name
app.delete('/api/hotels/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const removed = await Hotel.findOneAndDelete({ name: { $regex: `^${name}$`, $options: 'i' } });
    if (!removed) {
      return res.status(404).json({ error: 'Hotel not found.' });
    }
    res.json({ removed });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete hotel' });
  }
});

// Car schema and model
const carSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  price: { type: Number, required: true },
  image: { type: String }, // filename in /public/images/ or URL
  category: { type: String, enum: ['recommended', 'fivestar', 'popular', 'luxury'], required: true },
  carAvailable: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
});
const Car = mongoose.model('Car', carSchema);

// API: Get all cars
app.get('/api/cars', async (req, res) => {
  try {
    const cars = await Car.find({}).sort({ createdAt: -1 });
    res.json(cars);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch cars' });
  }
});

// API: Add a new car
app.post('/api/cars', async (req, res) => {
  try {
    const { name, price, image, category } = req.body;
    if (!name || !price || !category) {
      return res.status(400).json({ error: 'Name, price, and category are required.' });
    }
    // Prevent duplicate car names (case-insensitive)
    const exists = await Car.findOne({ name: { $regex: `^${name}$`, $options: 'i' } });
    if (exists) return res.status(409).json({ error: 'Car already exists.' });
    const newCar = new Car({ name, price: Number(price), image, category });
    await newCar.save();
    res.status(201).json(newCar);
  } catch (err) {
    res.status(500).json({ error: 'Failed to add car' });
  }
});

// API: Remove a car by name
app.delete('/api/cars/:name', async (req, res) => {
  try {
    const name = req.params.name;
    const removed = await Car.findOneAndDelete({ name: { $regex: `^${name}$`, $options: 'i' } });
    if (!removed) {
      return res.status(404).json({ error: 'Car not found.' });
    }
    res.json({ removed });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete car' });
  }
});

// Update car availability by name
app.post('/api/cars/:name/availability', async (req, res) => {
  try {
    const { available } = req.body;
    if (typeof available !== 'boolean') {
      return res.status(400).json({ error: 'available must be a boolean' });
    }
    const car = await Car.findOneAndUpdate(
      { name: { $regex: `^${req.params.name}$`, $options: 'i' } },
      { carAvailable: available },
      { new: true }
    );
    if (!car) {
      return res.status(404).json({ error: 'Car not found.' });
    }
    res.json({ car });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update car availability' });
  }
});

// Add /hotels route to render hotels.ejs with hotels grouped by category
app.get('/hotels', async (req, res) => {
  try {
    const { location, checkin, checkout, guests } = req.query;
    let recommendedHotels, fivestarHotels, popularHotels;
    let search = { location, checkin, checkout, guests };
    if (location) {
      // Filter by location (case-insensitive, partial match)
      const locRegex = new RegExp(location, 'i');
      recommendedHotels = await Hotel.find({ category: 'recommended', location: locRegex }).sort({ createdAt: -1 });
      fivestarHotels = await Hotel.find({ category: 'fivestar', location: locRegex }).sort({ createdAt: -1 });
      popularHotels = await Hotel.find({ category: 'popular', location: locRegex }).sort({ createdAt: -1 });
    } else {
      recommendedHotels = await Hotel.find({ category: 'recommended' }).sort({ createdAt: -1 });
      fivestarHotels = await Hotel.find({ category: 'fivestar' }).sort({ createdAt: -1 });
      popularHotels = await Hotel.find({ category: 'popular' }).sort({ createdAt: -1 });
    }
    res.render('hotels', {
      recommendedHotels,
      fivestarHotels,
      popularHotels,
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user,
      search
    });
  } catch (err) {
    res.render('hotels', {
      recommendedHotels: [],
      fivestarHotels: [],
      popularHotels: [],
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user,
      search: {}
    });
  }
});

// Add /cars route to render cars.ejs with cars grouped by category
app.get('/cars', async (req, res) => {
  try {
    let recommendedCars = await Car.find({ category: 'recommended' }).sort({ createdAt: -1 });
    let fivestarCars = await Car.find({ category: 'fivestar' }).sort({ createdAt: -1 });
    let popularCars = await Car.find({ category: 'popular' }).sort({ createdAt: -1 });
    let luxuryCars = await Car.find({ category: 'luxury' }).sort({ createdAt: -1 });
    res.render('cars', {
      recommendedCars,
      fivestarCars,
      popularCars,
      luxuryCars,
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user
    });
  } catch (err) {
    res.render('cars', {
      recommendedCars: [],
      fivestarCars: [],
      popularCars: [],
      luxuryCars: [],
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user
    });
  }
});

app.get('/contact', function(req, res) {
  res.render('contact', {
    value: req.isAuthenticated() ? 1 : 0,
    data: req.user
  });
});

// API endpoint for searching hotels by location (for destination page)
app.get('/api/hotels/search', async (req, res) => {
  try {
    const { location } = req.query;
    if (!location) return res.status(400).json({ error: 'Location is required.' });
    const locRegex = new RegExp(location, 'i');
    const hotels = await Hotel.find({ location: locRegex }).sort({ createdAt: -1 });
    res.json(hotels);
  } catch (err) {
    res.status(500).json({ error: 'Failed to search hotels' });
  }
});

app.get('/destination', function(req, res) {
  res.render('destination', {
    value: req.isAuthenticated() ? 1 : 0,
    data: req.user
  });
});

// Order schema and model
const orderSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  itemName: { type: String, required: true },
  itemType: { type: String, enum: ['hotel', 'car'], required: true },
  amount: { type: Number, required: true },
  date: { type: String, required: true },
  people: { type: Number, required: true },
  status: { type: String, enum: ['confirmed', 'cancelled', 'completed'], default: 'confirmed' },
  bookingId: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now },
  userEmail: { type: String }
});
const Order = mongoose.model('Order', orderSchema);

// Profile Management API Routes
app.post('/api/profile/update', ensureAuthenticated, async (req, res) => {
  try {
    const { username, newPassword } = req.body;
    const userId = req.user._id;
    
    // Check if username is already taken by another user
    if (username !== req.user.username) {
      const existingUser = await User.findOne({ username: username });
      if (existingUser) {
        return res.status(400).json({ error: 'Email already exists' });
      }
    }
    
    // Update user information
    const updateData = { username: username };
    
    // Update password if provided
    if (newPassword && newPassword.length >= 6) {
      const user = await User.findById(userId);
      await user.setPassword(newPassword);
      await user.save();
    }
    
    // Update username
    await User.findByIdAndUpdate(userId, updateData);
    
    res.json({ success: true, message: 'Profile updated successfully' });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

// Get user orders
app.get('/api/orders', ensureAuthenticated, async (req, res) => {
  try {
    const orders = await Order.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(20); // Limit to last 20 orders
    
    res.json(orders);
  } catch (err) {
    console.error('Get orders error:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// Create order (called after successful payment)
app.post('/api/orders', ensureAuthenticated, async (req, res) => {
  try {
    const { itemName, itemType, amount, date, people } = req.body;
    
    // Generate unique booking ID
    const bookingId = 'BK' + Date.now() + Math.random().toString(36).substr(2, 5).toUpperCase();
    
    const order = new Order({
      userId: req.user._id,
      itemName,
      itemType,
      amount,
      date,
      people,
      bookingId,
      userEmail: req.user.email || ''
    });
    
    await order.save();
    // Send booking confirmation email to user
    if (req.user && req.user.email) {
      await transporter.sendMail({
        from: process.env.EMAIL_USER,
        to: req.user.email,
        subject: 'Booking Confirmation',
        html: `<h2>Thank you for your booking!</h2><p>Your booking for <b>${order.itemName}</b> (${order.itemType}) is confirmed.<br>Booking ID: <b>${order.bookingId}</b></p>`
      });
    }
    // Send notification to admin
    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: ADMIN_EMAIL,
      subject: 'New Booking',
      html: `<p>User <b>${req.user.username}</b> booked <b>${order.itemName}</b> (${order.itemType})<br>Booking ID: <b>${order.bookingId}</b></p>`
    });
    res.status(201).json({ success: true, order });
  } catch (err) {
    console.error('Create order error:', err);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

// Hotel details route
app.get('/hotels/:id', async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id);
    if (!hotel) {
      return res.status(404).send('Hotel not found');
    }
    res.render('hotelsFile', {
      hotel,
      value: req.isAuthenticated() ? 1 : 0,
      data: req.user
    });
  } catch (err) {
    res.status(500).send('Error loading hotel details');
  }
});

// Update hotel room availability by name
app.post('/api/hotels/:name/availability', async (req, res) => {
  try {
    const { available } = req.body;
    if (typeof available !== 'boolean') {
      return res.status(400).json({ error: 'available must be a boolean' });
    }
    const hotel = await Hotel.findOneAndUpdate(
      { name: { $regex: `^${req.params.name}$`, $options: 'i' } },
      { roomsAvailable: available },
      { new: true }
    );
    if (!hotel) return res.status(404).json({ error: 'Hotel not found' });
    res.json({ success: true, hotel });
  } catch (err) {
    res.status(500).json({ error: 'Failed to update availability' });
  }
  
});

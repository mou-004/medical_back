# MediCare Connect – Backend

A RESTful backend API for **MediCare Connect**, a Hospital Appointment and Healthcare Management System. It provides secure authentication, role-based access control, doctor management, appointment booking, payment processing, reviews, prescriptions, and administrative analytics.

## 🚀 Project Overview

MediCare Connect connects patients, doctors, and administrators through a centralized healthcare management platform.

### User Roles

- **Patient:** Search doctors, book appointments, make payments, view appointment history, and submit reviews.
- **Doctor:** Manage professional profiles, schedules, appointments, and prescriptions.
- **Admin:** Manage users, verify doctors, monitor appointments, payments, and platform analytics.

## 🛠️ Technologies Used

- Node.js
- Express.js
- MongoDB
- Mongoose
- Firebase Authentication
- JWT (JSON Web Token)
- Stripe Payment Gateway
- Firebase Admin SDK
- CORS
- dotenv

## 📁 Project Structure

```text
server/
│
├── index.js
├── index.backup.js
├── seedDoctors.js
├── package.json
├── package-lock.json
├── .env.example
├── .gitignore
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone YOUR_SERVER_REPOSITORY_URL
```

### 2. Navigate to the Server Directory

```bash
cd medicare-connect-server
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Create a `.env` file in the server root directory.

```env
PORT=5000

MONGODB_URI=your_mongodb_connection_string

JWT_SECRET=your_secure_jwt_secret

STRIPE_SECRET_KEY=your_stripe_secret_key

CLIENT_ORIGIN=http://localhost:5185

ADMIN_EMAIL=your_admin_email

FIREBASE_SERVICE_ACCOUNT_JSON=your_firebase_service_account_json
```

**Important:** Replace the example values with your actual credentials. Never upload `.env` or Firebase service-account credentials to GitHub.

### 5. Start the Development Server

```bash
npm run dev
```

The backend will run at:

```text
http://localhost:5000
```

### 6. Start the Production Server

```bash
npm start
```

## 🔐 Authentication and Authorization

MediCare Connect uses Firebase Authentication and JWT-based API protection.

- Firebase handles user authentication.
- The backend verifies Firebase ID tokens.
- JWT tokens are issued after successful authentication.
- Protected API endpoints require valid JWT authentication.
- Role-based authorization restricts access according to user roles.
- User roles and account status are checked against database records.

### Supported Authentication Methods

- Email and Password Authentication
- Google Authentication

### User Roles

| Role | Access |
|---|---|
| Patient | Patient dashboard and healthcare services |
| Doctor | Doctor dashboard and appointment management |
| Admin | Administrative dashboard and management |

## 💳 Payment Integration

Stripe is integrated to support online consultation payments.

Payment-related functionality includes:

- Consultation fee payment
- Stripe Checkout integration
- Payment session verification
- Transaction record storage
- Payment history

**Note:** The current implementation is a starter integration. Production deployment requires signed Stripe webhook verification, reliable payment reconciliation, and refund handling.

## 🗄️ Database Collections

The application uses MongoDB to manage healthcare-related information.

| Collection | Purpose |
|---|---|
| Users | User profiles and account information |
| Doctors | Doctor profiles and availability |
| Appointments | Appointment bookings and statuses |
| Reviews | Patient feedback and ratings |
| Payments | Transaction records |
| Prescriptions | Medical prescriptions |

## 🌐 Deployment

The backend can be deployed using platforms such as Render.

### Render Deployment Configuration

| Setting | Value |
|---|---|
| Environment | Node |
| Build Command | `npm install` |
| Start Command | `npm start` |
| Root Directory | `.` |

Configure all required environment variables in the Render dashboard.

Set `CLIENT_ORIGIN` to the deployed frontend URL.

## 🔒 Security Considerations

- JWT-based authentication
- Firebase ID token verification
- Role-based authorization
- Environment-based configuration
- Protected API routes
- CORS configuration

Before production use, implement and verify additional security controls, including API rate limiting, strict input validation, secure payment webhooks, appointment concurrency protection, and medical-data privacy safeguards.

## 📌 Future Improvements

- Stripe webhook implementation
- Email appointment reminders
- Advanced appointment scheduling
- Improved API validation
- Automated testing
- Enhanced security monitoring

## 👨‍💻 Project Information

**Project Name:** MediCare Connect  
**Project Type:** Hospital Appointment and Healthcare Management System  
**Backend:** Node.js, Express.js and MongoDB  
**Authentication:** Firebase and JWT  
**Payment Gateway:** Stripe

---

**MediCare Connect – Connecting Patients with Better Healthcare.**

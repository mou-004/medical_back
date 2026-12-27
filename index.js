
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import admin from 'firebase-admin';
import jwt from 'jsonwebtoken';
import Stripe from 'stripe';
import { readFileSync } from 'node:fs';
import dns from 'node:dns';

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors({
    origin: process.env.CLIENT_ORIGIN
}));

app.use(express.json());

const serviceAccount = JSON.parse(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    readFileSync(
        new URL('./serviceAccount.json', import.meta.url),
        'utf8'
    )
);

admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
});

console.log('Firebase Admin initialized successfully');

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const dnsServers = (
    process.env.DNS_SERVERS || '1.1.1.1,8.8.8.8'
).split(',').map(server => server.trim());

dns.setServers(dnsServers);

console.log('DNS Servers:', dns.getServers());

try {
    await mongoose.connect(process.env.MONGODB_URI, {
        serverSelectionTimeoutMS: 30000
    });

    console.log('MongoDB connected successfully');
} catch (error) {
    console.error('MongoDB connection failed:', error.message);
    process.exit(1);
}

const model = (name, schema) =>
    mongoose.model(
        name,
        new mongoose.Schema(schema, {
            timestamps: true
        })
    );

const U = model('User', {
    uid: {
        type: String,
        unique: true
    },
    name: String,
    email: String,
    photo: String,
    phone: String,
    gender: String,
    favorites: {
        type: [String],
        default: []
    },
    role: String,
    status: String
});

const D = model('Doctor', {
    userId: String,
    doctorName: String,
    specialization: String,
    qualifications: String,
    experience: {
        type: Number,
        min: 0
    },
    consultationFee: {
        type: Number,
        min: 0
    },
    hospitalName: String,
    profileImage: String,
    availableFrom: String,
    availableUntil: String,
    availableDays: [String],
    availableSlots: [String],
    verificationStatus: String,
    rating: {
        type: Number,
        default: 0
    }
});

const A = model('Appointment', {
    patientId: String,
    doctorId: String,
    appointmentDate: String,
    appointmentTime: String,
    appointmentStatus: String,
    symptoms: String,
    paymentStatus: String,
    amount: Number
});

const R = model('Review', {
    patientId: String,
    doctorId: String,
    rating: {
        type: Number,
        min: 1,
        max: 5,
        required: true
    },
    reviewText: String
});

const P = model('Payment', {
    appointmentId: String,
    patientId: String,
    doctorId: String,
    amount: Number,
    transactionId: {
        type: String,
        unique: true
    },
    paymentDate: Date
});

const X = model('Prescription', {
    doctorId: String,
    patientId: String,
    appointmentId: String,
    diagnosis: String,
    medications: String,
    notes: String
});

const wrap = fn => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

const fail = (res, message, code = 400) =>
    res.status(code).json({
        error: message
    });

const pick = (body, keys) =>
    Object.fromEntries(
        keys
            .filter(key => body[key] !== undefined)
            .map(key => [key, body[key]])
    );

await A.collection.createIndex(
    {
        doctorId: 1,
        appointmentDate: 1,
        appointmentTime: 1
    },
    {
        unique: true,
        partialFilterExpression: {
            appointmentStatus: {
                $in: [
                    'pending_payment',
                    'requested',
                    'accepted',
                    'completed'
                ]
            }
        }
    }
);

const validSlot = (d, date, time) => {
    if (
        !d ||
        d.verificationStatus !== 'verified' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(date || '') ||
        !d.availableSlots.includes(time)
    ) {
        return false;
    }

    const day = new Date(date + 'T00:00:00Z');

    if (
        !Number.isFinite(+day) ||
        day.toISOString().slice(0, 10) !== date ||
        date < new Date().toISOString().slice(0, 10)
    ) {
        return false;
    }

    if (
        (d.availableFrom && date < d.availableFrom) ||
        (d.availableUntil && date > d.availableUntil)
    ) {
        return false;
    }

    const weekday = day.toLocaleDateString('en-US', {
        weekday: 'long',
        timeZone: 'UTC'
    }).toLowerCase();

    return d.availableDays.some(
        x => x.toLowerCase().slice(0, 3) === weekday.slice(0, 3)
    );
};

const activeDoctor = async d =>
    d && await U.exists({
        _id: d.userId,
        status: 'active'
    });

const refreshRating = async id => {
    const rows = await R.find({
        doctorId: id
    }).select('rating');

    await D.findByIdAndUpdate(id, {
        rating: rows.length
            ? rows.reduce((n, r) => n + r.rating, 0) / rows.length
            : 0
    });
};

app.get('/', (req, res) => {
    res.json({
        success: true,
        message: 'MediCare Connect API is running'
    });
});

app.post('/auth', wrap(async (req, res) => {
    const token = await admin.auth().verifyIdToken(
        req.body.token
    );

    let user = await U.findOne({
        uid: token.uid
    });

    if (!user) {
        user = await U.create({
            uid: token.uid,
            email: token.email,
            name: token.name || req.body.name,
            photo: token.picture || req.body.photo,
            role:
                token.email_verified &&
                token.email === process.env.ADMIN_EMAIL
                    ? 'admin'
                    : req.body.role === 'doctor'
                    ? 'doctor'
                    : 'patient',
            status: 'active'
        });
    }

    if (user.status !== 'active') {
        return fail(res, 'Account suspended', 403);
    }

    if (user.role === 'doctor') {
        await D.updateOne(
            {
                userId: String(user._id)
            },
            {
                $setOnInsert: {
                    doctorName: user.name,
                    verificationStatus: 'pending',
                    consultationFee: 0
                }
            },
            {
                upsert: true
            }
        );
    }

    const accessToken = jwt.sign(
        {
            id: user.id
        },
        process.env.JWT_SECRET,
        {
            expiresIn: '1d'
        }
    );

    res.json({
        user,
        token: accessToken
    });
}));

const auth = wrap(async (req, res, next) => {
    try {
        const token = req.headers.authorization
            ?.split(' ')[1];

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = await U.findById(decoded.id);

        if (
            !req.user ||
            req.user.status !== 'active'
        ) {
            return fail(res, 'Unauthorized', 401);
        }

        next();
    } catch {
        return fail(res, 'Unauthorized', 401);
    }
});

const role = (...roles) => (req, res, next) =>
    roles.includes(req.user.role)
        ? next()
        : fail(res, 'Forbidden', 403);

const doctor = async req =>
    D.findOne({
        userId: req.user.id
    });

app.get('/doctors', wrap(async (req, res) => {
    const filter = {
        verificationStatus: 'verified',
        userId: {
            $in: (
                await U.find({
                    role: 'doctor',
                    status: 'active'
                }).select('_id')
            ).map(u => u.id)
        }
    };

    if (req.query.search) {
        const search = String(req.query.search)
            .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

        filter.$or = [
            {
                doctorName: {
                    $regex: search,
                    $options: 'i'
                }
            },
            {
                specialization: {
                    $regex: search,
                    $options: 'i'
                }
            }
        ];
    }

    const page = Math.max(
        1,
        Math.floor(Number(req.query.page) || 1)
    );

    const sort = {
        fee: {
            consultationFee: 1
        },
        experience: {
            experience: -1
        },
        rating: {
            rating: -1
        }
    }[req.query.sort] || {
        createdAt: -1
    };

    const items = await D.find(filter)
        .sort(sort)
        .skip((page - 1) * 9)
        .limit(9);

    const total = await D.countDocuments(filter);

    res.json({
        items,
        total
    });
}));

app.get('/doctors/:id', wrap(async (req, res) => {
    const result = await D.findOne({
        _id: req.params.id,
        verificationStatus: 'verified'
    });

    if (!await activeDoctor(result)) {
        return fail(res, 'Doctor unavailable', 404);
    }

    res.json(result);
}));

app.get('/stats', wrap(async (req, res) => {
    const [doctors, patients, appointments, reviews] =
        await Promise.all([
            D.countDocuments({
                verificationStatus: 'verified'
            }),
            U.countDocuments({
                role: 'patient'
            }),
            A.countDocuments(),
            R.countDocuments()
        ]);

    res.json({
        doctors,
        patients,
        appointments,
        reviews
    });
}));

app.get('/reviews', wrap(async (req, res) => {
    const reviews = await R.find()
        .sort({
            createdAt: -1
        })
        .limit(12);

    res.json(reviews);
}));

app.use(auth);

app.patch(
    '/favorites/:id',
    role('patient'),
    wrap(async (req, res) => {
        const d = await D.findOne({
            _id: req.params.id,
            verificationStatus: 'verified'
        });

        if (req.body.saved && !await activeDoctor(d)) {
            return fail(res, 'Doctor unavailable', 404);
        }

        const u = await U.findByIdAndUpdate(
            req.user.id,
            req.body.saved
                ? {
                    $addToSet: {
                        favorites: req.params.id
                    }
                }
                : {
                    $pull: {
                        favorites: req.params.id
                    }
                },
            {
                new: true
            }
        );

        res.json(u);
    })
);

app.get('/me', (req, res) => {
    res.json(req.user);
});

app.patch('/me', wrap(async (req, res) => {
    const user = await U.findByIdAndUpdate(
        req.user.id,
        pick(req.body, [
            'name',
            'photo',
            'phone',
            'gender'
        ]),
        {
            new: true,
            runValidators: true
        }
    );

    res.json(user);
}));

app.get('/dashboard', wrap(async (req, res) => {
    const doctorProfile = await doctor(req);

    const filter =
        req.user.role === 'admin'
            ? {}
            : req.user.role === 'doctor'
            ? {
                doctorId: doctorProfile?.id || 'none'
            }
            : {
                patientId: req.user.id
            };

    res.json({
        appointments: await A.find(filter),
        payments: await P.find(filter),
        reviews: await R.find(filter),
        prescriptions: await X.find(filter),
        doctor: doctorProfile,
        favorites: req.user.role === 'patient'
            ? await D.find({
                _id: {
                    $in: req.user.favorites || []
                },
                verificationStatus: 'verified'
            })
            : [],
        directory: await D.find({
            _id: {
                $in: await A.distinct('doctorId', filter)
            }
        }).select('doctorName specialization availableDays availableSlots'),
        patientDirectory: req.user.role === 'doctor'
            ? await U.find({
                _id: {
                    $in: await A.distinct('patientId', filter)
                }
            }).select('name')
            : [],
        users: req.user.role === 'admin'
            ? await U.find()
            : [],
        doctors: req.user.role === 'admin'
            ? await D.find()
            : []
    });
}));

app.patch(
    '/doctor',
    role('doctor'),
    wrap(async (req, res) => {
        const current = await D.findOne({
            userId: req.user.id
        });

        const from = req.body.availableFrom ?? current?.availableFrom;
        const until = req.body.availableUntil ?? current?.availableUntil;

        const validDate = v =>
            !v || (
                /^\d{4}-\d{2}-\d{2}$/.test(v) &&
                Number.isFinite(+new Date(v + 'T00:00:00Z')) &&
                new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v
            );

        if (
            !validDate(from) ||
            !validDate(until) ||
            (from && until && from > until)
        ) {
            return fail(res, 'Invalid availability date range');
        }

        const result = await D.findOneAndUpdate(
            {
                userId: req.user.id
            },
            pick(req.body, [
                'doctorName',
                'specialization',
                'qualifications',
                'experience',
                'consultationFee',
                'hospitalName',
                'profileImage',
                'availableFrom',
                'availableUntil',
                'availableDays',
                'availableSlots'
            ]),
            {
                new: true,
                runValidators: true
            }
        );

        res.json(result);
    })
);

app.post(
    '/appointments',
    role('patient'),
    wrap(async (req, res) => {
        const selectedDoctor = await D.findOne({
            _id: req.body.doctorId,
            verificationStatus: 'verified'
        });

        if (
            !await activeDoctor(selectedDoctor) ||
            !validSlot(
                selectedDoctor,
                req.body.appointmentDate,
                req.body.appointmentTime
            ) ||
            !(selectedDoctor.consultationFee > 0)
        ) {
            return fail(res, 'Invalid or unavailable appointment');
        }

        const appointment = await A.create({
            ...pick(req.body, [
                'appointmentDate',
                'appointmentTime',
                'symptoms'
            ]),
            doctorId: selectedDoctor.id,
            patientId: req.user.id,
            amount: selectedDoctor.consultationFee,
            appointmentStatus: 'pending_payment',
            paymentStatus: 'unpaid'
        });

        res.json(appointment);
    })
);

app.patch('/appointments/:id', wrap(async (req, res) => {
    const appointment = await A.findById(
        req.params.id
    );

    if (!appointment) {
        return fail(res, 'Appointment not found', 404);
    }

    if (
        req.user.role === 'patient' &&
        appointment.patientId === req.user.id
    ) {
        if (
            req.body.appointmentStatus === 'cancelled' &&
            [
                'pending_payment',
                'requested',
                'accepted'
            ].includes(appointment.appointmentStatus)
        ) {
            appointment.appointmentStatus = 'cancelled';
        } else if (
            [
                'pending_payment',
                'requested'
            ].includes(appointment.appointmentStatus)
        ) {
            const selectedDoctor = await D.findById(
                appointment.doctorId
            );

            if (
                !await activeDoctor(selectedDoctor) ||
                !validSlot(
                    selectedDoctor,
                    req.body.appointmentDate,
                    req.body.appointmentTime
                )
            ) {
                return fail(res, 'Invalid slot');
            }

            appointment.set(
                pick(req.body, [
                    'appointmentDate',
                    'appointmentTime'
                ])
            );
        } else {
            return fail(res, 'Invalid change');
        }
    } else if (
        req.user.role === 'doctor' &&
        appointment.doctorId === (await doctor(req))?.id &&
        appointment.paymentStatus === 'paid'
    ) {
        const nextStatus = req.body.appointmentStatus;

        const allowedTransitions = {
            requested: [
                'accepted',
                'rejected'
            ],
            accepted: [
                'completed'
            ]
        };

        if (
            !(
                allowedTransitions[
                    appointment.appointmentStatus
                ] || []
            ).includes(nextStatus)
        ) {
            return fail(res, 'Invalid transition');
        }

        appointment.appointmentStatus = nextStatus;
    } else {
        return fail(res, 'Forbidden', 403);
    }

    res.json(await appointment.save());
}));

app.post(
    '/checkout/:id',
    role('patient'),
    wrap(async (req, res) => {
        const appointment = await A.findOne({
            _id: req.params.id,
            patientId: req.user.id,
            paymentStatus: 'unpaid',
            appointmentStatus: 'pending_payment'
        });

        if (!appointment) {
            return fail(res, 'Invalid appointment');
        }

        const session = await stripe.checkout.sessions.create({
            mode: 'payment',
            line_items: [
                {
                    price_data: {
                        currency: 'usd',
                        product_data: {
                            name: 'Medical consultation'
                        },
                        unit_amount: Math.round(
                            appointment.amount * 100
                        )
                    },
                    quantity: 1
                }
            ],
            metadata: {
                appointmentId: appointment.id,
                patientId: req.user.id
            },
            success_url:
                process.env.CLIENT_ORIGIN +
                '/dashboard?session_id={CHECKOUT_SESSION_ID}',
            cancel_url:
                process.env.CLIENT_ORIGIN +
                '/dashboard'
        }, {
            idempotencyKey: 'appointment-' + appointment.id
        });

        res.json({
            url: session.url
        });
    })
);

app.post(
    '/payment/confirm',
    role('patient'),
    wrap(async (req, res) => {
        const session = await stripe.checkout.sessions.retrieve(
            req.body.sessionId
        );

        if (
            session.payment_status !== 'paid' ||
            session.metadata?.patientId !== req.user.id
        ) {
            return fail(res, 'Payment not verified');
        }

        const appointment = await A.findOne({
            _id: session.metadata.appointmentId,
            patientId: req.user.id
        });

        if (
            !appointment ||
            session.amount_total !== Math.round(appointment.amount * 100)
        ) {
            return fail(res, 'Amount mismatch');
        }

        await P.updateOne(
            {
                transactionId: session.id
            },
            {
                $setOnInsert: {
                    appointmentId: appointment.id,
                    patientId: appointment.patientId,
                    doctorId: appointment.doctorId,
                    amount: appointment.amount,
                    paymentDate: new Date()
                }
            },
            {
                upsert: true
            }
        );

        appointment.paymentStatus = 'paid';

        if (appointment.appointmentStatus === 'pending_payment') {
            appointment.appointmentStatus = 'requested';
        }

        await appointment.save();

        res.json({
            ok: true
        });
    })
);

app.post(
    '/reviews',
    role('patient'),
    wrap(async (req, res) => {
        const completedAppointment = await A.exists({
            patientId: req.user.id,
            doctorId: req.body.doctorId,
            appointmentStatus: 'completed'
        });

        if (
            !completedAppointment ||
            !(
                req.body.rating >= 1 &&
                req.body.rating <= 5
            )
        ) {
            return fail(
                res,
                'Completed appointment and valid rating required'
            );
        }

        const review = await R.create({
            ...pick(req.body, [
                'doctorId',
                'rating',
                'reviewText'
            ]),
            patientId: req.user.id
        });

        if (!review) {
            return fail(res, 'Review not found', 404);
        }

        await refreshRating(review.doctorId);

        res.json(review);
    })
);

app.patch(
    '/reviews/:id',
    role('patient'),
    wrap(async (req, res) => {
        if (
            !(
                req.body.rating >= 1 &&
                req.body.rating <= 5
            )
        ) {
            return fail(res, 'Invalid rating');
        }

        const review = await R.findOneAndUpdate(
            {
                _id: req.params.id,
                patientId: req.user.id
            },
            pick(req.body, [
                'rating',
                'reviewText'
            ]),
            {
                new: true,
                runValidators: true
            }
        );

        if (!review) {
            return fail(res, 'Review not found', 404);
        }

        await refreshRating(review.doctorId);

        res.json(review);
    })
);

app.delete(
    '/reviews/:id',
    role('patient'),
    wrap(async (req, res) => {
        const result = await R.findOneAndDelete({
            _id: req.params.id,
            patientId: req.user.id
        });

        if (!result) {
            return fail(res, 'Review not found', 404);
        }

        await refreshRating(result.doctorId);

        res.json({
            ok: true
        });
    })
);

app.post(
    '/prescriptions',
    role('doctor'),
    wrap(async (req, res) => {
        const doctorProfile = await doctor(req);

        if (!doctorProfile) {
            return fail(res, 'Doctor profile not found', 404);
        }

        const appointment = await A.findOne({
            _id: req.body.appointmentId,
            doctorId: doctorProfile.id,
            appointmentStatus: 'completed'
        });

        if (!appointment) {
            return fail(
                res,
                'Completed appointment required'
            );
        }

        if (
            !String(req.body.diagnosis || '').trim() ||
            !String(req.body.medications || '').trim()
        ) {
            return fail(res, 'Diagnosis and medications required');
        }

        const prescription = await X.findOneAndUpdate(
            {
                appointmentId: appointment.id,
                doctorId: doctorProfile.id
            },
            {
                $set: {
                    ...pick(req.body, [
                        'diagnosis',
                        'medications',
                        'notes'
                    ]),
                    patientId: appointment.patientId
                }
            },
            {
                upsert: true,
                new: true,
                runValidators: true
            }
        );

        res.json(prescription);
    })
);

app.patch(
    '/admin/doctors/:id',
    role('admin'),
    wrap(async (req, res) => {
        if (
            ![
                'verified',
                'pending',
                'rejected'
            ].includes(req.body.verificationStatus)
        ) {
            return fail(res, 'Invalid status');
        }

        const result = await D.findByIdAndUpdate(
            req.params.id,
            {
                verificationStatus: req.body.verificationStatus
            },
            {
                new: true,
                runValidators: true
            }
        );

        res.json(result);
    })
);

app.patch(
    '/admin/users/:id',
    role('admin'),
    wrap(async (req, res) => {
        if (
            req.params.id === req.user.id ||
            ![
                'active',
                'suspended'
            ].includes(req.body.status)
        ) {
            return fail(res, 'Invalid status');
        }

        const user = await U.findByIdAndUpdate(
            req.params.id,
            {
                status: req.body.status
            },
            {
                new: true,
                runValidators: true
            }
        );

        res.json(user);
    })
);

app.delete(
    '/admin/users/:id',
    role('admin'),
    wrap(async (req, res) => {
        if (req.params.id === req.user.id) {
            return fail(res, 'Cannot delete yourself');
        }

        const user = await U.findById(req.params.id);

        if (user) {
            await admin.auth().deleteUser(user.uid);

            await D.deleteOne({
                userId: user.id
            });

            await user.deleteOne();
        }

        res.json({
            ok: true
        });
    })
);

app.use((error, req, res, next) => {
    console.error(error);

    if (error.code === 11000) {
        return fail(res, 'This slot or record is already reserved', 409);
    }

    if (['ValidationError', 'CastError'].includes(error.name)) {
        return fail(res, 'Invalid input', 400);
    }

    fail(res, 'Request failed', 500);
});

app.listen(PORT, () => {
    console.log('====================================');
    console.log('MediCare Connect Server Started');
    console.log(`Server: http://localhost:${PORT}`);
    console.log(`API: http://localhost:${PORT}/stats`);
    console.log('====================================');
});

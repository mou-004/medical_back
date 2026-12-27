import 'dotenv/config';
import mongoose from 'mongoose';
import dns from 'node:dns';

// DNS Configuration
dns.setServers(
    (process.env.DNS_SERVERS || '1.1.1.1,8.8.8.8')
        .split(',')
        .map(server => server.trim())
);

// User Schema
const userSchema = new mongoose.Schema({
    uid: { type: String, unique: true },
    name: String,
    email: String,
    photo: String,
    phone: String,
    gender: String,
    favorites: { type: [String], default: [] },
    role: String,
    status: String
}, { timestamps: true });

// Doctor Schema
const doctorSchema = new mongoose.Schema({
    userId: String,
    doctorName: String,
    specialization: String,
    qualifications: String,
    experience: Number,
    consultationFee: Number,
    hospitalName: String,
    profileImage: String,
    availableDays: [String],
    availableSlots: [String],
    verificationStatus: String,
    rating: { type: Number, default: 0 }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);
const Doctor = mongoose.model('Doctor', doctorSchema);

// Demo Profile Images
const images = {
    female1: 'https://randomuser.me/api/portraits/women/44.jpg',
    female2: 'https://randomuser.me/api/portraits/women/65.jpg',
    female3: 'https://randomuser.me/api/portraits/women/68.jpg',
    female4: 'https://randomuser.me/api/portraits/women/26.jpg',
    female5: 'https://randomuser.me/api/portraits/women/47.jpg',
    female6: 'https://randomuser.me/api/portraits/women/50.jpg',
    male1: 'https://randomuser.me/api/portraits/men/32.jpg',
    male2: 'https://randomuser.me/api/portraits/men/46.jpg',
    male3: 'https://randomuser.me/api/portraits/men/52.jpg',
    male4: 'https://randomuser.me/api/portraits/men/75.jpg',
    male5: 'https://randomuser.me/api/portraits/men/60.jpg',
    male6: 'https://randomuser.me/api/portraits/men/85.jpg'
};

// Static Demo Doctor Dataset
const doctors = [
    {
        doctorName: 'Dr. Sarah Mitchell',
        specialization: 'Cardiology',
        qualifications: 'MBBS, MD, FACC',
        experience: 15,
        consultationFee: 80,
        gender: 'Female',
        profileImage: images.female1
    },
    {
        doctorName: 'Dr. James Anderson',
        specialization: 'Neurology',
        qualifications: 'MBBS, MD, DM',
        experience: 12,
        consultationFee: 90,
        gender: 'Male',
        profileImage: images.male1
    },
    {
        doctorName: 'Dr. Emily Wilson',
        specialization: 'Pediatrics',
        qualifications: 'MBBS, MD Pediatrics',
        experience: 10,
        consultationFee: 50,
        gender: 'Female',
        profileImage: images.female2
    },
    {
        doctorName: 'Dr. Michael Chen',
        specialization: 'Orthopedics',
        qualifications: 'MBBS, MS Orthopedics',
        experience: 18,
        consultationFee: 100,
        gender: 'Male',
        profileImage: images.male2
    },
    {
        doctorName: 'Dr. Sophia Patel',
        specialization: 'Dermatology',
        qualifications: 'MBBS, MD Dermatology',
        experience: 8,
        consultationFee: 60,
        gender: 'Female',
        profileImage: images.female3
    },
    {
        doctorName: 'Dr. Daniel Roberts',
        specialization: 'General Medicine',
        qualifications: 'MBBS, MD Medicine',
        experience: 14,
        consultationFee: 45,
        gender: 'Male',
        profileImage: images.male3
    },
    {
        doctorName: 'Dr. Olivia Brown',
        specialization: 'Gynecology',
        qualifications: 'MBBS, MS, MRCOG',
        experience: 11,
        consultationFee: 70,
        gender: 'Female',
        profileImage: images.female4
    },
    {
        doctorName: 'Dr. David Lee',
        specialization: 'Cardiology',
        qualifications: 'MBBS, MD Cardiology',
        experience: 16,
        consultationFee: 85,
        gender: 'Male',
        profileImage: images.male4
    },
    {
        doctorName: 'Dr. Amelia Clark',
        specialization: 'Ophthalmology',
        qualifications: 'MBBS, MS Ophthalmology',
        experience: 9,
        consultationFee: 55,
        gender: 'Female',
        profileImage: images.female5
    },
    {
        doctorName: 'Dr. William Taylor',
        specialization: 'Psychiatry',
        qualifications: 'MBBS, MD Psychiatry',
        experience: 13,
        consultationFee: 75,
        gender: 'Male',
        profileImage: images.male5
    },
    {
        doctorName: 'Dr. Emma Davis',
        specialization: 'Neurology',
        qualifications: 'MBBS, MD Neurology',
        experience: 10,
        consultationFee: 80,
        gender: 'Female',
        profileImage: images.female6
    },
    {
        doctorName: 'Dr. Alexander Moore',
        specialization: 'Orthopedics',
        qualifications: 'MBBS, MS, FRCS',
        experience: 20,
        consultationFee: 110,
        gender: 'Male',
        profileImage: images.male6
    }
];

// Seed Function
async function seedDoctors() {
    try {
        await mongoose.connect(process.env.MONGODB_URI, {
            serverSelectionTimeoutMS: 30000
        });

        console.log('MongoDB connected successfully');
        console.log('Seeding demo doctors...\n');

        let created = 0;
        let existing = 0;

        for (let i = 0; i < doctors.length; i++) {
            const data = doctors[i];

            const uid = `medicare-demo-doctor-${i + 1}`;
            const email = `demo-doctor-${i + 1}@example.com`;

            // Create matching doctor user
            const user = await User.findOneAndUpdate(
                { uid },
                {
                    $setOnInsert: {
                        uid,
                        name: data.doctorName,
                        email,
                        photo: data.profileImage,
                        gender: data.gender,
                        role: 'doctor',
                        status: 'active',
                        favorites: []
                    }
                },
                {
                    upsert: true,
                    new: true
                }
            );

            // Prevent duplicate doctor profiles
            const existingDoctor = await Doctor.findOne({
                userId: String(user._id)
            });

           if (existingDoctor) {
    await Doctor.updateOne(
        { _id: existingDoctor._id },
        {
            $set: {
                profileImage: data.profileImage
            }
        }
    );

    await User.updateOne(
        { _id: user._id },
        {
            $set: {
                photo: data.profileImage
            }
        }
    );

    console.log(`Image updated: ${data.doctorName}`);

    existing++;
    continue;
}

            // Create verified demo doctor
            await Doctor.create({
                userId: String(user._id),
                doctorName: data.doctorName,
                specialization: data.specialization,
                qualifications: data.qualifications,
                experience: data.experience,
                consultationFee: data.consultationFee,
                hospitalName: 'MediCare Medical Center (Demo)',
                profileImage: data.profileImage,

                availableDays: [
                    'Monday',
                    'Tuesday',
                    'Wednesday',
                    'Thursday',
                    'Friday',
                    'Saturday'
                ],

                availableSlots: [
                    '09:00 AM',
                    '10:00 AM',
                    '11:00 AM',
                    '12:00 PM',
                    '02:00 PM',
                    '03:00 PM',
                    '04:00 PM'
                ],

                verificationStatus: 'verified',
                rating: 0
            });

            created++;

            console.log(
                `Added: ${data.doctorName} - ${data.specialization}`
            );
        }

        console.log('\n====================================');
        console.log('DOCTOR SEEDING COMPLETED');
        console.log(`New doctors: ${created}`);
        console.log(`Existing doctors: ${existing}`);
        console.log(`Total demo records: ${created + existing}`);
        console.log('====================================');

    } catch (error) {
        console.error('Seeding failed:', error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

seedDoctors();
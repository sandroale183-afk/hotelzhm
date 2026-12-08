
const admin = require("firebase-admin");

const {
    onSchedule
} = require("firebase-functions/v2/scheduler");

admin.initializeApp();

const db = admin.firestore();
const messaging = admin.messaging();

// GANTI USERNAME DENGAN USERNAME GITHUB KAMU
const APP_URL = "https://sandroale183-afk.github.io/hotelzhm/";

const TIME_ZONE_DEFAULT = "Asia/Jakarta";

// Mengambil tanggal dan waktu sesuai zona waktu pengguna
function getLocalParts(timeZone) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23"
    }).formatToParts(new Date());

    const result = {};

    parts.forEach(part => {
        result[part.type] = part.value;
    });

    return {
        year: Number(result.year),
        month: Number(result.month),
        day: Number(result.day),
        hour: Number(result.hour),
        minute: Number(result.minute)
    };
}

// Membuat format tanggal YYYY-MM-DD
function getDateString(year, month, day) {
    const date = new Date(Date.UTC(year, month - 1, day));

    return [
        date.getUTCFullYear(),
        String(date.getUTCMonth() + 1).padStart(2, "0"),
        String(date.getUTCDate()).padStart(2, "0")
    ].join("-");
}

// Memeriksa hari kerja
function isWorkingDay(weekdays, date) {
    return Array.isArray(weekdays) &&
        weekdays.includes(date.getUTCDay());
}

// PENGIRIMAN PENGINGAT KERJA OTOMATIS
exports.sendShiftReminders = onSchedule({
    schedule: "every 1 minutes",
    timeZone: TIME_ZONE_DEFAULT,
    timeoutSeconds: 120,
    memory: "256MiB"
}, async () => {

    console.log("Memeriksa jadwal kerja ZHM Premiere Hotel...");

    const schedules = await db.collection("schedules")
        .where("enabled", "==", true)
        .get();

    if (schedules.empty) {
        console.log("Belum ada jadwal kerja aktif.");
        return;
    }

    for (const scheduleDoc of schedules.docs) {

        const data = scheduleDoc.data();

        if (!data.token || !data.workTime) {
            console.log("Token atau jam kerja tidak ditemukan:", scheduleDoc.id);
            continue;
        }

        const timeZone = data.timezone || TIME_ZONE_DEFAULT;
        const local = getLocalParts(timeZone);

        const [workHour, workMinute] =
            data.workTime.split(":").map(Number);

        if (
            !Number.isInteger(workHour) ||
            !Number.isInteger(workMinute) ||
            workHour < 0 ||
            workHour > 23 ||
            workMinute < 0 ||
            workMinute > 59
        ) {
            console.log("Format jam kerja tidak valid:", scheduleDoc.id);
            continue;
        }

        const reminders = Array.isArray(data.reminders)
            ? data.reminders
            : [30, 15, 5, 0];

        const shiftTotal = workHour * 60 + workMinute;
        const currentMinute = local.hour * 60 + local.minute;

        for (const rawOffset of reminders) {

            const offset = Number(rawOffset);

            if (!Number.isInteger(offset) || offset < 0) {
                continue;
            }

            const targetTotal = shiftTotal - offset;

            // Menghitung tanggal shift yang sebenarnya
            const shiftDayOffset = Math.floor(targetTotal / 1440);

            const targetMinute =
                ((targetTotal % 1440) + 1440) % 1440;

            if (currentMinute !== targetMinute) {
                continue;
            }

            const shiftDate = new Date(Date.UTC(
                local.year,
                local.month - 1,
                local.day - shiftDayOffset
            ));

            const weekdays = data.weekdays || [];

            if (!isWorkingDay(weekdays, shiftDate)) {
                continue;
            }

            const dateKey = getDateString(
                shiftDate.getUTCFullYear(),
                shiftDate.getUTCMonth() + 1,
                shiftDate.getUTCDate()
            );

            const eventKey =
                `${dateKey}_${data.workTime}_${offset}`;

            const ref = scheduleDoc.ref;

            // Cegah notifikasi terkirim berulang
            const alreadySent = (data.sentKeys || [])
                .includes(eventKey);

            if (alreadySent) {
                continue;
            }

            let title;
            let body;

            if (offset === 0) {
                title = "Waktunya Mulai Bekerja";

                body =
                    `Shift ${data.shiftName || ""} dimulai sekarang. ` +
                    "Selamat bekerja di ZHM Premiere Hotel!";
            } else {
                title = "Pengingat Jadwal Kerja";

                body =
                    `Shift ${data.shiftName || ""} dimulai ${offset} menit lagi, ` +
                    `pukul ${data.workTime}. Bersiaplah untuk bekerja.`;
            }

            try {

                await messaging.send({
                    token: data.token,

                    notification: {
                        title,
                        body
                    },

                    data: {
                        tag: eventKey,
                        url: APP_URL
                    },

                    webpush: {
                        notification: {
                            title,
                            body,
                            icon: APP_URL + "icon.svg",
                            badge: APP_URL + "icon.svg",
                            tag: eventKey,
                            requireInteraction: true,
                            renotify: true,
                            vibrate: [300, 150, 300, 150, 500]
                        },

                        fcmOptions: {
                            link: APP_URL
                        }
                    }
                });

                // Simpan riwayat notifikasi yang berhasil dikirim
                await ref.update({
                    sentKeys: admin.firestore.FieldValue.arrayUnion(
                        eventKey
                    )
                });

                // Perbarui data lokal agar tidak dikirim dua kali
                data.sentKeys = [
                    ...(data.sentKeys || []),
                    eventKey
                ];

                console.log(
                    "Notifikasi berhasil dikirim:",
                    scheduleDoc.id,
                    eventKey
                );

            } catch (error) {

                console.error(
                    "Gagal mengirim notifikasi:",
                    scheduleDoc.id,
                    error.code,
                    error.message
                );

                if (
                    error.code === "messaging/registration-token-not-registered" ||
                    error.code === "messaging/invalid-registration-token"
                ) {
                    await ref.update({
                        enabled: false
                    });
                }
            }
        }
    }

    console.log("Pemeriksaan jadwal selesai.");
});

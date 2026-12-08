
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-app.js";

import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";

import { getFirestore, doc, setDoc } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

import { getMessaging, getToken } from "https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging.js";

/* ==========================================
   FIREBASE CONFIGURATION
========================================== */

const firebaseConfig = {
  apiKey: "AIzaSyAGpRgQkGPRvhGBCUqHuQlNkfn5d_jItqQ",
  authDomain: "zhm-premiere.firebaseapp.com",
  projectId: "zhm-premiere",
  storageBucket: "zhm-premiere.firebasestorage.app",
  messagingSenderId: "904613435104",
  appId: "1:904613435104:web:0461b41aad0f7a40f26285",
  measurementId: "G-9CDM0F71DT"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const messaging = getMessaging(firebaseApp);

const VAPID_KEY = "BJ5VZwdkF0j8VsYlaeoSlU2UvaPoEzvotlEvEdVVgDxgDgcg-xIGpueCpYWc24L0488A0MMNULW12TS-AIp9sn0";


/* ==========================================
   1. PENGATURAN APLIKASI
========================================== */

const STORAGE_KEY = "zhmShift";
const FIRED_KEY = "zhmAlarmFired";

let serviceWorkerRegistration = null;
let audioContext = null;
let alarmInterval = null;
let checkingAlarm = false;

const CHECK_INTERVAL = 1000;

// Toleransi alarm terlambat ketika tab ditunda browser.
// Alarm maksimal terlambat 5 menit masih dapat dipicu.
const LATE_TOLERANCE = 5 * 60 * 1000;


/* ==========================================
   2. STATUS APLIKASI
========================================== */

function showStatus(message) {
  const status = document.getElementById("alarmStatus");

  if (status) status.textContent = message;

  console.log("[ZHM]", message);
}


/* ==========================================
   3. TANGGAL HARI INI
========================================== */

function updateToday() {
  const element = document.getElementById("today");

  if (!element) return;

  element.textContent = new Date().toLocaleDateString(
    "id-ID",
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    }
  );
}


/* ==========================================
   4. HARI KERJA
========================================== */

function getSelectedWeekdays() {
  return [...document.querySelectorAll(
    ".days input[type='checkbox']:checked"
  )].map(input => Number(input.value));
}


/* ==========================================
   5. WAKTU PENGINGAT
========================================== */

function getSelectedReminders() {
  return [...document.querySelectorAll(
    ".reminder-options input[type='checkbox']:checked"
  )]
    .map(input => Number(input.value))
    .filter(value => Number.isInteger(value) && value >= 0)
    .sort((a, b) => b - a);
}



/* ==========================================
   6. SIMPAN JADWAL
========================================== */

async function saveSchedule() {
  const shiftName =
    document.getElementById("shiftName").value;

  const workTime =
    document.getElementById("workTime").value;

  const weekdays = getSelectedWeekdays();
  const reminders = getSelectedReminders();

  if (!workTime) {
    showStatus("Silakan pilih jam mulai kerja.");
    return;
  }

  if (weekdays.length === 0) {
    showStatus("Silakan pilih hari kerja.");
    return;
  }

  if (reminders.length === 0) {
    showStatus("Pilih minimal satu waktu pengingat.");
    return;
  }

  const schedule = {
    shiftName,
    workTime,
    weekdays,
    reminders
  };

  // Simpan jadwal secara lokal
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(schedule)
  );

  // Pastikan izin notifikasi sudah diberikan
  if (Notification.permission !== "granted") {
    showStatus(
      "Jadwal tersimpan di perangkat. Aktifkan notifikasi terlebih dahulu agar jadwal tersimpan ke Firebase."
    );

    checkWorkSchedule();
    return;
  }

  try {
    // Hubungkan ke Firebase jika belum tersedia
    if (!firebaseUid || !fcmToken) {
      const success = await initializePush();

      if (!success) {
        showStatus(
          "Jadwal tersimpan lokal, tetapi gagal disimpan ke Firebase."
        );
        return;
      }
    }

    // Simpan jadwal ke Firestore
    await setDoc(
      doc(db, "schedules", firebaseUid),
      {
        uid: firebaseUid,
        token: fcmToken,
        shiftName: shiftName,
        workTime: workTime,
        timezone:
          Intl.DateTimeFormat().resolvedOptions().timeZone ||
          "Asia/Jakarta",
        weekdays: weekdays,
        reminders: reminders,
        enabled: true
      },
      { merge: true }
    );

    showStatus(
      `Jadwal ${shiftName} pukul ${workTime} berhasil disimpan ke Firebase.`
    );

    checkWorkSchedule();

  } catch (error) {
    console.error("Gagal menyimpan jadwal Firebase:", error);

    showStatus(
      "Jadwal tersimpan lokal, tetapi gagal dikirim ke Firebase: " +
      error.message
    );
  }
}


/* ==========================================
   7. MUAT JADWAL
========================================== */

function loadSchedule() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) return;

    const schedule = JSON.parse(saved);

    document.getElementById("shiftName").value =
      schedule.shiftName || "Morning";

    document.getElementById("workTime").value =
      schedule.workTime || "07:00";

    document.querySelectorAll(
      ".days input[type='checkbox']"
    ).forEach(input => {
      input.checked =
        (schedule.weekdays || []).includes(Number(input.value));
    });

    document.querySelectorAll(
      ".reminder-options input[type='checkbox']"
    ).forEach(input => {
      input.checked =
        (schedule.reminders || []).includes(Number(input.value));
    });

    showStatus("Jadwal berhasil dimuat.");

  } catch (error) {
    console.error(error);
    showStatus("Jadwal gagal dimuat.");
  }
}

/* ==========================================
   FIREBASE LOGIN & PUSH TOKEN
========================================== */

let firebaseUid = null;
let fcmToken = null;

async function initializePush() {
  try {
    const userCredential = await signInAnonymously(auth);
    firebaseUid = userCredential.user.uid;

    const registration = await registerServiceWorker();

    if (!registration) {
      throw new Error("Service Worker belum aktif.");
    }

    fcmToken = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: registration
    });

    if (!fcmToken) {
      throw new Error("Token notifikasi tidak berhasil diperoleh.");
    }

    console.log("Firebase UID berhasil:", firebaseUid);
    console.log("FCM Token berhasil diperoleh.");

    return true;

  } catch (error) {
    console.error("Firebase Push Error:", error);
    showStatus("Gagal menghubungkan notifikasi Firebase: " + error.message);
    return false;
  }
}
/* ==========================================
   8. SERVICE WORKER
========================================== */

async function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) {
    showStatus("Browser tidak mendukung Service Worker.");
    return null;
  }

  try {
    serviceWorkerRegistration =
      await navigator.serviceWorker.register(
        "./firebase-messaging-sw.js"
      );

    await navigator.serviceWorker.ready;

    console.log(
      "Service Worker aktif:",
      serviceWorkerRegistration.scope
    );

    return serviceWorkerRegistration;

  } catch (error) {
    console.error("Registrasi SW gagal:", error);
    return null;
  }
}


/* ==========================================
   9. IZIN NOTIFIKASI
========================================== */

async function enablePush() {
  if (!("Notification" in window)) {
    showStatus("Browser tidak mendukung notifikasi.");
    return;
  }

  try {
    const permission =
      await Notification.requestPermission();

    if (permission !== "granted") {
      showStatus("Izin notifikasi belum diberikan.");
      return;
    }

    const success = await initializePush();

    if (!success) return;

    unlockAudio();

    showStatus(
      "Notifikasi Firebase berhasil diaktifkan."
    );

  } catch (error) {
    console.error(error);
    showStatus("Gagal mengaktifkan notifikasi.");
  }
}

/* ==========================================
   10. TAMPILKAN NOTIFIKASI
========================================== */

async function showAlarmNotification(title, body) {
  if (!("Notification" in window)) {
    showStatus("Browser tidak mendukung notifikasi.");
    return false;
  }

  if (Notification.permission !== "granted") {
    showStatus("Aktifkan izin notifikasi terlebih dahulu.");
    return false;
  }

  try {
    if (!serviceWorkerRegistration) {
      await registerServiceWorker();
    }

    if (serviceWorkerRegistration) {
      await serviceWorkerRegistration.showNotification(
        title,
        {
          body,
          icon: "./icon.svg",
          badge: "./icon.svg",
          tag: "zhm-" + Date.now(),
          renotify: true,
          requireInteraction: true
        }
      );
    } else {
      new Notification(title, {
        body,
        icon: "./icon.svg"
      });
    }

    return true;

  } catch (error) {
    console.error("Notifikasi gagal:", error);
    showStatus("Notifikasi gagal ditampilkan.");
    return false;
  }
}


/* ==========================================
   11. AUDIO
========================================== */

function unlockAudio() {
  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext;

    if (!AudioContextClass) return;

    if (!audioContext) {
      audioContext = new AudioContextClass();
    }

    if (audioContext.state === "suspended") {
      audioContext.resume();
    }

  } catch (error) {
    console.error("Audio:", error);
  }
}


/* ==========================================
   12. SUARA ALARM
========================================== */

function playAlarmSound() {
  try {
    unlockAudio();

    if (!audioContext ||
      audioContext.state !== "running") {
      console.log("Audio belum aktif karena browser.");
      return;
    }

    const startTime = audioContext.currentTime;

    for (let i = 0; i < 8; i++) {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();

      oscillator.type = "sine";
      oscillator.frequency.value = 880;

      const start = startTime + i * 0.7;

      gain.gain.setValueAtTime(0.0001, start);

      gain.gain.exponentialRampToValueAtTime(
        0.25,
        start + 0.05
      );

      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        start + 0.4
      );

      oscillator.connect(gain);
      gain.connect(audioContext.destination);

      oscillator.start(start);
      oscillator.stop(start + 0.45);
    }

  } catch (error) {
    console.error("Suara alarm gagal:", error);
  }
}


/* ==========================================
   13. HENTIKAN AUDIO
========================================== */

function stopSound() {
  if (audioContext) {
    audioContext.close().catch(console.error);
    audioContext = null;
  }

  showStatus("Suara alarm dihentikan.");
}


/* ==========================================
   14. RIWAYAT ALARM
========================================== */

function getFiredKeys() {
  try {
    return JSON.parse(
      localStorage.getItem(FIRED_KEY) || "[]"
    );
  } catch {
    return [];
  }
}

function markAlarmFired(key) {
  const keys = getFiredKeys();

  if (!keys.includes(key)) {
    keys.push(key);
  }

  localStorage.setItem(
    FIRED_KEY,
    JSON.stringify(keys.slice(-300))
  );
}


/* ==========================================
   15. PROSES ALARM
========================================== */

async function fireAlarm(eventKey, shiftName, workTime, offset) {
  markAlarmFired(eventKey);

  const title = offset === 0
    ? "Waktunya Mulai Bekerja!"
    : "Pengingat Jadwal Kerja";

  const body = offset === 0
    ? `Shift ${shiftName} dimulai sekarang. Selamat bekerja di ZHM Premiere Hotel!`
    : `Shift ${shiftName} dimulai ${offset} menit lagi, pukul ${workTime}.`;

  const success = await showAlarmNotification(title, body);

  playAlarmSound();

  showStatus(
    success
      ? (offset === 0
        ? "Alarm: waktunya mulai bekerja!"
        : `Alarm: ${offset} menit lagi mulai kerja.`)
      : "Waktu alarm terdeteksi, tetapi notifikasi tidak berhasil ditampilkan."
  );
}


/* ==========================================
   16. CEK JADWAL
========================================== */

async function checkWorkSchedule() {
  if (checkingAlarm) return;

  checkingAlarm = true;

  try {
    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) return;

    const schedule = JSON.parse(saved);

    if (!schedule.workTime) return;

    const [hours, minutes] =
      schedule.workTime.split(":").map(Number);

    if (
      !Number.isInteger(hours) ||
      !Number.isInteger(minutes)
    ) return;

    const reminders = schedule.reminders || [30, 15, 5, 0];
    const weekdays = schedule.weekdays || [];

    const now = new Date();
    const firedKeys = getFiredKeys();

    // Periksa shift hari ini dan besok.
    for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
      const shiftDate = new Date(now);

      shiftDate.setDate(
        shiftDate.getDate() + dayOffset
      );

      shiftDate.setHours(hours, minutes, 0, 0);

      if (!weekdays.includes(shiftDate.getDay())) {
        continue;
      }

      const dateKey = [
        shiftDate.getFullYear(),
        String(shiftDate.getMonth() + 1).padStart(2, "0"),
        String(shiftDate.getDate()).padStart(2, "0")
      ].join("-");

      for (const offset of reminders) {
        const reminderDate = new Date(
          shiftDate.getTime() - offset * 60000
        );

        const difference =
          now.getTime() - reminderDate.getTime();

        // Alarm hanya dipicu pada waktu target
        // atau maksimal 5 menit terlambat.
        if (
          difference < 0 ||
          difference > LATE_TOLERANCE
        ) {
          continue;
        }

        const eventKey =
          `${dateKey}_${schedule.workTime}_${offset}`;

        if (firedKeys.includes(eventKey)) {
          continue;
        }

        await fireAlarm(
          eventKey,
          schedule.shiftName,
          schedule.workTime,
          offset
        );
      }
    }

  } catch (error) {
    console.error("Pengecekan alarm gagal:", error);

  } finally {
    checkingAlarm = false;
  }
}


/* ==========================================
   17. TES NOTIFIKASI
========================================== */

async function testNotification() {
  unlockAudio();

  const success = await showAlarmNotification(
    "Tes Alarm ZHM Premiere",
    "Notifikasi Buku Saku Digital berhasil ditampilkan."
  );

  if (success) {
    playAlarmSound();
    showStatus("Tes notifikasi berhasil.");
  } else {
    showStatus("Tes notifikasi gagal. Periksa izin browser.");
  }
}




/* ==========================================
   18. NAVIGASI
========================================== */

function showHome() {
  document.querySelectorAll(".content-section")
    .forEach(section => section.classList.remove("active"));

  const hero = document.querySelector(".hero");
  const alarm = document.querySelector(".alarm-card");

  if (hero) hero.style.display = "";
  if (alarm) alarm.style.display = "none";

  document.querySelectorAll(".section")
    .forEach(section => section.style.display = "");
}

function showSection(id) {
  const hero = document.querySelector(".hero");
  const alarm = document.querySelector(".alarm-card");

  if (hero) hero.style.display = "none";

  document.querySelectorAll(".section")
    .forEach(section => section.style.display = "none");

  document.querySelectorAll(".content-section")
    .forEach(section => section.classList.remove("active"));

  if (id === "jadwal") {
    if (alarm) alarm.style.display = "";

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

    return;
  }

  if (alarm) alarm.style.display = "none";

  const section = document.getElementById(id);

  if (section) {
    section.classList.add("active");

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });
  }
}





/* ==========================================
   19. EVENT TOMBOL
========================================== */

document.getElementById("saveSchedule")
  ?.addEventListener("click", saveSchedule);

document.getElementById("enablePush")
  ?.addEventListener("click", enablePush);

document.getElementById("testNotification")
  ?.addEventListener("click", testNotification);

document.getElementById("stopSound")
  ?.addEventListener("click", stopSound);

document.querySelectorAll("[data-target]")
  .forEach(button => {
    button.addEventListener("click", () => {
      showSection(button.dataset.target);
    });
  });

document.querySelectorAll("[data-home]")
  .forEach(button => {
    button.addEventListener("click", showHome);
  });

// Saat aplikasi pertama dibuka, tampilkan Beranda.
showHome();


/* ==========================================
   20. MULAI APLIKASI
========================================== */

updateToday();
loadSchedule();

// Daftarkan SW saat halaman berjalan.
registerServiceWorker();

// Periksa jadwal segera.
checkWorkSchedule();

// Pemeriksaan rutin.
alarmInterval = setInterval(
  checkWorkSchedule,
  CHECK_INTERVAL
);

// Periksa kembali ketika tab aktif.
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    checkWorkSchedule();
  }
});

// Periksa saat browser kembali fokus.
window.addEventListener("focus", checkWorkSchedule);

// Periksa ketika koneksi kembali.
window.addEventListener("online", checkWorkSchedule);

console.log("Buku Saku ZHM siap.");

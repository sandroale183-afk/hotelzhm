
importScripts(
  "https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js"
);

importScripts(
  "https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js"
);

const firebaseConfig = {
  apiKey: "AIzaSyAGpRgQkGPRvhGBCUqHuQlNkfn5d_jItqQ",
  authDomain: "zhm-premiere.firebaseapp.com",
  projectId: "zhm-premiere",
  storageBucket: "zhm-premiere.firebasestorage.app",
  messagingSenderId: "904613435104",
  appId: "1:904613435104:web:0461b41aad0f7a40f26285",
  measurementId: "G-9CDM0F71DT"
};

firebase.initializeApp(firebaseConfig);

const messaging = firebase.messaging();

/* ==========================================
   PUSH DARI FIREBASE
========================================== */

messaging.onBackgroundMessage((payload) => {
  console.log("Push Firebase diterima:", payload);

  const title =
    payload.notification?.title ||
    payload.data?.title ||
    "Pengingat Kerja ZHM";

  const options = {
    body:
      payload.notification?.body ||
      payload.data?.body ||
      "Waktunya bersiap untuk bekerja.",

    icon: "./icon.svg",
    badge: "./icon.svg",

    tag: payload.data?.tag || "zhm-firebase",
    renotify: true,
    requireInteraction: true
  };

  return self.registration.showNotification(
    title,
    options
  );
});


/* ==========================================
   KLIK NOTIFIKASI
========================================== */

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  event.waitUntil(
    clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          return client.focus();
        }
      }

      return clients.openWindow("./");
    })
  );
});

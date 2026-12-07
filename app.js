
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

  // Jika menu yang dipilih adalah Alarm
  if (id === "jadwal") {
    if (alarm) alarm.style.display = "";

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

    return;
  }

  // Jika menu lainnya dipilih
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

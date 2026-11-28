// Bulut eşitleme (Firebase) ayarı: VibePsych ve Okuma Atlası ikisi de bu dosyayı okur.
// Boş (null) bırakılırsa "Google ile giriş" gizlenir ve uygulama yalnızca tarayıcıda saklar.
// Firebase konsolu > Proje ayarları > Uygulamalarım > Web uygulaması > "firebaseConfig" nesnesini buraya yapıştır.
// Bu değerler gizli değildir; erişimi Firestore güvenlik kuralları korur (bkz. FIREBASE-KURULUM.md).
window.VIBE_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAQZqfevUtBWBP2tDAr1nxSD0dDWhLW4Ik",
  authDomain: "vibepsych-e6b52.firebaseapp.com",
  projectId: "vibepsych-e6b52",
  storageBucket: "vibepsych-e6b52.firebasestorage.app",
  messagingSenderId: "153944453163",
  appId: "1:153944453163:web:ec1e6377f6aaecd4fbba6e"
};
// Cloudflare aracısı (isteğe bağlı, bkz. CLOUDFLARE-KURULUM.md): açık erişim PDF'lerini getirir ve Gemini'yi
// sunucudaki gizli anahtarla çağırır. Yalnızca aracıdaki izin listesinde olan Google hesapları kullanabilir.
window.VIBE_WORKER_URL = null; // ör. "https://vibepsych.<hesap>.workers.dev"
/* Örnek:
window.VIBE_FIREBASE_CONFIG = {
  apiKey: "AIza...",
  authDomain: "vibepsych-xxxx.firebaseapp.com",
  projectId: "vibepsych-xxxx",
  storageBucket: "vibepsych-xxxx.appspot.com",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef"
};
*/

# Cloudflare aracısı kurulumu (ücretsiz, kart gerekmez)

Aracı iki iş yapar ve yalnızca senin izin verdiğin Google hesaplarına açıktır:

- **Açık erişim PDF'leri:** "Atlas'a Al" dediğinde ya da Obsidian klasörü eşitlenirken PDF yayıncıdan getirilir; tarayıcının engeli aşılır. Yalnızca OpenAlex'in o makale için "açık erişim" dediği adresler indirilir.
- **Gemini:** yapay zekâ araması ve özetler, sunucuda gizli duran senin anahtarınla çalışır; anahtar tarayıcıya hiç gelmez. İzinli hesapların anahtar girmesi gerekmez.

## 1. Hesap ve aracı

1. https://dash.cloudflare.com adresinde ücretsiz hesap aç (e-posta + şifre; kart istemez).
2. Sol menü **Compute (Workers) > Workers & Pages > Create > Create Worker**.
3. Ad: `vibepsych`. **Deploy**'a bas (örnek kodla yayına alınır).
4. **Edit code**'a bas, soldaki `worker.js` içeriğinin tamamını sil, bu repodaki [`cloudflare-worker/worker.js`](./cloudflare-worker/worker.js) dosyasının tamamını yapıştır, **Deploy**.
5. Sayfanın üstündeki adresi not al: `https://vibepsych.<hesap-adın>.workers.dev`

## 2. Ayarlar (Settings > Variables and Secrets)

**Add** ile şunları ekle:

| Ad | Tür | Değer |
|---|---|---|
| `GEMINI_KEY` | **Secret** | AI Studio'dan aldığın Gemini anahtarı |
| `FIREBASE_PROJECT_ID` | Text | `vibepsych-e6b52` |
| `ALLOWED_EMAILS` | Text | `emrecelik2614@gmail.com` (başkalarını virgülle ekle) |
| `ALLOWED_ORIGINS` | Text | `https://psikologemrecelik.github.io,http://localhost:5173` |
| `DAILY_LIMIT` | Text | `200` (kişi başına günlük yapay zekâ isteği; isteğe bağlı) |

Günlük sınırın çalışması için (isteğe bağlı): **Storage & Databases > KV > Create** ile `vibepsych-limits` adlı bir KV oluştur, sonra aracının **Settings > Bindings > Add > KV namespace** ile değişken adı `LIMITS` olarak bağla.

Her değişiklikten sonra **Deploy**.

## 3. Siteye bağla

[`firebase-config.js`](./firebase-config.js) içinde:

```js
window.VIBE_WORKER_URL = "https://vibepsych.<hesap-adın>.workers.dev";
```

(İstersen adresi bana gönder, ben yazıp yayına alırım.)

## Denetim

- Sitede Google ile giriş yap. Hesap menüsü > **Yapay zekâ ayarı**'nda "Aracı üzerinden açık" yazmalı.
- Bir açık erişim makaleyi "Atlas'a Al" de; PDF kendiliğinden Atlas'a inmeli.
- İzin listesine kişi eklemek ya da çıkarmak: `ALLOWED_EMAILS` değerini değiştirip **Deploy**.

## Ücretsiz plan

Günde 100.000 istek. Tek kişilik ya da küçük grup kullanımı bunun çok altında kalır. Gemini kullanımı senin anahtarından düşer; `DAILY_LIMIT` kişi başına sınır koyar.

## Bilinen sınır

Bazı yayıncılar (ör. Elsevier, Wiley) açık erişim PDF'lerini bile sunuculardan gelen isteklere kapatır. Bu durumda Atlas eskisi gibi PDF'i yeni sekmede açar; indirip sürüklemen gerekir.

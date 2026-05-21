# Erdal Güda — Proje Mimari ve Mevcut Durum Dokümantasyonu

> **Hedef Okur:** Bu projeyi devralacak veya geliştirmeye katkı sağlayacak bir Yapay Zekâ (AI) asistanı.
> **Amaç:** Saniyeler içinde projenin ruhunu, estetik kaygısını ve teknik altyapısını tam olarak kavratmak.
> **Kapsam:** Üç bileşen — `backend/` (Java/Spring), `frontend/` (React/TS), `fabric-engine/` (Python/FastAPI).

---

## 1. Sistem Mimarisine Genel Bakış

### 1.1. Projenin Amacı ve İş Mantığı

**Erdal Güda Tailor Admin** — İstanbul merkezli butik bir erkek terzi atölyesi için tasarlanmış, **uçtan uca özel üretim (bespoke) yönetim platformu**dur. Sistem aşağıdaki iş akışını dijitalleştirir:

1. **Müşteri Kayıt** — Kişisel bilgiler, fiziksel ölçüler (chest, waist, inseam vb.), iletişim.
2. **Ölçü Setleri (Measurement Sets)** — Yeniden kullanılabilir ölçü şablonları + müşteri başına saklanan ölçü kayıtları.
3. **Sipariş (Order) Oluşturma** — Ürün tipine (`JACKET`, `SHIRT`, `VEST`, `PANT`, `TUXEDO`) göre stil, yaka, cep, kumaş seçimleri.
4. **Görsel Konfigüratörler** — Müşteriye gösterilebilecek, gerçek zamanlı katmanlı PNG render (Python tarafında üretilen layer'ları kompoze eder).
5. **Üretim İş Akışı (Production Workflow)** — Kanban tahtası: her sipariş bir `ProductionJob`'a dönüşür ve `ProductionStage`'ler arasında ilerler (örn. kalıp → kesim → dikim → prova → teslim).
6. **Dashboard & Raporlama** — Yönetici için KPI'lar, çalışan iş yükü, geciken işler, aylık trendler.
7. **Express Registration** — Hızlı kayıt modu (sadece `erdal.guda` ve `ufuk.bas` kullanıcıları için): müşteri + sipariş + ölçü + üretim işi tek formda.

İş mantığının ayırt edici noktası, sıradan bir CRM'in ötesinde **görsel kumaş üretimi** içermesidir: müşteriden veya kataloğdan alınan bir kumaş fotoğrafı, Python motoru tarafından her ceket/gömlek/yelek/pantolon katmanına dokunmuş gibi giydirilir.

### 1.2. Üç Katmanlı Mimari

```
┌─────────────────────────┐      ┌──────────────────────────┐      ┌────────────────────────────┐
│   FRONTEND              │      │   BACKEND                │      │   FABRIC-ENGINE            │
│   React 19 + TS + Vite  │◄────►│   Spring Boot 3.5 (Java) │◄────►│   FastAPI + Pillow + NumPy │
│   :5173                 │ JWT  │   :8080                  │ HTTP │   :8000                    │
│                         │      │   PostgreSQL             │      │   PNG layer assets         │
└──────────┬──────────────┘      └──────────────────────────┘      └────────────┬───────────────┘
           │                                                                     │
           │  Vite proxy:                                                        │
           │  /api/fabrics/generate ─┐                                           │
           │  /api/shirts            ├──── http://localhost:8000 ────────────────┘
           │  /api/vests             │     (FastAPI; bypasses Spring)
           │  /api/pants  ───────────┘
           │
           │  Diğer tüm /api/* → http://localhost:8080 (Spring Boot, doğrudan axios çağrıları)
```

**Veri Akışı — Yeni Kumaş Yükleme:**
1. Kullanıcı frontend'de `FabricManagementPage`'de bir PNG/JPG ve metadata gönderir.
2. Vite proxy bunu `fabric-engine:8000/api/fabrics/generate`'e yönlendirir.
3. FastAPI; `fabric_generator.py` ile her giysi katmanı (yaka, manşet, gövde…) için kumaş giydirilmiş PNG üretir.
4. `tools/build-manifest.mjs` Node script'i `styles.json` manifestini günceller.
5. FastAPI, Spring Boot'a `POST /api/fabrics` ile fabrik kaydını bildirir (sistem içi notification).
6. Spring Boot, PostgreSQL'e `Fabric` entity'sini yazar.
7. Frontend listeler.

**Veri Akışı — Sipariş Oluşturma:**
- Frontend axios client (`src/api/client.ts`) → `http://localhost:8080/api/*` (JWT Authorization header ile) → Spring Boot Controller → Service → Repository → PostgreSQL.

---

## 2. Frontend Analizi (`/frontend`)

### 2.1. Teknoloji Yığını

| Katman | Teknoloji |
|---|---|
| Framework | **React 19.1.1** (TypeScript 5.9.3, strict mode) |
| Build / Dev Server | **Vite 7.1.12** + `@vitejs/plugin-react` |
| Routing | **react-router-dom 7.9.4** |
| HTTP Client | **axios** (interceptor ile JWT enjeksiyonu) |
| Stil | **Saf CSS + CSS custom properties** (Tailwind veya CSS-in-JS YOK) |
| State Management | **React Context API** (yalnızca `AuthContext`; Redux/Zustand/Query yok) |
| Form / Validation | Yerel `useState` + manuel validasyon (form kütüphanesi yok) |

**Önemli not:** Kullanıcının "Tailwind vb." varsayımının aksine **Tailwind kullanılmıyor**. Tüm stil `src/styles/theme.css` (≈3900 satır) içinde CSS custom property + semantik class isimleri ile yazılmıştır. Yeni geliştirme yaparken bu konvansiyona uyulmalıdır.

```json
// package.json — production bağımlılıkları minimaldir:
"dependencies": {
  "react": "^19.1.1",
  "react-dom": "^19.1.1",
  "react-router-dom": "^7.9.4"
}
```

### 2.2. UI/UX Standartları — Lüks Koyu/Krem Estetik

Tasarım dili **"silk-white luxury"** olarak adlandırılabilir: koyu glassmorphism yerine, **fildişi/krem zemin + lacivert + şampanya altın aksanı** kullanılmıştır. Bu, klasik İtalyan terzi atölyelerinin sıcak ışıklı estetiğini çağrıştırır.

#### Tasarım Token'ları (`src/styles/theme.css:1-33`)

```css
:root {
  --color-ivory:        #f7f2e9;   /* ana zemin (off-white) */
  --color-cream:        #fbf8f1;   /* nötr açık */
  --color-stone:        #e8dfd2;   /* gri ton */
  --color-stone-soft:   #f1eadf;
  --color-charcoal:     #171717;   /* ana metin (siyaha yakın) */
  --color-charcoal-soft:#2a2926;
  --color-brand-blue:   #152753;   /* derin lacivert (logo/CTA) */
  --color-muted:        #716a60;   /* taupe (yardımcı metin) */
  --color-muted-light:  #9a9184;
  --color-gold:         #c6a15b;   /* şampanya altın */
  --color-gold-dark:    #9b7533;
  --color-border:       rgba(35,31,26,0.12);
  --color-danger:       #9f3f35;

  --shadow-soft:    0 24px 70px rgba(34,27,18,0.11);
  --shadow-subtle:  0 12px 34px rgba(34,27,18,0.08);

  --radius-sm: 8px;
  --radius-md: 14px;
  --radius-lg: 22px;

  --surface-card: rgba(251,248,241,0.92);  /* glassmorphic kart */

  font-family: Inter, ui-sans-serif, system-ui, -apple-system, …;
}
```

**Sayfa zemini (body)** — ışık halesi + dikey degrade:
```css
background:
  radial-gradient(circle at 12% 0%, rgba(198,161,91,0.15), transparent 28rem),
  linear-gradient(180deg, #fbf8f1 0%, #f7f2e9 54%, #efe6d8 100%);
```

#### Buton Sistemi

| Class | Görünüm | Kullanım |
|---|---|---|
| `.button-gold` | Altın gradient (`#d5b873 → #c6a15b`), lüks gölge | Birincil CTA (Express Registration, "Randevu Al") |
| `.button-dark` / `.primary-button` | Lacivert `#152753`, krem metin | Form submit, "Kaydet" |
| `.secondary-button` / `.ghost-button` | Yarı şeffaf beyaz, ince border | İkincil aksiyonlar |
| `.danger-button` | `#9f3f35` üzerine şeffaf | Silme onayı |

Hover: `transform: translateY(-1px)` — hafif kaldırma efekti.

#### Glassmorphism

Glassmorphism, **public navbar** ve **admin surface kartlarında** sınırlı/kontrollü kullanılır:
```css
background: linear-gradient(135deg, rgba(251,248,241,0.96), rgba(247,242,233,0.88));
backdrop-filter: blur(28px);
border: 1px solid rgba(35,31,26,0.08);
```
Üst kenarda **ince altın aksan çizgisi** (sticky navbar): markanın imza dokunuşu.

#### Tipografi

- **Gövde:** `Inter` (system fallback chain)
- **Hero/serif başlıklar:** `Georgia, Times New Roman` (public sayfalarda)
- **Eyebrow/kicker:** uppercase, `letter-spacing: 0.16em`, lacivert + 800 weight

### 2.3. Klasör Yapısı

```
frontend/src/
├── api/                      # axios tabanlı backend istemcileri
│   ├── client.ts             # BASE_URL=http://localhost:8080/api, JWT interceptor
│   ├── authApi.ts            # login, getCurrentUser, changePassword
│   ├── customerApi.ts        # müşteri CRUD
│   ├── orderApi.ts           # sipariş CRUD
│   ├── productionApi.ts      # iş akışı: jobs, stages, move, history
│   ├── dashboardApi.ts       # admin metrikler
│   ├── fabricApi.ts          # kumaş listele/sil
│   ├── measurementApi.ts     # ölçü değerleri
│   ├── userApi.ts            # kullanıcı yönetimi (ADMIN)
│   └── expressRegistrationApi.ts
├── components/
│   ├── Sidebar.tsx           # sol menü, kullanıcı bloğu, çıkış
│   ├── Topbar.tsx            # üst bar (oturum bilgisi)
│   ├── PublicNavbar.tsx      # halka açık sticky lüks header
│   ├── PublicFooter.tsx
│   ├── CustomerForm.tsx
│   ├── ProductionJobForm.tsx
│   ├── JacketConfigurator.tsx   # katmanlı PNG render — ceket
│   ├── ShirtConfigurator.tsx
│   ├── VestConfigurator.tsx
│   ├── PantConfigurator.tsx
│   └── TuxedoConfigurator.tsx
├── context/
│   └── AuthContext.tsx       # tek global context: user, token, login, logout, hasRole
├── data/                     # statik veri (gallery, ölçü tanımları, ürün listesi)
├── layouts/
│   ├── AdminLayout.tsx       # Sidebar + Topbar + <Outlet/>
│   └── PublicLayout.tsx      # PublicNavbar + <Outlet/> + Footer
├── pages/
│   ├── DashboardPage.tsx     # admin KPI ekranı (TAM)
│   ├── WorkflowPage.tsx      # Kanban — stage'lere göre job kartları (TAM)
│   ├── CustomersPage.tsx     # müşteri listesi + form (TAM)
│   ├── OrdersPage.tsx        # sipariş listesi + form (TAM)
│   ├── MeasurementsPage.tsx  # ölçü girişi (TAM)
│   ├── FabricManagementPage.tsx # kumaş yükleme → engine (TAM)
│   ├── ExpressRegistrationPage.tsx # 4 adımlı sihirbaz (TAM)
│   ├── FabricsPage.tsx       # ⚠ PagePlaceholder (stub)
│   ├── AppointmentsPage.tsx  # ⚠ PagePlaceholder (stub)
│   ├── PaymentsPage.tsx      # ⚠ PagePlaceholder (stub)
│   ├── PatternsPage.tsx      # ⚠ PagePlaceholder (stub)
│   ├── SettingsPage.tsx      # ⚠ PagePlaceholder (stub)
│   ├── PagePlaceholder.tsx   # generic stub component
│   ├── admin/
│   │   ├── LoginPage.tsx
│   │   ├── ChangePasswordPage.tsx
│   │   └── UsersPage.tsx     # kullanıcı yönetimi (ADMIN)
│   └── public/               # halka açık vitrin
│       ├── HomePage.tsx
│       ├── ServicesPage.tsx
│       ├── AtelierPage.tsx
│       ├── GalleryPage.tsx
│       └── AppointmentPage.tsx
├── routes/
│   ├── router.tsx            # BrowserRouter konfigürasyonu
│   └── ProtectedRoute.tsx    # auth + role + username whitelist guard
├── styles/
│   └── theme.css             # ~3900 satır — tüm tasarım sistemi
├── types/                    # paylaşılan TS tipleri (auth, customer, order, production, dashboard, jacket, shirt, vest, pant, tuxedo …)
└── main.tsx
```

### 2.4. Routing Haritası (`routes/router.tsx`)

```
/                          → PublicLayout
  /                        → HomePage
  /services                → ServicesPage
  /atelier                 → AtelierPage
  /gallery                 → GalleryPage
  /appointment             → AppointmentPage

/admin/login               → LoginPage (public)

/admin/*                   → ProtectedRoute → AdminLayout
  /admin/dashboard         → DashboardPage
  /admin/workflow          → WorkflowPage (Kanban)
  /admin/change-password   → ChangePasswordPage
  /admin/express-registration → ExpressRegistrationPage  [allowedUsernames: erdal.guda, ufuk.bas]
  /admin/customers         → CustomersPage               [roles: ADMIN, SALES]
  /admin/measurements      → MeasurementsPage
  /admin/orders            → OrdersPage
  /admin/appointments      → AppointmentsPage  (stub)
  /admin/fabrics           → FabricsPage      (stub)     [roles: ADMIN]
  /admin/fabric-management → FabricManagementPage
  /admin/payments          → PaymentsPage     (stub)
  /admin/patterns          → PatternsPage     (stub)
  /admin/settings          → SettingsPage     (stub)
  /admin/users             → UsersPage                   [roles: ADMIN]

# Legacy redirect'ler: /dashboard, /workflow, /customers, /orders, /fabrics → /admin/*
```

### 2.5. State Management

- **Tek global state:** `AuthContext` (`src/context/AuthContext.tsx`) — `user`, `token`, `isAuthenticated`, `login()`, `logout()`, `hasRole()`.
- **Token persistence:** `localStorage` key `AUTH_TOKEN_STORAGE_KEY`.
- **Sayfa içi durum:** `useState` + `useEffect`. Server state caching yok (her sayfa kendi `useEffect` ile fetch eder).
- **Vite proxy** kumaş engine'ine geçişi şeffaflaştırır; frontend açısından her şey tek API gibi görünür.

### 2.6. Konfigüratör Bileşenleri

`JacketConfigurator.tsx` ve kardeşleri kritik UX bileşenleridir:
- `styles.json` / `shirt_config.json` / `vest_config.json` / `pant_config.json` manifestlerini fetch eder.
- Seçimlere göre **layer PNG'lerini z-index sırasına göre üst üste render** eder.
- Fabric değiştiğinde, ilgili katmanın URL'i `…__fabric_<fabricId>.png` ile değişir.
- **Fallback fabric: `2191`** (sistem default'u). Bir fabric için katman yoksa, 2191 versiyonu yüklenir.
- Seçenekler: `LAPEL_STYLES` (notch/peak/shawl), `LAPEL_WIDTHS` (slim/standard/wide), `POCKET_STYLES` (with_flap/double_welted/patched + 3 varyant).

---

## 3. Backend Analizi (`/backend`)

### 3.1. Teknoloji Yığını

| Bileşen | Sürüm |
|---|---|
| Java | **21** |
| Spring Boot | **3.5.11** |
| Web | spring-boot-starter-web |
| ORM | spring-boot-starter-data-jpa (Hibernate) |
| Güvenlik | spring-boot-starter-security |
| Validation | spring-boot-starter-validation |
| Veritabanı | **PostgreSQL** (runtime scope) |
| JWT | **jjwt 0.12.6** (api + impl + jackson) |
| Boilerplate | Lombok (opsiyonel, annotation processor) |

Maven coordinates: `com.erdalguda:tailor:0.0.1-SNAPSHOT`
Build hedef artefakt: `target/tailor-0.0.1-SNAPSHOT.jar`

### 3.2. `application.properties` — Mevcut Yapılandırma

```properties
spring.application.name=erdal-guda-tailor-admin

spring.datasource.url=jdbc:postgresql://localhost:5432/erdal_guda_tailor
spring.datasource.username=postgres
spring.datasource.password=change_me              # ⚠ PRODÜKSİYONA ÇIKMADAN ÖNCE
spring.datasource.driver-class-name=org.postgresql.Driver

spring.jpa.hibernate.ddl-auto=update              # Hibernate şemayı otomatik günceller
spring.jpa.show-sql=true
spring.jpa.properties.hibernate.format_sql=true
spring.jpa.open-in-view=false

server.port=8080

app.jwt.secret=erdal-guda-local-development-jwt-secret-key-change-before-production-2026  # ⚠
app.jwt.expiration-ms=86400000                    # 24 saat
```

**Güvenlik uyarısı:** Hem DB şifresi hem JWT secret düz metindir; production öncesi environment variable'a taşınmalı.

### 3.3. Paket Yapısı

```
com.erdalguda.tailor
├── ErdalGudaTailorApplication.java     # @SpringBootApplication
├── config/
│   ├── SecurityConfig.java             # Spring Security yapılandırması
│   └── DataInitializer.java            # uygulama açılışında seed data
├── controller/                         # 13 REST controller
├── service/                            # 11 servis sınıfı
├── repository/                         # 11 JPA repository
├── entity/                             # JPA entity'leri + enum'lar
├── dto/                                # request/response DTO'ları
│   ├── auth/
│   ├── dashboard/
│   ├── express/
│   └── measurement/
├── security/
│   ├── JwtService.java                 # token üret / doğrula
│   ├── JwtAuthenticationFilter.java    # her istekte Bearer token kontrolü
│   ├── CustomUserDetails.java
│   └── CustomUserDetailsService.java
└── exception/
    ├── GlobalExceptionHandler.java     # @RestControllerAdvice
    └── ResourceNotFoundException.java
```

### 3.4. Veri Modeli (Entity'ler ve Enum'lar)

#### Enum'lar
| Enum | Değerler |
|---|---|
| `UserRole` | `ADMIN`, `SALES`, `PRODUCTION` |
| `Gender` | `MALE`, `FEMALE` |
| `GarmentType` / `ProductType` | `JACKET`, `SHIRT`, `VEST`, `PANT`, `TUXEDO` |
| `OrderStatus` | `ACTIVE`, `DRAFT`, `READY`, `DELIVERED`, `CANCELLED` |
| `OrderPaymentStatus` | `UNPAID`, `PAID` |
| `CurrencyType` | `TRY`, `USD`, `EUR` |
| `ProductionJobStatus` | `ACTIVE`, `REVISION`, `COMPLETED`, `CANCELLED` |
| `ProductionPriority` | `LOW`, `NORMAL`, `URGENT` |
| `ProductionActionType` | (job geçmişi izleme) |

#### Anahtar Entity'ler

**`User`** — sistem kullanıcıları (terzi, satış, yönetici)
```
id, username (unique), passwordHash (BCrypt), fullName, email (unique),
role: UserRole, employee: FK→Employee, active: boolean,
createdAt, updatedAt
```

**`Customer`** — müşteri profili + fiziksel veriler
```
id, firstName, lastName, phone, email, gender, birthDate, occupation,
heightCm, weightKg, address, notes,
measurements: List<Measurement> (cascade),
orders: List<Order>,
createdAt, updatedAt
```

**`Order`** — sipariş (giysi tipine göre stil alanları)
```
id, orderNumber (unique), customer (FK), productType, status,
orderDate, expectedDeliveryDate,
totalAmount, currency, paymentStatus, depositAmount, remainingAmount (auto),
notes,
# Giysi tipine göre stil & kumaş alanları (sparse — sadece ilgili tip dolu):
jacket{StyleKey, LapelStyle, LapelWidth, PocketStyle, FabricKey, FabricLabel}
shirt{CollarStyle, CollarButtons, CuffStyle, FabricKey, FabricLabel}
tuxedo{Style, LapelStyle, LapelWidth, PocketStyle, FabricKey, FabricLabel}
vest{LapelStyle, PocketStyle, FabricKey, FabricLabel}
pant{FasteningStyle, PleatStyle, FabricKey, FabricLabel}
```

**`ProductionJob`** — Kanban üzerindeki iş kartı
```
id, jobNumber (unique), customer (FK), relatedOrder (FK, optional),
productType, currentStage: FK→ProductionStage, assignedEmployee (FK, optional),
priority, status, expectedDeliveryDate, notes,
createdAt, updatedAt, completedAt
```

**`ProductionStage`** — Kanban kolonu
```
id, stageName, stageOrder (sıra), responsibleEmployee (FK), active
```

**`Fabric`** — kumaş kataloğu (engine tarafından da yazılır)
```
id, fabricId (unique), key (unique), name, label, subtitle,
isDefault, type: GarmentType, tag, inStock, createdAt, createdBy
```

**`Measurement`, `MeasurementSet`, `MeasurementValue`** — ölçü sistemi
- `MeasurementSet` müşteri başına saklanan ölçü grupları (örn. "Yaz 2026 Takım")
- `MeasurementValue` standart tanımlardan (chest, waist, inseam vb.) gelen değerler

### 3.5. REST API Haritası

> Tüm path'ler `/api` prefix'i ile başlar. Auth gereksinimleri Spring Security ve `@PreAuthorize` ile uygulanır.

#### Kimlik Doğrulama — `AuthController` (`/api/auth`)
| Method | Path | Auth | Açıklama |
|---|---|---|---|
| POST | `/login` | public | Username+password → JWT + AuthUserResponse |
| GET | `/me` | JWT | Mevcut kullanıcı bilgisi |
| PUT | `/change-password` | JWT | Eski şifre doğrulamasıyla şifre değiştir |

#### Müşteri — `CustomerController` (`/api/customers`) — `ADMIN ∪ SALES`
| Method | Path |
|---|---|
| GET | `/` |
| GET | `/{id}` |
| POST | `/` |
| PUT | `/{id}` |
| DELETE | `/{id}` |

#### Sipariş — `OrderController` (`/api/orders`) — `ADMIN ∪ SALES`
Standart CRUD (`/`, `/{id}`) + giysi-tipine-özel alanların persist edilmesi.

#### Kumaş — `FabricController` (`/api/fabrics`)
| Method | Path | Auth | Not |
|---|---|---|---|
| GET | `/?type={GarmentType}` | JWT | Tipe göre filtre |
| GET | `/{fabricId}` | JWT | |
| POST | `/` | **public** | fabric-engine bu endpoint'i çağırır |
| PUT | `/{fabricId}` | `ADMIN` | |
| DELETE | `/{fabricId}` | `ADMIN` | |

#### Üretim — `ProductionJobController` (`/api/production-jobs`, `/api/customers/{id}/production-jobs`)
| Method | Path | Auth |
|---|---|---|
| GET | `/production-jobs` | JWT |
| GET | `/production-jobs/{id}` | JWT |
| GET | `/production-jobs/stage/{stageId}` | JWT |
| GET | `/customers/{customerId}/production-jobs` | JWT |
| POST | `/production-jobs` | `ADMIN ∪ SALES` |
| PUT | `/production-jobs/{id}/move` | JWT |
| PUT | `/production-jobs/{id}/complete` | JWT |
| PUT | `/production-jobs/{id}/cancel` | `ADMIN` |
| GET | `/production-jobs/{id}/history` | JWT |

#### Dashboard — `DashboardController` (`/api/dashboard`)
- `GET /admin` — `ADMIN` — `AdminDashboardResponse`:
  - Ana metrikler: `totalJobs`, `activeJobs`, `completedJobs`, `overdueJobs`
  - Stage workload, employee workload, product distribution
  - Priority distribution, monthly trend
  - Recent jobs + recent customers

#### Express — `ExpressRegistrationController` (`/api/express-registration`)
- `POST /` — JWT — Tek atomik istekte: müşteri + ölçü + sipariş + production job yaratır.

#### Ölçü — `MeasurementController` + `MeasurementSetController`
- `/api/customers/{cid}/measurements` — CRUD
- `/api/measurements/{id}` — get/put/delete
- `/api/measurement-definitions` — standart tanımlar (chest, waist, …)
- `/api/measurement-sets` — set CRUD + `/customers/{cid}/measurement-sets`

#### Diğer
- `EmployeeController` `/api/employees` — GET `/` (aktif çalışan listesi)
- `UserController` `/api/users` — `ADMIN`: GET, PUT `/{id}/reset-password`
- `HealthController` `/api/health` — public ping

### 3.6. Yetkilendirme & Güvenlik

**`SecurityConfig.java` özet:**
- **CSRF disabled** — stateless REST API
- **HTTP Basic disabled**, **Form login disabled**
- **CORS:** `http://localhost:5173`, `http://127.0.0.1:5173`
- **Session:** `STATELESS`
- **Filter chain:** `JwtAuthenticationFilter` → `UsernamePasswordAuthenticationFilter`
- **Password encoding:** BCrypt

**Endpoint matrisi:**
```
Public:    /api/auth/login, /api/health, POST /api/fabrics, /error
Admin:     /api/users/**
Authenticated: tüm /api/**
```

**JWT Flow:**
1. `POST /api/auth/login` → `JwtService.generateToken(user)` (24 saat geçerli)
2. Frontend axios interceptor (`api/client.ts`) her isteğe `Authorization: Bearer <token>` ekler
3. `JwtAuthenticationFilter` token'ı doğrular, `SecurityContextHolder`'a oturum koyar
4. `@PreAuthorize("hasAnyRole('ADMIN','SALES')")` granüler kontrol

**Veri başlangıcı:** `DataInitializer` (uygulama açılışında varsayılan kullanıcılar, ölçü tanımları, üretim aşamaları gibi seed verileri yükler).

---

## 4. Python Servisleri Analizi (`/fabric-engine`)

### 4.1. Görevi

**Tek görevi var:** Müşteri/kataloğdan gelen bir kumaş fotoğrafını alıp, her giysi katmanı (yaka, manşet, ön/arka, omuz, cep…) için **dokulu, render edilebilir PNG'ler** üretmek. Bu, atölyeye gelmeden müşteriye görsel ön izleme sunmanın yoludur.

### 4.2. Teknoloji

```
fastapi          >=0.111.0     # HTTP framework
uvicorn[standard]>=0.29.0      # ASGI server
pillow           >=10.3.0      # görüntü işleme
numpy            >=1.26.0      # dizi operasyonları (kanvas tile etme, ışıklandırma)
python-multipart >=0.0.9       # multipart/form-data
```

**Çalıştırma:** `uvicorn main:app --reload --port 8000`

**Dış bağımlılık:** `tools/build-manifest.mjs` — Node.js script'i (manifest yeniden oluşturma için child process olarak çağrılır).

### 4.3. Dosya Görevleri

| Dosya | Görev |
|---|---|
| `main.py` | FastAPI uygulaması — HTTP endpoint'leri |
| `fabric_generator.py` | **Çekirdek görüntü işleme** — fabric → seamless texture → her katmana giydirme |
| `tuxedo_manifest_builder.py` | Tuxedo style manifest üreteci |
| `pant_blender.py` | Standalone (CLI) — pantolon katmanlarına kumaş giydirir |
| `vest_blender.py` | Standalone (CLI) — yelek katmanlarına kumaş giydirir |
| `generate_defaults.py` | İlk kurulumda varsayılan kumaşları (`2191` vb.) üretir |
| `tools/build-manifest.mjs` | Node script — `styles.json` manifestini yeniden oluşturur |
| `public/assets/...` | Üretilen PNG katmanları, swatch'lar, JSON manifestler |

### 4.4. API Endpoint'leri (`main.py`)

```
GET    /api/health                       → {"ok": true}
GET    /api/shirts/config                → shirt_config.json
GET    /api/vests/config                 → vest_config.json
GET    /api/pants/config                 → pant_config.json
POST   /api/fabrics/generate             → multipart: yeni kumaş yükle, katmanları üret
DELETE /api/fabrics/{fabric_id}          → kumaş + tüm üretilmiş PNG'leri sil
```

**`POST /api/fabrics/generate` form alanları:**
- `name` (str, zorunlu) — kumaş adı (kullanıcı girer)
- `file` (UploadFile, zorunlu) — image/* MIME tipinde
- `texture_detail_strength` (float, 0-1, opsiyonel)
- `shading_strength` (float, opsiyonel)
- `render_tile_size` (int 60-600, opsiyonel)
- `tag` (str, opsiyonel) — örn. "Yün", "Pamuk"
- `garment_type` (str, default `JACKET`)

**Pipeline (özet):**
1. Slug + auto-incrementing suffix ile `fabric_id` üret (`custom_<slug>`).
2. `JACKET` için `styles.json`'dan template katmanları topla (default `2191` varyantlarını).
3. `fabric_generator.generate_layers()` çağırarak her katman için PNG üret.
4. Diğer tipler için `generate_tuxedo_layers / vest / pant / shirt`.
5. Node child process: `node tools/build-manifest.mjs` ile `styles.json` rebuild.
6. `fabrics.json`'a kayıt ekle.
7. **Spring Boot'a notify:** `POST http://localhost:8080/api/fabrics` (system call).
8. Yanıt: `{"ok": true, "fabric": {...}, "generatedLayers": int, "tuxedoLayers": int}`

### 4.5. `fabric_generator.py` — Algoritmanın Kalbi

**Yaklaşım:** Bir kumaş fotoğrafı = `base_colour + texture_detail`. Bunu her katman şablonuna doğru ışıklandırmayla giydirmek.

**Ana fonksiyonlar:**
- `preprocess_fabric(fabric_np, tile_size)` — center-crop, broad lighting gradient'i çıkar, seamless yap (cross-blend)
- `make_seamless_crossblend(img_np, overlap)` — kenarları çapraz karıştırarak tile edilebilir hale getir
- `build_material(tile_np)` → `(base_colour, texture_detail)` (base ortalama RGB, detail normalize sapma)
- `apply_fabric_to_layer(layer_rgba, material, ...)` — material'ı tile et, luminance'a göre gölgele, detay'ı geri kat, orijinal alpha kanalı ile kompoze et
- `make_swatch(fabric_pil, output_path, size=96)` — 96×96 önizleme thumbnail
- `generate_layers(template_layers, fabric_pil, fabric_id, assets_root, …)` — bir style için tüm katmanları üret
- `generate_shirt_layers / vest / pant / tuxedo_layers` — varyantlar

**Ayar parametreleri:**
```python
TILE_SIZE                  = 512   # texture çözünürlüğü
RENDER_TILE_SIZE           = 200   # giysiye render edilen px
TEXTURE_DETAIL_STRENGTH    = 0.35  # 0=düz renk, 1=ham dokuma
SHADING_STRENGTH           = 1.0   # luminance kontrastı
SEAMLESS_OVERLAP           = 0.15  # cross-blend overlap
DETAIL_BLEND               = 0.15  # şablonun orijinal RGB'sinin geri karışım oranı
```

### 4.6. Asset Yapısı (`public/assets/`)

```
public/assets/
├── blazer/
│   ├── fabrics.json              # mevcut kumaşların listesi (key, label, swatch)
│   ├── styles.json               # üretilmiş manifest: style → layer → file path
│   ├── generated-swatches/       # 96×96 thumbnail (fabric_id başına)
│   ├── generated-fabrics/        # kullanıcı yüklediği orijinal source.png
│   └── <style-folders>/          # örn. notch_jacket_white/
│       └── *__fabric_<id>.png    # giydirilmiş katmanlar
├── shirts/
│   ├── shirt_config.json
│   ├── generated-swatches/, generated/
│   └── <collar-folders>/, <cuff-folders>/
├── vests/, pants/, tuxedo/       # benzer yapı
```

### 4.7. Backend ile Entegrasyon

```python
# fabric-engine içinden Spring Boot'a outbound call:
def _notify_spring_boot(fabric_id, fabric_key, name, tag="", garment_type="JACKET"):
    payload = {
        "fabricId": fabric_id, "key": fabric_key, "name": name,
        "label": "Custom uploaded fabric", "defaultFabric": False,
        "createdBy": "system", "type": garment_type,
        "tag": tag or None, "inStock": True,
    }
    # POST http://localhost:8080/api/fabrics
```

> **Bu yüzden** Spring Boot tarafında `POST /api/fabrics` endpoint'i `permitAll()` olarak işaretlidir. Production'a çıkıldığında bu kanal **mutual TLS** veya **internal API key** ile korunmalıdır.

---

## 5. Tamamlanmış ve Eksik Kısımlar

### 5.1. Stabil Çalıştığı Görülen Modüller

| Alan | Durum |
|---|---|
| **Kimlik Doğrulama & JWT** | ✅ Tam — login, /me, change-password, role hierarchy |
| **Müşteri yönetimi** | ✅ Tam — CRUD + form + tip-güvenli arayüz |
| **Sipariş yönetimi** | ✅ Tam — giysi-tipine-özel alanlar dahil |
| **Üretim Workflow (Kanban)** | ✅ Tam — stage transitions, history, complete/cancel |
| **Admin Dashboard** | ✅ Tam — KPI'lar, çalışan iş yükü, trend |
| **Ölçü sistemi** | ✅ Tam — definitions + sets + values |
| **Express Registration** | ✅ Tam — atomik müşteri+ölçü+sipariş+job |
| **Kumaş yükleme & üretim** | ✅ Tam — frontend → engine → Spring → DB |
| **Konfigüratörler** | ✅ Tam — Jacket, Shirt, Vest, Pant, Tuxedo |
| **Public siteler** | ✅ Tam — Home, Services, Atelier, Gallery, Appointment |
| **Tasarım sistemi** | ✅ Tam — theme.css tek kaynak |

### 5.2. Açıkça Tamamlanmamış Modüller (Frontend Stub)

Aşağıdaki sayfalar yalnızca `PagePlaceholder` bileşeniyle render edilmektedir — backend tarafında karşılık verecek endpoint'ler yoktur:

| Sayfa | Stub Sebebi | Backend Hazır mı? |
|---|---|---|
| `FabricsPage.tsx` | Listeleme/browse UI yazılmamış (ancak `fabricApi.ts` ve backend endpoint'leri mevcut) | ✅ Backend hazır, sadece UI eksik |
| `AppointmentsPage.tsx` | Randevu yönetimi modülü yok | ❌ Backend'de Appointment entity'si yok |
| `PaymentsPage.tsx` | Ödeme takibi (sipariş üzerindeki `paymentStatus` dışında) yok | ❌ Ödeme servisi yok |
| `PatternsPage.tsx` | Kalıp yönetimi modülü yok | ❌ |
| `SettingsPage.tsx` | Sistem ayarları sayfası yok | ❌ |

### 5.3. Kod İçi TODO / FIXME Tarama Sonuçları

**Uygulama kaynak kodunda (backend Java + frontend TS) `TODO` veya `FIXME` yorumu bulunamadı.** Kod tabanı bu açıdan temizdir.

**Asset config dosyalarında TODO'lar var** (çekirdek mantığı etkilemez, sadece manuel kalibrasyon):
- `fabric-engine/public/assets/shirts/<collar>/*_zones.py` — onlarca dosyada satır 10-30 civarı:
  ```python
  "rotation": 0,  # TODO: set angle for zone 0
  ```
- Bu, **gömlek yaka zone'larının açı kalibrasyonunun** elle yapılmadığı, hepsinin default `0` ile bırakıldığı anlamına gelir. Görsel kalite için gerekirse her yaka için tek tek ayarlanmalı.

### 5.4. Üretim Öncesi Kritik Aksiyonlar (Bariz Riskler)

1. **`application.properties`** içindeki düz metin `password=change_me` ve JWT secret → environment variable'a alın.
2. **CORS** sadece `localhost:5173` izinli — production domain eklemeli.
3. **`POST /api/fabrics` public** — engine ile Spring arasında internal auth gerekli.
4. **Frontend `client.ts` BASE_URL hardcoded** `http://localhost:8080/api` — `import.meta.env.VITE_API_URL` ile değiştirilmeli.
5. **`spring.jpa.hibernate.ddl-auto=update`** — production'da `validate` veya Flyway/Liquibase ile migration'a geçirilmeli.
6. **`.gitignore` minimal** — `target/`, `node_modules/`, `dist/` var ama `.venv/`, `__pycache__/`, `.DS_Store`'un fabric-engine'de izlenmediği kontrol edilmeli.

---

## Ek: Hızlı Başlatma Komutları

```bash
# Backend
cd backend
mvn spring-boot:run          # → http://localhost:8080

# Frontend
cd frontend
npm install                  # ilk sefer
npm run dev                  # → http://localhost:5173

# Fabric Engine
cd fabric-engine
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000   # → http://localhost:8000
```

**Ön koşullar:** PostgreSQL `erdal_guda_tailor` veritabanı çalışır durumda olmalı, Node.js (manifest builder için), Python 3.11+.

---

## Ek: Tasarım Dili Özeti (AI için kısa hatırlatma)

> Bu proje **dark luxury / glassmorphism** *değil*, **"silk-white luxury"** estetiğindedir.
> Krem zemin (#f7f2e9) + lacivert (#152753) + şampanya altın (#c6a15b).
> Inter (sans) + Georgia (serif başlıklar). Yuvarlak buton, soft shadow (`0 24px 70px rgba(34,27,18,0.11)`).
> Backdrop-filter blur sadece public navbar ve surface kartlarında. **Tailwind YOK** — `src/styles/theme.css` üzerinden semantik class.

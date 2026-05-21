Tüm kritik Python dosyalarını inceledim. Şimdi raporu sunuyorum. Tüm satır numaraları `fabric-engine/` klasöründeki gerçek dosyalara aittir.



---



# Erdal Güda Fabric-Engine — Derin Teknik Mimari Raporu



> Kapsam: `fabric-engine/*.py` ve `fabric-engine/tools/*.py`

> Hedef: Java/JS ekibinin Python render katmanına %100 hakim olması, kalite hatalarının kök nedenlerinin matematiksel teşhisi

> Anahtar bulgu: **Mevcut rendering, eski "shading + detail_blend" yolundan kasıtlı olarak "saf multiply blend"e çevrilmiş, ancak bu geçiş hem 3D derinliği yok ediyor hem de pocket kenarlarında beyaz halo üretiyor.** Detaylar Bölüm 2'de.



---



## 1. Mimari Genel Bakış: Python'ın Projedeki Yeri



### 1.1. Üç Katman Arasındaki Rol Paylaşımı



```

┌──────────────────────┐   POST /api/fabrics/generate   ┌──────────────────────────┐

│ Frontend (React/Vite)│ ──multipart/form-data ────────►│ fabric-engine (FastAPI)  │

│ :5173                │                                 │ :8000  (uvicorn)        │

│                      │ ◄── JSON: {fabric, paths} ──── │                          │

└──────────────┬───────┘                                 │  • generate PNG layers  │

               │                                         │  • write to /public/... │

               │ GET /assets/<garment>/generated/<id>/   │  • notify Spring Boot   │

               │ (static PNG, Vite/symlink)              └────────────┬─────────────┘

               │                                                      │

               ▼                                                      │ HTTP POST

        Renders <img> stacks                                          ▼

                                                          ┌──────────────────────────┐

                                                          │ backend (Spring Boot)    │

                                                          │ :8080 — Fabric catalog   │

                                                          │ entry kaydı (yalnızca    │

                                                          │ metadata; PNG'leri görmez)│

                                                          └──────────────────────────┘

```



Önemli: **Java sunucusu PNG üretimi sürecine HİÇ dokunmaz.** Sadece bir POST notification alır (`main.py:92-115`'teki `_notify_spring_boot`) ve kendi PostgreSQL'inde fabric metadata kaydı tutar. Render kalitesini iyileştirmek tamamen Python tarafının iç meselesidir; Java/JS değişiklik gerektirmez.



### 1.2. Python Dosyalarının Rolleri



| Dosya                          | Satır | Rol                                                                                                                       | Üretimde mi?                      |

| ------------------------------ | ----- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |

| `fabric_generator.py`          | 1431  | **Tek gerçek render kütüphanesi.** Tüm kumaş giydirme buradan geçer.                                                      | EVET — ana motor                  |

| `main.py`                      | 460   | FastAPI sunucusu (:8000). HTTP endpoint'ler.                                                                              | EVET — sürekli çalışıyor          |

| `pant_blender.py`              | 299   | Pantolon için bağımsız CLI referans script. **Artık import edilmiyor**, `generate_pant_layers` v2'ye yönlendirilmiş.      | HAYIR (yalnız referans)           |

| `vest_blender.py`              | 315   | Yelek için bağımsız CLI referans. Aynı durum.                                                                             | HAYIR (yalnız referans)           |

| `tuxedo_manifest_builder.py`   | 316   | Tek seferlik script. Tuxedo PNG dosya adlarını parse edip `tuxedo_manifest.json` üretir.                                  | İhtiyaç oldukça elle çalıştırılır |

| `generate_defaults.py`         | 37    | Varsayılan "2191" kumaşı için vest/pant katmanlarını üretir.                                                              | İlk kurulum                       |

| `tools/bulk_regen.py`          | 188   | Tüm kayıtlı kumaşların PNG'lerini toplu yeniden üretir. Render formülünü değiştirdiğinde çalıştırılır.                    | İhtiyaç oldukça                   |

| `tools/web_zone_picker.py`     | 1013  | FastAPI (:8765) + HTML5 Canvas. Yaka/cep gibi katmanlar için **polygon + rotation** çizim editörü. `*_zones.json` üretir. | Manuel editing aracı              |

| `tools/migrate_shirt_zones.py` | 160   | Tek seferlik migration: `*_zones.py` → `*_zones.json`.                                                                    | Tarihsel                          |



### 1.3. Bağımlılık ve Çağrı Grafiği



`main.py` her endpoint için aşağıdaki dispatch'i yapar (`main.py:200-270`):



```

POST /api/fabrics/generate (garment_type=…)

        │

        ├─ "SHIRT"  → fabric_generator.generate_shirt_layers()    ── apply_fabric_to_shirt_layer ── apply_fabric_to_layer_v2

        ├─ "VEST"   → fabric_generator.generate_vest_layers()                                    ─┐

        ├─ "PANT"   → fabric_generator.generate_pant_layers()                                    ─┤

        ├─ "BLAZER" │                                                                            │

        ├─ "JACKET" ├─ generate_garment_layers() ──────────────────────────────────────────────  ├─► apply_fabric_to_layer_v2

        └─ "SUIT"   │     +cross-generation:  blazer, suit, tuxedo, vest, pant hepsi yazılır   ─┘

```



**Kritik gözlem:** Hangi kıyafet tipini seçerseniz seçin, **TEK BİR FONKSİYON** her şeyi render eder: `fabric_generator.apply_fabric_to_layer_v2` (`fabric_generator.py:453-576`). `apply_fabric_to_shirt_layer` ve `apply_fabric_to_layer` (legacy) ince wrapper'lardır; gerçek matematik tek noktada toplanmıştır. Bu hem iyi haber (tek yerden düzeltirsiniz) hem de kötü haber (oradaki bir bug HER kıyafeti vurur).



---



## 2. Kumaş Giydirme Algoritması — Satır Satır Matematik



Ana yol: `apply_fabric_to_layer_v2` (`fabric_generator.py:453-576`).



### 2.1. Girdi ve Ön Hazırlık



```python

# fabric_generator.py:517-521

template = Image.open(str(template_path)).convert("RGBA")

arr = np.array(template, dtype=np.float32) / 255.0     # H×W×4, [0,1]

template_rgb = arr[..., :3]

alpha = arr[..., 3]

H, W = arr.shape[:2]

```



- **Kullanılan kütüphaneler:** `PIL.Image` (decode/encode), `numpy` (matematik). **OpenCV (cv2) projede yok** — `requirements.txt`'te göremezsiniz. Renk uzayı uyumsuzluğu PIL/cv2 arası bir hata değil; PIL'in default sRGB davranışı tek başına kullanılıyor.

- Tüm hesaplar `float32 ∈ [0, 1]` uzayında yapılıyor; tonemap/gamma uygulanmıyor (sRGB'yi düz, lineerleştirmeden işliyor — yani matematik teknik olarak "gamma-incorrect" ama sektörde standart şortcut).



### 2.2. Görünür Piksel Bounding Box



```python

# fabric_generator.py:525-540

alpha_u8 = (alpha * 255.0).astype(np.uint8)

garment_mask = alpha_u8 > alpha_threshold        # alpha_threshold=8 default

if not np.any(garment_mask):

    ... # fully-transparent fast-exit

    return



ys, xs = np.where(garment_mask)

y0, y1 = int(ys.min()), int(ys.max()) + 1

x0, x1 = int(xs.min()), int(xs.max()) + 1

bh, bw = y1 - y0, x1 - x0



template_rgb_bbox = template_rgb[y0:y1, x0:x1, :]

alpha_bbox        = alpha[y0:y1, x0:x1]

vis = alpha_bbox > (alpha_threshold / 255.0)     # boolean H×W

```



- Optimizasyon: Sadece görünür pikseller bulunan kare alan içinde çalışılır (4K PNG'lerin %70'i şeffaf olabilir).

- **DİKKAT:** `vis` maskesi `α > 8/255 ≈ 0.0314` ile tanımlı. Anti-alias kenar pikselleri (alpha = 1–7/255) `vis` dışında kalır. Bu, Bölüm 3'te göreceğimiz beyaz halo'nun ilk yapı taşı.



### 2.3. Fabric'i Tüm Tuvale Tile Etme



```python

# fabric_generator.py:544-545

base_tiled = _shirt_make_tiled_fabric(fabric_pil, W, H, tile_size_px, rotation)

fabric_bbox = base_tiled[y0:y1, x0:x1, :].copy()

```



`_shirt_make_tiled_fabric` (`fabric_generator.py:379-424`) tüm kıyafet katmanlarının deseni aynı orijin noktasından paylaşmasını sağlıyor:



1. Fabric PIL görüntüsünü `tile_size_px` (blazer/tuxedo: 200 px, shirt/vest/pant: 260 px) genişliğinde küçültür, aspect oranını korur.

2. Eğer rotation = 0: çift `for y in range(0, H, th): for x in range(0, W, tw): canvas.paste(tile, …)` ile fayans döşer.

3. Eğer rotation ≠ 0: **diagonal-büyütülmüş** kare canvas (`diag = ceil(√(W²+H²)) + tw + th`) üzerine tile döşer, sonra `Image.BICUBIC` ile döndürür, ortadan crop'lar. Bu, tile rotasyonunda kenarda kalan siyah üçgenleri elemine eden tekniktir (kodun comment'inde anlatılıyor, `fabric_generator.py:308-313`).



**Önemli**: Tile her layer için **TÜM tuval üzerinde** üretiliyor, sonra bbox crop ediliyor (`base_tiled[y0:y1, x0:x1]`). Bu sayede vücut, kol, cep layer'ları arasında **desen orijini hizalı kalıyor** (çubuklu kumaşlarda kollardaki çubuklar ile vücuttaki çubuklar aynı x-koordinatında devam ediyor).



### 2.4. Zone Override'ları (Yaka, Cep Kapağı vb.)



```python

# fabric_generator.py:549-558

if zones:

    for zone in zones:

        poly = zone["polygon"]

        rot  = zone.get("rotation", rotation)

        local_poly = [(int(x) - x0, int(y) - y0) for x, y in poly]

        zmask = polygon_mask(local_poly, bh, bw)

        if not np.any(zmask):

            continue

        zone_tiled = _shirt_make_tiled_fabric(fabric_pil, W, H, tile_size_px, rot)

        fabric_bbox[zmask] = zone_tiled[y0:y1, x0:x1, :][zmask]

```



- Bir layer (örn. yaka) içinde birden fazla polygonal bölge, farklı `rotation` değerleriyle ayrı ayrı kumaş döşenmiş olabilir. Çubuklu/balıksırtı kumaşlarda yakanın çubukları gövdeden farklı açıda akar.

- `polygon_mask` (`fabric_generator.py:285-290`): `PIL.ImageDraw.polygon(fill=255)` ile boolean mask üretir — **anti-alias YOK**, mask 1-bit. Bu, zone sınırlarında "merdiven" yaratabilir (sub-pixel hassasiyeti kaybedilmiş).

- Polygon'lar `web_zone_picker.py` (`tools/web_zone_picker.py:150-219`) tarafından elle çizilip `<stem>_zones.json` olarak diske yazılır. `build-manifest.mjs` (Node, tools/) bunları manifest'e yapıştırır.



### 2.5. Birleştirme: SAF MULTIPLY BLEND (Mevcut, v2)



```python

# fabric_generator.py:501-515  (yorum bloğu)

# Pipeline (all shading lives in Python — frontend renders a plain <img>):

#   1. Tile the fabric to the full canvas and apply per-zone rotation.

#   2. Multiply blend the rotated fabric against the bare template's RGB

#      at full precision: out = fabric * template / 255 (sRGB multiply,

#      identical to CSS mix-blend-mode: multiply but baked into the PNG).

#   3. Preserve the template's alpha exactly so edges anti-alias against

#      whatever sits behind the layer in the viewer.

#

# We deliberately ignore the legacy shading_strength / shading_clip /

# detail_blend / global_mean_lum kwargs:

_ = (shading_strength, shading_clip, detail_blend, global_mean_lum)

```



```python

# fabric_generator.py:560-569

shaded_bbox = np.clip(fabric_bbox * template_rgb_bbox, 0.0, 1.0)



out = np.zeros_like(arr)                # 🔴 önemli: ZEROS ile başlıyor

bbox_rgb = out[y0:y1, x0:x1, :3]

bbox_rgb[vis] = shaded_bbox[vis]        # 🔴 sadece vis=True olan pikseller dolduruluyor

out[..., 3] = alpha

Image.fromarray((out * 255.0).astype(np.uint8), mode="RGBA").save(str(output_path))

```



**Matematiksel formül (her piksel için, hem RGB kanalı, hem [0,1] uzayında):**



```

                  ┌  fabric[x,y] · template[x,y]    eğer α[x,y] > 8/255

  output[x,y] =  ┤

                  └  (0, 0, 0)                       aksi halde

                                                      (α korunur!)

```



Bu, CSS'teki `mix-blend-mode: multiply`'ın matematiksel ikizidir.



---



## 3. Kalite Hatalarının Kök Nedenleri — Algoritmik Teşhis



İki ayrı patolojiyi ayrı ayrı analiz edelim. **İkisi de v2 yazılırken bilinçli yapılan, fakat yan etkileri öngörülmemiş tasarım kararlarından kaynaklanıyor.**



### 3.1. Hata #1 — "Kumaş 3D derinliğini kaybedip karton gibi duruyor"



#### Kök neden: Saf multiply, highlight'ları yok eder



Saf multiply'ın matematiksel davranışı:



```

out = a · b      a,b ∈ [0,1]   ⟹   out ≤ min(a, b)

```



Yani çıktı **her zaman** her iki girdiden daha karanlık. Sanatçının bare PNG'ye boyadığı specular highlight'lar (örn. omuz tepesinde, klavyenin parlak kıvrımında RGB ≈ 220/255) ile koyu lacivert bir kumaşı (RGB ≈ 50/255 ≈ 0.20) çarptığınızda:



```

highlight × fabric = (220/255) × (50/255) ≈ 0.863 × 0.196 ≈ 0.169 → 43/255

shadow    × fabric = ( 90/255) × (50/255) ≈ 0.353 × 0.196 ≈ 0.069 → 17/255

```



Highlight ile shadow arasındaki dinamik aralık **130 → 26** puana düşüyor. **%80 derinlik kaybı.** İşte "karton gibi" hissinin matematiksel sebebi: kumaş üzerindeki kıvrım/gölge kontrastı yetersiz hale geliyor.



#### Karşılaştırma: Eski yol (hâlâ `pant_blender.py`/`vest_blender.py`'de duruyor, kullanılmıyor)



`pant_blender.py:111-119`:



```python

def apply_shading(rgb_bbox, alpha_bbox, fabric_arr):

    lum      = srgb_luminance(rgb_bbox)                          # ITU-R BT.709

    vis      = alpha_bbox > (ALPHA_THRESHOLD / 255.0)

    mean_lum = float(np.mean(lum[vis])) if np.any(vis) else float(np.mean(lum))

    mean_lum = max(mean_lum, 1e-4)

    shading  = np.clip((lum / mean_lum) ** SHADING_STRENGTH, 0.0, 3.0)

    shaded   = np.clip(fabric_arr * shading[..., None], 0.0, 1.0)

    return np.clip((1.0 - DETAIL_BLEND) * shaded + DETAIL_BLEND * rgb_bbox, 0.0, 1.0)

```



Burada matematik şöyle:



```

lum(x)         = 0.2126·R + 0.7152·G + 0.0722·B           # template luminance

shading(x)     = clip( (lum(x) / mean_lum)^γ , 0, 3 )      # γ=1, RELATIVE shading

shaded(x)      = fabric(x) · shading(x)

output(x)      = (1 - β) · shaded(x) + β · template(x)     # β=0.12 (pant) ya da 0.15 (blazer)

```



Bu yaklaşım iki kritik şey yapıyordu ki saf multiply yapmıyor:



1. **Relative shading (`lum / mean_lum`):** Highlight `lum > mean_lum` olduğunda çarpan **1'den büyük**, yani fabric'i AYDINLATIYOR. `clip(..., 0, 3)` sayesinde shading 0–300% arasında değişebiliyor. Multiply ile karşılaştırın: orada çarpan asla 1'i aşmaz.

   Aynı örnekteki highlight (lum=220, mean_lum=130): `shading = 220/130 = 1.69`. Sonuç: `fabric_navy · 1.69 ≈ 50 · 1.69 ≈ 85/255`. Highlight korunuyor.

2. **Detail blend (β):** Bare template'in orijinal RGB'sinden %12–%15 doğrudan blend ediliyor. Bu, sanatçının özenle boyadığı ince ışık nüanslarının asla %100 yok olmamasını garanti ediyor.



#### Bu fonksiyonların kasten devre dışı bırakılması



`fabric_generator.py:515` çok kritik bir satır:



```python

_ = (shading_strength, shading_clip, detail_blend, global_mean_lum)

```



Bu satır parametreleri **kasıtlı olarak kullanmıyor**. Yorum (lines 511–514) sebep olarak şunu söylüyor:



> "those modulated a custom `lum/mean_lum`-derived shading curve that crushed midtones and made the output look cheap"



Yani biri o yolu test edip "midtonlar eziliyor, ucuz görünüyor" demiş ve "saf multiply" tercih etmiş. **Ama bunun yan etkisi sizin şu anki problemiz: dynamic range çökmesi.** Trade-off'un yönü yanlış seçilmiş; doğrusu detail_blend'i 0.12 yerine örn. 0.25–0.35'e çıkarmak ya da shading exponent'i (γ) tunable bırakmaktı.



`generate_garment_layers` (`fabric_generator.py:677-851`) hâlâ `texture_detail_strength` ve `shading_strength` parametrelerini API'den alıyor (`main.py:169-170` form fields). Bunlar tüm yol boyunca taşınıp `apply_fabric_to_layer_v2`'ye ulaşıyor ve **orada çöpe atılıyor**. UI'da slider varsa, çalışmıyor demektir.



#### Ek: `build_material` flatlama riski



`build_material` (`fabric_generator.py:189-215`):



```python

base_colour = tile_f.mean(axis=(0, 1))

local_blur = np.maximum(_box_blur_f32(seamless_np, detail_blur_r, passes=1), 1.0)

detail = tile_f / local_blur

detail_compressed = detail_safe ** texture_detail_strength    # texture_detail_strength=0.35

material = base_colour[np.newaxis, np.newaxis, :] * detail_compressed

```



Bu fonksiyon kumaşın kendi içindeki ışık varyasyonunu (örn. iplik dokusunun makro pinpoint'leri) **base color + ratio_detail^0.35** olarak ayrıştırıyor. `texture_detail_strength=0.35` → varyasyon büyük ölçüde sıkıştırılıyor. Sonuç: gönderilen kumaş zaten daha düz, dokusu zayıflamış hâlde multiply'a giriyor.



**ÖNEMLI**: `generate_garment_layers` `build_material`'ı **artık çağırmıyor** (line 728-734 yorumuna bakın); doğrudan `preprocess_fabric` çıktısının `seamless`'ını kullanıyor. Yani çubuklu kumaşlarda doku kayboluyordu, bu sorun çözüldü. Ama `generate_tuxedo_layers` (`fabric_generator.py:1048-1049`) hâlâ `build_material` çağırıyor — **smoking için kumaş hâlâ flatlanıyor**, inconsistency var.



### 3.2. Hata #2 — Ceket Ceplerinde Beyaz Hayalet Çizgiler (Ghosting Halo)



Bu, v2 path'inin en sinsi bug'ı. Üç satırın etkileşiminden doğuyor:



```python

# fabric_generator.py:540, 565, 567, 568

vis = alpha_bbox > (alpha_threshold / 255.0)   # threshold = 8/255 ≈ 0.0314

...

out = np.zeros_like(arr)                       # 🔴 (1)

bbox_rgb = out[y0:y1, x0:x1, :3]

bbox_rgb[vis] = shaded_bbox[vis]               # 🔴 (2): yalnızca vis=True dolduruluyor

out[..., 3] = alpha                            # 🔴 (3): orijinal alpha korunuyor

```



#### Patolojinin Adım Adım Oluşması



1. **Bare template PNG'lerinin anti-alias kenarları.** Cep, yaka, kapak gibi keskin formlar PNG'ye export edilirken kenarlar 1–6 piksel genişliğinde anti-alias geçişi içerir. Bu pikseller `0 < α < 8/255` aralığında. RGB değerleri ise sanatçının çizdiği rengin AA bant ortalaması — genellikle açık (çünkü AA, edge'in **dışına** doğru yapılır ve dışarısı şeffaf, içerisi ise pocket için orta-gri/lacivert renkler).



2. **`out = np.zeros_like(arr)`** çıktı array'ini tamamen sıfırla başlatır → RGB = (0, 0, 0), α = 0.



3. **`bbox_rgb[vis] = shaded_bbox[vis]`** sadece **`α > 8/255` olan piksellere** kumaş yazar. AA kenarındaki düşük-alpha pikseller dokunulmamış, RGB = (0, 0, 0) kalır.



4. **`out[..., 3] = alpha`** alpha kanalını orijinaliyle aynen kopyalar — yani AA kenardaki pikseller hâlâ `α ≈ 3–7/255` değerini taşır, **ama artık RGB'leri saf siyah.**



5. Frontend bu PNG'yi `<img>` etiketi ile render eder. Üst üste binmiş PNG katmanlarının sonunda **görünür arka plan rengi** ne ise (Erdal Güda UI'sı **ivory/cream** — `web_zone_picker.py:230-236`'da `--ivory: #f7f2e9; --cream: #fbf8f1;` palet kararı; gerçek konfiguratör de benzer açık zemin kullanıyor) AA pikseli o zemine karşı compose olur:



```

straight-alpha "over" formülü:

   result = src_rgb · α_src + dst_rgb · (1 - α_src)



Cep AA kenarı pikseli:    src = (0, 0, 0)   α_src = 5/255 = 0.0196

İvory zemin (en altta):   dst ≈ (247, 242, 233)



result = (0,0,0)·0.0196 + (247,242,233)·0.9804

       ≈ (242, 237, 228)

```



**İşte beyaz halo!** AA piksel teknik olarak "neredeyse şeffaf" olduğundan üst katman pratikte alta geçmiyor, alt katman (cream zemin) AA bandının her yerinden parıldıyor. Cep ve yaka gibi keskin geometrili formların etrafında bu, gözle 1–3 piksel genişliğinde "beyaz hayalet çizgi" olarak görülüyor.



#### Sağlama: Eski yol bu bug'a sahip değil



`pant_blender.py:162` ve `:189`:



```python

out_rgb = rgb.copy()                          # 🟢 bare template RGB ile başla

...

out_rgb[y0:y1, x0:x1, :] = result             # bbox içini fabric ile değiştir

```



Eski yol "zeros ile başlamak" yerine **bare template'in RGB'sini olduğu gibi taşıyor**, sonra üzerine bbox içinde fabric basıyor. AA kenarında ne olursa olsun RGB değeri sanatçının orijinal AA değerini koruyor → ivory zemine karşı compose olduğunda halo oluşmuyor (çünkü pikselin RGB'si zaten doğal AA değerine sahip).



`vest_blender.py:173` ve `:196` aynı pattern'i kullanıyor. Bu iki dosya v2 wrapper'ları üzerinden artık çalıştırılmıyor olsa da, **referans olarak tutuluyorlar ve bu sebep gerekçesi onların pattern'ında zaten kayıtlı** — sadece v2 yazarken bu detay gözden kaçırılmış.



#### Nicel Kontrol: Hayaletin Genişliği



Halo'nun **px cinsinden genişliği** = AA bandının genişliği. PNG export sırasında kullanılan rasterization filter'ına bağlı olarak 1–4 piksel arası. Cep kapağı gibi düz kenarlarda bu band düzgün, kavisli yerlerde (cep flap yuvarlatması) daha geniş.



**Daha ileri patoloji**: Eğer pocket layer'ın altında bir başka shadow/depth layer (örneğin `interior__hip-pocket-shadow.png`) varsa ve o da v2 ile render edildiyse, o da kendi AA bandında (0,0,0) bırakmış olur. İki AA bandı üst üste binerse halo iki katına çıkar. Cep boyunca tekrar eden bu pattern, kullanıcının raporladığı "beyaz hayalet çizgiler" tablosunu birebir karşılıyor.



#### Yan etki — Tüm transparan alanın saf siyah olması neden zararsız (çoğunlukla)



`out = np.zeros_like(arr)` bbox **dışındaki** pikselleri de (0,0,0,0) yapar. Bu pikseller α=0 olduğundan görünmez; halo yok. Yalnız bbox **içindeki** AA pikselleri patolojik — çünkü onlar α > 0.



### 3.3. Hata #3 (ikincil) — Self-Test'in Bu Bug'ı Yakalamaması



`fabric_generator.py:1382-1429` arasındaki `__main__` self-test, "transparent pixels must keep their original RGB" diye assert ediyor (line 1404):



```python

assert np.array_equal(out_invis, orig_invis), \

    f"transparent pixel RGB modified! ..."

```



Ama testin invis maskesi `α ≤ ALPHA_THRESHOLD` (≤ 8), yani **AA bandında değil tamamen şeffaf alanda** çalışıyor. Tamamen şeffaf piksellerin RGB'si ne olursa olsun görünmüyor zaten. Test geçiyor ama **kritik bandı (1 ≤ α ≤ 8) hiç sorgulamıyor.** Bu yüzden bug regression testlerine yakalanmıyor.



### 3.4. Diğer İkincil Sorunlar



| Sorun                                                                | Sebep                               | Konum                                |

| -------------------------------------------------------------------- | ----------------------------------- | ------------------------------------ |

| `polygon_mask` AA yok → zone sınırlarında jagged                     | `PIL.ImageDraw.polygon` 1-bit dolgu | `fabric_generator.py:285-290`        |

| Gamma-incorrect multiply (sRGB'yi lineerleştirmeden çarpıyor)        | Sektörel kısayol, kabul edilebilir  | `fabric_generator.py:562-563`        |

| Tuxedo hâlâ `build_material` kullanıyor → kumaş doku flatlanıyor     | Refactor yarıda kalmış              | `fabric_generator.py:1049`           |

| Vest swatch'i 120 px LANCZOS, blazer 96 px LANCZOS — inconsistency   | İki yerden ayrı yazılmış            | `fabric_generator.py:1173`, `:78-84` |

| Anti-alias maskesi olmadan multiply, edge'lerde yumuşatma sağlamıyor | Pure multiply property              | line 563                             |



---



## 4. Veri Akışı (I/O) — Tam Spec



### 4.1. Java/Frontend → Python



**Endpoint**: `POST http://localhost:8000/api/fabrics/generate`

Vite proxy: frontend'in `/api/fabrics/generate` çağrısı `localhost:8000`'e yönlendiriliyor (Java :8080'i atlıyor).



**Content-Type**: `multipart/form-data`



**Field'lar** (`main.py:165-174`):



| Field                     | Tip          | Default   | Açıklama                                                                    |

| ------------------------- | ------------ | --------- | --------------------------------------------------------------------------- |

| `name`                    | string       | (zorunlu) | Kumaş adı, slug'a dönüştürülür: `_slugify(name)` (`main.py:85-89`)          |

| `file`                    | image binary | (zorunlu) | Kullanıcının yüklediği kumaş fotoğrafı (any image format PIL'in açabildiği) |

| `texture_detail_strength` | float        | 0.35      | API alıyor ama v2 path'inde **kullanılmıyor** (`fabric_generator.py:515`)   |

| `shading_strength`        | float        | 1.0       | Aynı şekilde **yutuluyor**                                                  |

| `render_tile_size`        | int          | 200       | px cinsinden tile boyutu (kıyafetin üstündeki). Bu hâlâ aktif.              |

| `tag`                     | string       | ""        | Spring Boot'a iletilir, kullanıcı arama tagı                                |

| `garment_type`            | string       | "JACKET"  | "JACKET\|BLAZER\|SUIT\|SHIRT\|VEST\|PANT" (case-insensitive)                |



### 4.2. Python İçinde — İşleme Sırası



`main.py:182-202`:



```python

img_bytes = await file.read()

fabric_pil = Image.open(BytesIO(img_bytes)).convert("RGB")

fabric_id = _make_fabric_id(name.strip(), existing_ids)   # örn. "custom_lacivert_yun_005"

fabric_key = fabric_id.replace("_", "-")                  # frontend tarafından kullanılır

```



Sonra garment branch'i seçilir (`main.py:201-270`). Eğer `garment_type ∈ {BLAZER, JACKET, SUIT}`:



1. `generate_garment_layers` çağrılır (`main.py:313`).

2. **Cross-generation**: Aynı kumaş `blazer + suit + tuxedo + vest + pant` için OTOMATİK olarak da render edilir (`main.py:356-410`). Tek upload → 5 garment tipi için PNG'ler.

3. `fabrics.json` güncellenir (`main.py:329-339`).

4. Spring Boot bilgilendirilir (`main.py:416-417`).



### 4.3. Diske Yazılan Dosyalar (Tam Liste)



**Kullanıcı kumaşının kaynak kopyası**:

```

public/assets/<garment>/generated-fabrics/<fabric_id>/source.png

public/assets/<garment>/generated-fabrics/<fabric_id>/debug/texture_preprocessed.png

public/assets/<garment>/generated-fabrics/<fabric_id>/debug/texture_seamless.png

public/assets/<garment>/generated-fabrics/<fabric_id>/debug/sample_base_tile.png

```



**Render edilmiş layer PNG'leri** (manifest'teki her `fabricDependent: true` katman için):

```

public/assets/blazer/generated/<fabric_id>/sb-2b-blazer/3d__new_man__jacket__STD__<fabric_id>_fabric__front__base.png

public/assets/blazer/generated/<fabric_id>/sb-2b-blazer/...neck_notch.png

public/assets/blazer/generated/<fabric_id>/sb-2b-blazer/...hip_pockets_welt.png

... (tipik bir blazer için 40-80 dosya, tüm style varyantları çarpımı)

public/assets/suit/generated/<fabric_id>/...

public/assets/tuxedo/generated/<fabric_id>/...

public/assets/shirts/generated/<fabric_id>/...

public/assets/vest/generated/<fabric_id>/...

public/assets/pant/generated/<fabric_id>/...

```



**Swatch (kataloğu için 96–120 px thumbnail)**:

```

public/assets/<garment>/generated-swatches/<fabric_id>.png

```



**Registry**:

```

public/assets/blazer/fabrics.json   ← yalnızca burada güncellenir; suit/tuxedo paylaşıyor

```



### 4.4. Python → Java HTTP POST



`main.py:92-115` `_notify_spring_boot`:



```python

payload = {

    "fabricId":      "custom_lacivert_005",

    "key":           "custom-lacivert-005",

    "name":          "Lacivert Yün",

    "label":         "Custom uploaded fabric",

    "subtitle":      "Custom uploaded fabric",

    "defaultFabric": False,

    "createdBy":     "system",

    "type":          "JACKET",       # SHIRT için "SHIRT", VEST/PANT için "JACKET"

    "tag":           "<user-tag or null>",

    "inStock":       True,

}

POST http://localhost:8080/api/fabrics

```



Bu, Spring Boot'un `Fabric` entity'sini PostgreSQL'e kaydetmesini tetikler. PNG'lerin yolu Spring tarafında **saklanmaz** — Spring sadece metadata tutar. Frontend, swatch ve layer PNG'lerini doğrudan `public/assets/...` URL'leriyle Vite üzerinden çeker.



### 4.5. Python → Frontend HTTP Response



`main.py:419-425`:



```json

{

  "ok": true,

  "garmentType": "blazer",

  "fabric": {

    "key": "custom-lacivert-005",

    "fabricId": "custom_lacivert_005",

    "label": "Lacivert Yün",

    "subtitle": "Custom uploaded fabric",

    "swatchSrc": "/assets/blazer/generated-swatches/custom_lacivert_005.png",

    "color": null,

    "garmentType": "blazer"

  },

  "generatedLayers": 47,

  "tuxedoLayers": 38

}

```



Frontend bu yanıtı alır, `swatchSrc`'yi gösterir; konfiguratör seçilen ürün katmanlarının PNG src'lerini `/assets/blazer/generated/custom_lacivert_005/...` olarak günceller.



### 4.6. Diğer Endpoint'ler



| Endpoint                   | Method | İşlev                                                                                  | Konum             |

| -------------------------- | ------ | -------------------------------------------------------------------------------------- | ----------------- |

| `/api/health`              | GET    | `{"ok": true}`                                                                         | `main.py:133-135` |

| `/api/shirts/config`       | GET    | `shirt_config.json` ham içeriği                                                        | `:138-144`        |

| `/api/vests/config`        | GET    | `vest_config.json`                                                                     | `:147-153`        |

| `/api/pants/config`        | GET    | `pant_config.json`                                                                     | `:156-162`        |

| `/api/fabrics/{fabric_id}` | DELETE | Kumaşı registry'den siler, tüm garment'lar için generated klasörlerini `shutil.rmtree` | `:429-460`        |



CORS izinli origin'ler: `localhost:5173`, `:5174`, `:5175` (`main.py:65`).



---



## 5. Tools Klasörünün Tam Rolü



### 5.1. `tools/bulk_regen.py` — Toplu Yeniden Üretim



**Ne zaman çalıştırılır:** Render algoritmasını değiştirdiğinizde (yani Bölüm 3'te tarif edilen bug'ları düzelttiğinizde).



**Nasıl çalışır** (`tools/bulk_regen.py:83-127`):



1. `<garment>/generated-fabrics/<fid>/source.png` dosyalarını tarar — her geçmiş upload'ın orijinal görüntüsünü bulur.

2. Her `fabric_id` için 5 garment hedefinde `fabric_generator.generate_*_layers` çağırır.

3. `--skip-existing` ile zaten üretilmiş klasörleri atlar.



Bu script üzerinden, formülü düzeltip "tüm katalog tek komutla yeniden üret" yapabilirsiniz. Önemli: source.png'ler **kullanıcının ham fotoğrafı**, preprocess uygulanmamış orijinal — yani değişen algoritma source'tan baştan başlayarak hesabı yeniden yapacak.



### 5.2. `tools/web_zone_picker.py` — Polygon Editörü



**Çalıştırma:** `python3 tools/web_zone_picker.py` → tarayıcıda `http://localhost:8765`.



**İşlev:** PNG layer dosyaları üzerinde polygon çizimi ve rotation atama. Çubuklu/balıksırtı kumaşlarda yaka çubuklarının açısını ayarlamak için elzem.



**API'ler**:

- `GET /api/browse?dir=...` — Asset ağacını gez (`:94-125`)

- `GET /api/image?path=...` — PNG sun (`:128-133`)

- `GET /api/zones?path=...` — Mevcut `<stem>_zones.json` döndür (`:136-147`)

- `POST /api/save` — `<stem>_zones.json` ve **legacy** `<stem>_zones.py` yaz (`:150-219`)



**Diske yazdığı format** (`:187-188`):



```json

{

  "layerFile": "front__neck_peak_lapels.png",

  "zones": [

    {"polygon": [[213,113], [402,98], [430,267], [228,290]], "rotation": -8.5}

  ]

}

```



Ayrıca aynı veriyi `*_zones.py` olarak da yazıyor (geriye uyumluluk için). `tools/build-manifest.mjs` (Node.js, raporda kapsam dışı ama bu zone JSON'ları okuyup manifest'e gömüyor).



### 5.3. `tools/migrate_shirt_zones.py` — Bir Defalık Migration



**İşlev:** Eski `*_zones.py` dosyalarını `*_zones.json` formatına çevirir (`tools/migrate_shirt_zones.py:1-22`).



**Kullanım:** Tarihsel — gömlek katmanlarında zone JSON'ları kullanılmaya geçildiğinde çalıştırıldı. Yeni bir kullanım gerekmiyor, ama yeni zone editing aracını farklı bir formata taşırsanız benzer migration patternleri buradan kopyalayabilirsiniz.



### 5.4. Standalone Reference Scripts



`vest_blender.py`, `pant_blender.py`: **Çalıştırılabilir ama production'da kullanılmıyor.** Yorumda (`fabric_generator.py:43-46`) açıkça yazıyor:



> "vest_blender.py and pant_blender.py are kept as standalone reference CLI scripts (mirrors of bugrahoca's blenders) but are no longer imported — generate_vest_layers / generate_pant_layers route through the canonical apply_fabric_to_layer_v2 path defined below."



Bu dosyalar **bugün altın değerinde**: Bölüm 3'te gösterdiğim "eski iyi" rendering pattern'ini hâlâ orijinal hâlleriyle barındırıyorlar. v2'yi düzeltirken model olarak kullanabilirsiniz.



### 5.5. `tuxedo_manifest_builder.py` ve `generate_defaults.py`



İki tane tek seferlik (one-shot) script:



- `tuxedo_manifest_builder.py`: PNG dosya adlarını parse ederek `tuxedo_manifest.json` üretir (`tuxedo_manifest_builder.py:41-80`'de z-index assignment kuralları). Yeni tuxedo PNG'leri assets'e eklendiğinde manuel olarak çalıştırılır.

- `generate_defaults.py`: Default "2191" kumaşı için vest ve pant katmanlarını üretir (`generate_defaults.py:24-37`). İlk kurulumda bir kere koşulur.



---



## 6. Düzeltme Önerileri (Mimari Bakış)



Bu bölüm sadece "ne yapılabilir" — uygulamayı sizin onayınıza bırakıyorum. Her bir öneriye karşılık satır numarası veriyorum.



### 6.1. Beyaz Halo'yu Yok Etmek (Hata #2 Çözümü)



`fabric_generator.py:565-567`'i şöyle değiştirin:



```python

out = arr.copy()                              # 🟢 zeros yerine bare template ile başla

bbox_rgb = out[y0:y1, x0:x1, :3]

bbox_rgb[vis] = shaded_bbox[vis]

out[..., 3] = alpha                            # zaten aynıydı, sorun yok

```



Açıklama: AA kenarı pikselleri artık bare template'in orijinal RGB'sini koruyor, ivory zemine karşı doğal AA bandı oluşturuyor. Bu tek satırlık değişiklik halo'yu tamamen yok eder. **Yan etkisi yok**, çünkü `vis=True` olan pikseller zaten üzerine yazılıyor; sadece daha önce zeros olan `vis=False` AA pikselleri artık bare template'i taşıyor.



### 6.2. 3D Derinliği Geri Getirmek (Hata #1 Çözümü)



Hızlı versiyon — `fabric_generator.py:563`'ü değiştirin (multiply'ı koruyup detail_blend geri açın):



```python

# Saf multiply: dynamic range çöker

# shaded_bbox = np.clip(fabric_bbox * template_rgb_bbox, 0.0, 1.0)



# Detail-blend hibrit: bare template highlightlarını %25 koru

DETAIL_BLEND_HYBRID = 0.25

multiply = fabric_bbox * template_rgb_bbox

shaded_bbox = np.clip(

    (1.0 - DETAIL_BLEND_HYBRID) * multiply + DETAIL_BLEND_HYBRID * template_rgb_bbox,

    0.0, 1.0

)

```



Daha doğrusu — eski path'i geri açın (relative shading + detail blend). `apply_fabric_to_layer_v2` içinde `line 501-515` yorumunun mantığını ters çevirip eski formülü uygulayın:



```python

lum = 0.2126*template_rgb_bbox[...,0] + 0.7152*template_rgb_bbox[...,1] + 0.0722*template_rgb_bbox[...,2]

if global_mean_lum is not None:

    mean_lum = global_mean_lum / 255.0

else:

    mean_lum = max(float(lum[vis].mean()) if vis.any() else float(lum.mean()), 1e-4)

shading = np.clip((lum / mean_lum) ** shading_strength, shading_clip[0], shading_clip[1])

shaded = fabric_bbox * shading[..., None]

shaded_bbox = np.clip(

    (1.0 - detail_blend) * shaded + detail_blend * template_rgb_bbox,

    0.0, 1.0

)

```



Bu, API'den gelen `shading_strength`, `detail_blend`, `global_mean_lum` parametrelerini **gerçekten kullanır** — `main.py:169-171`'deki form field'ları yine işlevsel hale gelir.



### 6.3. Self-Test'i Düzeltmek



`fabric_generator.py:1396-1406` arasındaki testin AA bandını da kontrol etmesi için ek bir assertion ekleyin:



```python

aa_band = (out_arr[:,:,3] > 0) & (out_arr[:,:,3] <= ALPHA_THRESHOLD)

if aa_band.any():

    # AA pikselleri ya bare template RGB'sini taşımalı, ya da multiply sonucu olmalı

    rgb_in_aa = out_arr[:,:,:3][aa_band]

    assert not np.all(rgb_in_aa == 0), \

        "AA band has zero RGB — will create halo against light backgrounds"

```



### 6.4. Tuxedo Pipeline'ını Hizalamak



`fabric_generator.py:1048-1049`'da `build_material` çağrısı diğer garment'larla tutarsız. `generate_garment_layers`'ın yaptığı gibi `preprocess_fabric`'in `seamless` çıktısını doğrudan kullanın:



```python

# fabric_generator.py:1048-1049

preprocessed, seamless = preprocess_fabric(fabric_pil, TILE_SIZE)

fabric_tile_pil = Image.fromarray(seamless)

# build_material çağrısını kaldırın



# Ardından apply_fabric_to_layer yerine doğrudan apply_fabric_to_layer_v2 çağırın

```



### 6.5. Bulk Regen ile Catalog Refresh



Yukarıdaki değişikliklerden herhangi birini yaptıktan sonra:



```bash

cd fabric-engine

python3 tools/bulk_regen.py        # ~30 dakika, tüm fabrics × 5 garment

```



`bulk_regen.py:83-97`'de görebileceğiniz üzere, source.png'leri tarar ve **yeni algoritmayla yeniden** tüm PNG'leri üretir.



---



## 7. Ek: Render Profili Tablosu



`fabric_generator.py:434-450`'deki sabit tablo (referans için):



| Garment | tile_size_px | detail_blend (kullanılmıyor) | shading_strength (kullanılmıyor) | shading_clip (kullanılmıyor) | alpha_threshold |

| ------- | ------------ | ---------------------------- | -------------------------------- | ---------------------------- | --------------- |

| Blazer  | 200          | 0.15                         | 1                                | (0.3, 1.4)                   | 8               |

| Tuxedo  | 200          | 0.15                         | 1                                | (0.3, 1.4)                   | 8               |

| Shirt   | 260          | 0.12                         | 1                                | (0.0, 3.0)                   | 8               |

| Vest    | 260          | 0.12                         | 1                                | (0.0, 3.0)                   | 8               |

| Pant    | 260          | 0.12                         | 1                                | (0.0, 3.0)                   | 8               |



Bu profil değerlerinin **dördü** (detail_blend, shading_strength, shading_clip, global_mean_lum) mevcut v2 path'inde **yutuluyor**. Yalnızca `tile_size_px` ve `alpha_threshold` aktif. Bölüm 6.2'deki düzeltmeyi yaparsanız tüm bu profil ayarları yeniden anlam kazanır.



---



## Özet Çıkarımlar



1. **Python'ın tek ve kritik rolü:** kullanıcının yüklediği kumaş fotoğrafını alıp her garment türünün ~40-80 katmanına ayrı ayrı "giydirip" PNG olarak diske yazmak. Java sadece metadata kataloglar; frontend statik PNG render eder.



2. **Bütün render `fabric_generator.apply_fabric_to_layer_v2` (lines 453-576) içinde toplanmış.** Tek bir dosyayı düzeltmek tüm garment'ları düzeltir.



3. **Beyaz halo** — `out = np.zeros_like(arr)` (line 565) + `vis = α > 8/255` (line 540) etkileşimi sonucu AA kenar piksellerinin RGB=(0,0,0) bırakılması; cream/ivory zemine karşı compose edildiğinde alttan zemin sızıyor. Tek satır fix: `out = arr.copy()`.



4. **Karton hissi** — Line 563'teki saf multiply blend, line 515'teki kasıtlı parametre çöpe atma kararı yüzünden highlight'ları yok ediyor. Eski `(lum/mean_lum)^γ · fabric + β · template` formülünü geri açmak ya da hibrit detail-blend eklemek dynamic range'i restore eder.



5. **Ne `cv2` ne renk uzayı uyuşmazlığı var** — tüm matematik PIL+NumPy üzerinde sRGB float32 [0,1] uzayında, lineerleştirme yok. Karşılaştığınız patolojiler kütüphane uyumsuzluğu değil, v2 path'inin tasarım hatalarıdır.



6. **`pant_blender.py` ve `vest_blender.py` (artık çalışmıyorlar ama kodda duruyorlar) doğru reference pattern'ı barındırıyor.** v2'yi düzeltirken bu dosyalardaki `apply_shading` ve `out_rgb = rgb.copy()` pattern'ını model alın.



Bu raporu temel alarak Bölüm 6'daki herhangi bir düzeltmeyi uygulamamı isterseniz, hangi düzeltmeden başlamak istediğinizi söyleyin — beyaz halo (tek satırlık, sıfır risk) ile başlamak en mantıklısı; ardından dynamic range restore'una geçeriz.
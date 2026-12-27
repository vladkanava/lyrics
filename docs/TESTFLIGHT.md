# TestFlight: що зробити руками

Усе, що стосується Apple, робить Владислав або брат (власник акаунта). Збірка не потрапляє в Apple, доки не запустити «TestFlight» із `upload = так`.

| Поле | Значення |
|---|---|
| Bundle ID | `com.vladkanava.lyrics` (після першого завантаження не змінити) |
| Назва під іконкою | Співник (`CFBundleDisplayName` у `ios/project.yml`) |
| Версія / збірка | 1.0.0 / номер запуску GitHub Actions |
| Мінімальна iOS | 17.4, лише iPhone |
| Redirect URI для Spotify | `com.vladkanava.lyrics://callback` |

## 1. Доступ (брат)

1. [App Store Connect](https://appstoreconnect.apple.com) → Users and Access → **+** → пошта Владислава, роль **App Manager**. Так Владислав стане внутрішнім тестувальником без перевірки Apple.
2. Якщо Apple просить, прийняти оновлені угоди (Business / Agreements).
3. Users and Access → Integrations → **App Store Connect API** → Team Keys → **+**. Назва «Співник GitHub», доступ **Admin** (потрібен, щоб Xcode сам створив сертифікат і профіль).
4. Завантажити файл `.p8` (дається один раз), записати **Key ID** та **Issuer ID**.
5. [developer.apple.com/account](https://developer.apple.com/account) → Membership details → **Team ID**.

## 2. Застосунок

1. developer.apple.com → Certificates, Identifiers & Profiles → Identifiers → **+** → App IDs → App. Bundle ID: Explicit, `com.vladkanava.lyrics`. Додаткових Capabilities не треба.
2. App Store Connect → Apps → **+** → New App: iOS, назва (має бути вільною в App Store), мова Ukrainian, цей Bundle ID, SKU `lyrics-ios`.

## 3. Секрети в GitHub

Репозиторій `vladkanava/lyrics` → Settings → Secrets and variables → Actions → New repository secret:

| Назва | Що вставити |
|---|---|
| `APPLE_TEAM_ID` | Team ID |
| `ASC_KEY_ID` | Key ID |
| `ASC_ISSUER_ID` | Issuer ID |
| `ASC_KEY_P8` | увесь вміст файла `.p8` разом із рядками BEGIN та END |

Не надсилай ці значення в чат. За бажанням на вкладці Variables: `SPOTIFY_CLIENT_ID` (не секрет), щоб не вводити його в застосунку.

## 4. Spotify

[Dashboard](https://developer.spotify.com/dashboard) → застосунок → Settings → Edit → Redirect URIs → додати `com.vladkanava.lyrics://callback` → Save. Стару адресу не видаляти. Кожного тестувальника додати в User Management (до п'яти людей).

## 5. Збірка

Actions → **TestFlight** → Run workflow. Спершу `upload = ні` (перевірка підпису), потім `так`. Запустити можна лише після злиття гілки в `main`: GitHub показує ручні процеси тільки звідти.

## 6. Тест

App Store Connect → застосунок → TestFlight → Internal Testing → **+** → група → додати Владислава й збірку. На iPhone: застосунок TestFlight → Встановити. Збірка діє 90 днів. Процес позначає збірку «лише для внутрішнього тесту»: зовнішнім людям її не дати, поки з `testflight.yml` не прибрати `testFlightInternalTestingOnly`.

# Тексти для TestFlight

**Beta App Description.** «Співник» показує слова пісні рядок за рядком у такт музиці. Підключи Spotify або відкрий власні аудіофайли. Текст, фон і кнопки можна налаштувати під себе, а на телевізорі через «Повтор екрана» видно лише слова на весь екран.

**What to Test**

1. Вхід у Spotify: увійти, вийти, увійти знову.
2. Рядки йдуть у такт; перемотування, пауза, швидке перемикання пісень.
3. Налаштування → Фон: центр обертання пальцем, пресети, інший фон боком. Чи не видно країв обкладинки, чи не смикається.
4. Телевізор: «Повтор екрана» посеред пісні. На телевізорі мають бути лише слова, на iPhone — керування. Відключити й підключити ще раз. Окремо: спершу «Повтор екрана», потім запуск застосунку. Підібрати «Показувати рядок раніше».
5. Закрити застосунок і відкрити: налаштування й власні тексти на місці.
6. Музика з «Файлів» із вимкненим екраном.
7. Пів години роботи: чи гріється iPhone, скільки сіло батареї.
8. Без інтернету: збережені тексти показуються, для нових є пояснення.

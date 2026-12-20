# Интерфейс: «Ночная полётная карта»

Редизайн меню и всего UI (2026-12). Визуальный язык выведен из игрового мира:
ночная карта маршрута Луми — hairline-линии, ромбовые засечки, тропа как
сквозной мотив. Тексты вычитаны по скиллу ANSlop (`.agents/skills/anslop/`):
прямые утверждения, конкретика, без канцелярита и декоративных антитез.

## Принципы

1. **Плоские чернильные панели вместо стекла.** `backdrop-blur` остался только
   там, где панель реально стоит поверх живой 3D-сцены (модалки, оверлеи).
2. **Штампованные кнопки вместо градиентных пилюль.** Прямые углы (radius 6),
   плотная заливка, жёсткая нижняя кромка `box-shadow`, uppercase-метки,
   нажатие `translateY(2px)`.
3. **Ledger-строки вместо набора карточек.** Статистика и рейтинг — строки с
   hairline-разделителями и табличными цифрами (`.ledger*`).
4. **Route-мотив.** Тонкая линия с ромбовой засечкой (`.route-line`) — разделитель
   секций, индикатор прогресса (HUD-полоса + `.route-tick`), бегунок загрузки.
5. **Редакционная типографика.** Кикеры с индексом (`01 — СЕКЦИЯ`),
   контурная вторая строка титула (`-webkit-text-stroke`), гигантские нумералы
   глав на превью.
6. **Меньше декора.** Убраны парящие иконки-искры из меню, градиентные
   «иконки-плитки», стеклянные пилюли-статы.

## Токены (`src/index.css`, Tailwind 4 `@theme`)

| Группа | Значения |
| --- | --- |
| Фоны | `ink #0b0620`, `ink-2 #130c30`, `ink-3 #1a1140` |
| Текст | `cream #fff4e2`, `muted #a998cc` |
| Акценты | `honey #ffd36b` (действия/числа), `coral`, `rose` (урон), `mint` (повседневное/даш), `sky`, `violet` (осколки) |
| Hairline | `--line: rgba(255,244,226,.13)`, `--line-strong: .24` |
| Шрифты | `Manrope` (интерфейс), `Unbounded` (заголовки, цифры) |
| Радиусы | 6px кнопки/чипы, 8px панели, 10px модалки; круглые только тач-контролы |

## Словарь компонентов

| Класс | Роль |
| --- | --- |
| `.panel`, `.panel-marked` | панель; variant с viewfinder-уголками (honey L-метки) |
| `.btn-primary / -mint / -ghost / -quiet` + `.btn-sm/lg/block` | штампованные кнопки |
| `.icon-btn` | квадратная кнопка-иконка (header, пауза) |
| `.index-label` | кикер секции «01 — НАЗВАНИЕ» |
| `.hero-title`, `.hero-title-outline`, `.hero-sub`, `.hero-para`, `.route-line` | герой-блок меню |
| `.ticket`, `.ticket-body`, `.ticket-number` | талон дня (перфорация слева) |
| `.ledger`, `.ledger-row`, `.ledger-label`, `.ledger-value` | строки статистики/рейтинга |
| `.chapter-card`, `.chapter-art`, `.chapter-numeral` | карточки глав с контурным нумералом |
| `.hud-chip`, `.route-cue`, `.route-tick`, `.keycap`, `.stat-pill` | HUD и подсказки |
| `.modal-backdrop`, `.modal-panel` | модалки (как играть, пауза) |
| `.loading-screen`, `.loading-track` | загрузка (ромб-бегунок на линии) |
| `.menu-overlay`, `.overlay-scroll` | оболочки экранов |
| `.anim-rise/fade/pop`, `.delay-1..4`, `.floating`, `.combo-pop`, `.hurt-flash` | движение |

## Файлы

- `src/index.css` — вся дизайн-система (токены + словарь классов + ключевые кадры).
- `src/components/MainMenu.tsx` — герой-блок + «полевая карта»: талон дня,
  ledger «Хранитель» (уровень/пыль/звёзды/подарок), ledger рейтинга, модалка
  «Как играть».
- `src/components/GameHud.tsx` — чипы сердец/искр, панель маршрута (плоская
  honey-полоса с ромбами), route-cue, пауза, тач-контролы, подсказки клавиш.
- `src/components/Overlays.tsx` — загрузка, ошибка, тост, оверлей рекламы,
  выбор глав (нумералы 01–03), экран результата (ledger-плитки, звёзды).
- `src/components/icons.tsx` — SVG-набор (без эмодзи).

## Проверки

```bash
npx tsc --noEmit -p tsconfig.json
npm run build
node_modules/.bin/esbuild tests/campaign.test.ts --bundle --platform=node \
  --format=cjs --outfile=/tmp/lumi-campaign.test.cjs && node --test /tmp/lumi-campaign.test.cjs
```

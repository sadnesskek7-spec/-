# Интерфейс: «Ночная полётная карта»

Редизайн меню и всего UI. Визуальный язык выведен из игрового мира: ночная
карта маршрута Луми — hairline-линии, ромбовые засечки, тропа как сквозной
мотив. После первого прохода интерфейс прогнан через скилл
**unslop** (`.agents/skills/unslop/`, `heydamir/unslop`, CC BY 4.0 —
credit «unslop by @heydamir» сохранён): аудит по `references/signs.md`,
девять проходов, значения из `references/tokens.md`. Тексты вычищены от
восклицаний, капса и канцелярита.

## Направление (direction, 5 строк)

- **Продукт:** 3D-платформер «Луми» — приключение про зажигание маяков
  для казуальных игроков.
- **Характер:** тёплый, сказочный, тихо-магический.
- **Мир:** ночная карта островов — фонари, искры, сумерки.
- **Моменты:** живая 3D-сцена за меню (видна справа), превью глав,
  звёзды и цифры результата.
- **Сигнатура:** линия маршрута с ромбовой засечкой (`.route-line`).

## Принципы (unslop-проход)

1. **Один ink-ramp, три роли текста** — `cream` (основной),
   `cream/70` (вторичный), `cream/45` (приглушённый); поверхности
   `#0c0b16 → #14121f → #1d1a2c` с минимальной насыщенностью.
2. **Один акцент — honey**, только на главном действии, ключевой цифре
   (рекорд, пыль) и сигнатуре; контентные цвета (rose-сердца,
   violet-осколки, mint-рывок) — семантика предметов игры.
3. **Без свечений и пятен** — глубина ступенями поверхности и hairline
   (8%), никаких colored glow, radial-блюр-облаков, gradient text.
   Убраны looping-анимации (`floating`), анимируется `transform`, не `width`.
4. **Типографика:** Manrope 400/500/600 — интерфейс; Unbounded 500 —
   только крупные заголовки, нумералы и большие цифры. Без капса и
   широкого трекинга, минимум текста 11px, веса ≤ 600.
5. **Кнопки штампованные:** radius 8, заливка, `scale(0.98)` по нажатию;
   secondary — поднятая поверхность с hairline. Карточки 12, модалки 16.
6. **Ledger-строки** вместо пилюль-статов; **талон дня** с перфорацией;
   логотип — плоский glyph + слово, без плитки-блестки.

## Словарь компонентов

| Класс | Роль |
| --- | --- |
| `.panel` | панель/карточка: `#14121f`, hairline, radius 12 |
| `.btn-primary / -ghost / -quiet` + `.btn-sm/lg/block` | кнопки (500, radius 8) |
| `.icon-btn` | квадратная кнопка-иконка 44px |
| `.index-label`, `.hero-kicker` | тихие метки секций (12px, secondary) |
| `.hero-title`, `.hero-title-outline`, `.hero-sub`, `.route-line` | герой-блок |
| `.ticket`, `.ticket-body`, `.ticket-number` | талон дня (перфорация) |
| `.ledger*` | строки статистики/рейтинга, tabular-nums |
| `.chapter-card`, `.chapter-art`, `.chapter-numeral` | главы с контурным нумералом |
| `.hud-chip`, `.route-cue`, `.route-tick`, `.keycap`, `.stat-pill`, `.touch-label` | HUD |
| `.modal-backdrop`, `.modal-panel` | модалки (radius 16) |
| `.loading-screen`, `.loading-track` | загрузка (ромб-бегунок) |
| `.menu-overlay` | скрим меню: слева спокойное поле, справа видна 3D-сцена |
| `.anim-rise/fade/pop`, `.delay-1..4`, `.combo-pop`, `.hurt-flash` | движение (ease `0.22,1,0.36,1`) |

## Файлы

- `src/index.css` — дизайн-система (ink-ramp, словарь классов, ключевые кадры).
- `src/components/MainMenu.tsx` — герой + «полевая карта»: талон дня,
  ledger «Хранитель», ledger рейтинга, «Как играть».
- `src/components/GameHud.tsx` — чипы, панель маршрута (scaleX-полоса),
  route-cue, пауза, тач-контролы, клавиши.
- `src/components/Overlays.tsx` — загрузка, ошибка, тост, реклама,
  выбор глав, результат.
- `.agents/skills/unslop/` — скилл аудита UI (unslop by @heydamir, CC BY 4.0).

## Проверки

```bash
npx tsc --noEmit -p tsconfig.json
npm run build
node_modules/.bin/esbuild tests/campaign.test.ts --bundle --platform=node \
  --format=cjs --outfile=/tmp/lumi-campaign.test.cjs && node --test /tmp/lumi-campaign.test.cjs
```
